"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ApiClientError } from "@/lib/client/api";
import { streamText } from "@/lib/client/stream";
import { useTutorDock, useTutorOpenRequests } from "@/components/shell/TutorDock";
import {
  isGoAhead,
  nextWalkableIndex,
  practiceFeedback,
  PRACTICE_HINTS,
  readingDelayMs,
  stepFor,
} from "@/lib/domain/tutor";
import type { LessonTutorDTO, TutorMessageDTO } from "@/lib/data/types";
import type { TutorBlockMeta } from "./blockMeta";
import { highlightBlock, scrollToBlock, useWideLayout, visibleBlockIndex } from "./blockDom";

export type TutorMode = "walkthrough" | "doubt";

/**
 * Where the walkthrough is:
 *  - intro: not started, or reopened and asking where to start
 *  - thinking: a tutor reply is on its way
 *  - countdown: a block was explained; the walkthrough moves on when it ends
 *  - paused: waiting for the learner to say carry on
 *  - practice: waiting for an answer on the page
 *  - interactive: waiting for the learner to finish with the demo
 *  - confirm: a doubt was answered; waiting for "ready to move on"
 *  - done: the walkthrough reached the end
 */
export type TutorPhase =
  | "intro"
  | "thinking"
  | "countdown"
  | "paused"
  | "practice"
  | "interactive"
  | "confirm"
  | "done";

export interface TutorChatMessage extends TutorMessageDTO {
  id: string;
  streaming?: boolean;
}

type TutorEvent =
  | { type: "step"; blockIndex: number }
  | { type: "practice_result"; blockIndex: number; answer: string; correct: boolean; attempt: number }
  | { type: "doubt"; mode: TutorMode; blockIndex: number | null; message: string }
  | { type: "finish" };

interface LessonTutorValue {
  lessonId: string;
  lessonTitle: string;
  blocks: TutorBlockMeta[];
  open: boolean;
  /** Phones show the tutor as a bottom sheet that shrinks to a pill. */
  sheetExpanded: boolean;
  mode: TutorMode;
  phase: TutorPhase;
  cursor: number;
  started: boolean;
  /** The open mode's thread: the walkthrough and the doubts never share turns. */
  messages: TutorChatMessage[];
  /** The pause before the next block, while it runs. */
  countdown: { endsAt: number; ms: number } | null;
  autoAdvance: boolean;
  /** The unsent message, kept here so it outlives the phone sheet and layout changes. */
  draft: string;
  setDraft: (draft: string) => void;
  openTutor: (mode?: TutorMode) => void;
  closeTutor: () => void;
  endSession: () => void;
  setSheetExpanded: (expanded: boolean) => void;
  start: (from?: number) => void;
  next: () => void;
  pause: () => void;
  carryOn: () => void;
  doneExploring: () => void;
  skipPractice: () => void;
  ask: (text: string) => void;
  setMode: (mode: TutorMode) => void;
  setAutoAdvance: (on: boolean) => void;
  jumpToCurrent: () => void;
  /** For the practice block the tutor is waiting on. */
  practiceGuide: (questionId: string | undefined) => PracticeGuide | null;
}

export interface PracticeGuide {
  /** A wrong answer now gets a hint, so the page must not reveal the key yet. */
  concealWrong: boolean;
  /**
   * `answer` is what's graded (an MCQ's choice index); `shown` is what the
   * learner sees. Null when the walkthrough has moved past this question, so
   * the tutor won't respond and the page should show the result itself.
   * Otherwise it settles once the tutor's reply has arrived (true) or failed (false).
   */
  report: (answer: string, correct: boolean, shown: string) => Promise<boolean> | null;
}

const LessonTutorContext = createContext<LessonTutorValue | null>(null);

const AUTO_ADVANCE_KEY = "lp-tutor-auto-advance";
const AUTO_ADVANCE_EVENT = "lp-tutor-auto-advance-change";

function subscribeAutoAdvance(onChange: () => void) {
  window.addEventListener(AUTO_ADVANCE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(AUTO_ADVANCE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readAutoAdvance(): boolean {
  try {
    return window.localStorage.getItem(AUTO_ADVANCE_KEY) !== "off";
  } catch {
    return true;
  }
}

function writeAutoAdvance(on: boolean) {
  try {
    window.localStorage.setItem(AUTO_ADVANCE_KEY, on ? "on" : "off");
  } catch {
    // Not remembered across visits.
  }
  window.dispatchEvent(new Event(AUTO_ADVANCE_EVENT));
}

let nextId = 0;
const newId = () => `m${Date.now().toString(36)}${(nextId++).toString(36)}`;

const withIds = (messages: TutorMessageDTO[] | undefined): TutorChatMessage[] =>
  (messages ?? []).map((m) => ({ ...m, id: newId() }));

type ThreadUpdate = (list: TutorChatMessage[]) => TutorChatMessage[];

/**
 * How a tutor request ended. A superseded one was cancelled by a newer request
 * or by closing the session, so whoever started it must leave the tutor alone.
 */
type Reply = { status: "done"; text: string } | { status: "failed" } | { status: "superseded" };

function initialPhase(session: LessonTutorDTO | null): TutorPhase {
  if (session?.status === "completed") return "done";
  return "intro";
}

export function LessonTutorProvider({
  lessonId,
  lessonTitle,
  blocks,
  session,
  initialOpen,
  children,
}: {
  lessonId: string;
  lessonTitle: string;
  blocks: TutorBlockMeta[];
  session: LessonTutorDTO | null;
  initialOpen: TutorMode | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const isMobile = !useWideLayout();
  const { dock, undock, docked, setPanelOpen } = useTutorDock();

  const [open, setOpen] = useState(initialOpen !== null);
  const [sheetExpanded, setSheetExpanded] = useState(true);
  const [mode, setModeState] = useState<TutorMode>(initialOpen ?? "walkthrough");
  const [phase, setPhase] = useState<TutorPhase>(() => initialPhase(session));
  const [cursor, setCursor] = useState(session?.cursor ?? 0);
  const [walkMessages, setWalkMessages] = useState(() => withIds(session?.messages));
  const [doubtMessages, setDoubtMessages] = useState(() => withIds(session?.doubts));
  const updateThread = useCallback((thread: TutorMode, update: ThreadUpdate) => {
    (thread === "walkthrough" ? setWalkMessages : setDoubtMessages)(update);
  }, []);
  const messages = mode === "walkthrough" ? walkMessages : doubtMessages;
  const [countdown, setCountdown] = useState<{ endsAt: number; ms: number } | null>(null);
  const autoAdvance = useSyncExternalStore(subscribeAutoAdvance, readAutoAdvance, () => true);
  const [started, setStarted] = useState(() => !!session?.messages.length);
  const [draft, setDraft] = useState("");

  /** Wrong answers given per question in this sitting, for hint-then-explain. */
  const misses = useRef(new Map<string, number>());
  /** What to go back to after a mid-walkthrough doubt is answered. */
  const beforeDoubt = useRef<TutorPhase>("paused");
  const inFlight = useRef<AbortController | null>(null);
  /** A block the walkthrough moved to but couldn't explain, so Continue retries it. */
  const unexplained = useRef<number | null>(null);
  const live = useRef({ phase, cursor, mode, open });
  useEffect(() => {
    live.current = { phase, cursor, mode, open };
  });

  useEffect(() => {
    setPanelOpen(open);
    return () => setPanelOpen(false);
  }, [open, setPanelOpen]);

  useEffect(() => () => inFlight.current?.abort(), []);

  const reportError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiClientError && error.status === 401) {
        router.push("/login");
        return;
      }
      toast.error(error instanceof Error ? error.message : "The tutor couldn't answer.");
    },
    [router],
  );

  /** Send one event and stream the tutor's reply into the transcript. */
  const send = useCallback(
    async (
      event: TutorEvent,
      tutorTurn: Pick<TutorMessageDTO, "kind" | "blockIndex" | "mode">,
      learnerTurn?: Pick<TutorMessageDTO, "kind" | "text" | "blockIndex" | "mode">,
    ): Promise<Reply> => {
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      const learnerId = newId();
      const tutorId = newId();
      const setMessages = (update: ThreadUpdate) => updateThread(tutorTurn.mode, update);
      setMessages((list) => [
        ...list,
        ...(learnerTurn ? [{ ...learnerTurn, role: "learner" as const, id: learnerId }] : []),
        { ...tutorTurn, role: "tutor", text: "", id: tutorId, streaming: true },
      ]);
      try {
        const text = await streamText(
          `/api/lesson/${lessonId}/tutor`,
          event,
          (soFar) =>
            setMessages((list) =>
              list.map((m) => (m.id === tutorId ? { ...m, text: soFar } : m)),
            ),
          controller.signal,
        );
        setMessages((list) =>
          list.map((m) => (m.id === tutorId ? { ...m, text: text.trim(), streaming: false } : m)),
        );
        return { status: "done", text };
      } catch (error) {
        setMessages((list) => list.filter((m) => m.id !== tutorId && m.id !== learnerId));
        if (controller.signal.aborted) return { status: "superseded" };
        reportError(error);
        return { status: "failed" };
      } finally {
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [lessonId, reportError, updateThread],
  );

  /** Read the preference now, not when the reply started: the learner may have changed it meanwhile. */
  const beginCountdown = useCallback((text: string) => {
    const { mode: showing, open } = live.current;
    const watched = open && document.visibilityState === "visible";
    if (readAutoAdvance() && showing === "walkthrough" && watched) {
      const ms = readingDelayMs(text);
      setCountdown({ endsAt: Date.now() + ms, ms });
      setPhase("countdown");
    } else {
      setCountdown(null);
      setPhase("paused");
    }
  }, []);

  const finish = useCallback(async () => {
    unexplained.current = null;
    setPhase("thinking");
    setCursor(blocks.length);
    const reply = await send({ type: "finish" }, { kind: "wrap", blockIndex: null, mode: "walkthrough" });
    if (reply.status === "superseded") return;
    if (reply.status === "failed") {
      setPhase("paused");
      return;
    }
    setPhase("done");
    undock();
  }, [blocks.length, send, undock]);

  const goTo = useCallback(
    async (from: number) => {
      const index = nextWalkableIndex(blocks, from);
      setCountdown(null);
      if (index === null) {
        await finish();
        return;
      }
      setCursor(index);
      setStarted(true);
      scrollToBlock(index);
      const kind = stepFor(blocks[index]);
      unexplained.current = index;
      setPhase("thinking");
      const reply = await send(
        { type: "step", blockIndex: index },
        { kind, blockIndex: index, mode: "walkthrough" },
      );
      if (reply.status === "superseded") return;
      if (reply.status === "failed") {
        setPhase("paused");
        return;
      }
      unexplained.current = null;
      if (kind === "practice") {
        setPhase("practice");
        if (isMobile) setSheetExpanded(false);
      } else if (kind === "interactive") {
        setPhase("interactive");
      } else {
        beginCountdown(reply.text);
      }
    },
    [beginCountdown, blocks, finish, isMobile, send],
  );

  const start = useCallback(
    (from = 0) => {
      setModeState("walkthrough");
      setOpen(true);
      setSheetExpanded(true);
      dock({ lessonId, title: lessonTitle });
      if (from === 0) misses.current.clear();
      void goTo(from);
    },
    [dock, goTo, lessonId, lessonTitle],
  );

  const next = useCallback(
    () => void goTo(unexplained.current ?? live.current.cursor + 1),
    [goTo],
  );

  const pause = useCallback(() => {
    if (live.current.phase !== "countdown") return;
    setCountdown(null);
    setPhase("paused");
  }, []);

  const carryOn = useCallback(() => {
    const { phase: current } = live.current;
    if (current === "confirm") {
      const back = beforeDoubt.current;
      if (back === "practice" || back === "interactive") {
        setPhase(back);
        return;
      }
    }
    next();
  }, [next]);

  // The pause between blocks.
  useEffect(() => {
    if (phase !== "countdown" || countdown === null || mode !== "walkthrough") return;
    const timer = setTimeout(next, Math.max(0, countdown.endsAt - Date.now()));
    return () => clearTimeout(timer);
  }, [countdown, mode, next, phase]);

  // A hidden tab or a closed panel shouldn't keep walking.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") pause();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [pause]);

  const askInWalkthrough = useCallback(
    async (text: string) => {
      const current = live.current.phase;
      const waitingToMove =
        current === "countdown" ||
        current === "paused" ||
        current === "confirm" ||
        current === "interactive";
      if (waitingToMove && isGoAhead(text)) {
        setWalkMessages((list) => [
          ...list,
          { id: newId(), role: "learner", kind: "doubt", text, blockIndex: live.current.cursor, mode: "walkthrough" },
        ]);
        carryOn();
        return;
      }
      if (current !== "confirm") beforeDoubt.current = current === "countdown" ? "paused" : current;
      setCountdown(null);
      setPhase("thinking");
      const index = live.current.cursor;
      const reply = await send(
        { type: "doubt", mode: "walkthrough", blockIndex: index, message: text },
        { kind: "reply", blockIndex: index, mode: "walkthrough" },
        { kind: "doubt", text, blockIndex: index, mode: "walkthrough" },
      );
      if (reply.status === "superseded") return;
      setPhase(reply.status === "failed" ? beforeDoubt.current : "confirm");
    },
    [carryOn, send],
  );

  const askInDoubtMode = useCallback(
    async (text: string) => {
      const focus = visibleBlockIndex();
      const before = live.current.phase;
      setPhase("thinking");
      const reply = await send(
        { type: "doubt", mode: "doubt", blockIndex: focus, message: text },
        { kind: "reply", blockIndex: focus, mode: "doubt" },
        { kind: "doubt", text, blockIndex: focus, mode: "doubt" },
      );
      if (reply.status === "superseded") return;
      setPhase(before === "thinking" ? "paused" : before);
    },
    [send],
  );

  const walking = started && phase !== "intro" && phase !== "done";

  useEffect(() => {
    highlightBlock(open && walking && mode === "walkthrough" ? cursor : null);
  }, [cursor, mode, open, walking]);
  useEffect(() => () => highlightBlock(null), []);

  const ask = useCallback(
    (text: string) => {
      const message = text.trim();
      if (!message || live.current.phase === "thinking") return;
      if (live.current.mode === "walkthrough" && walking) {
        void askInWalkthrough(message);
        return;
      }
      // Outside a running walkthrough every question is a doubt, so show the thread it lands in.
      setModeState("doubt");
      void askInDoubtMode(message);
    },
    [askInDoubtMode, askInWalkthrough, walking],
  );

  const setMode = useCallback(
    (next: TutorMode) => {
      if (next === "doubt") pause();
      setModeState(next);
    },
    [pause],
  );

  const openTutor = useCallback(
    (next: TutorMode = "walkthrough") => {
      setMode(next);
      setOpen(true);
      setSheetExpanded(true);
    },
    [setMode],
  );

  const reopenWalkthrough = useCallback(() => openTutor("walkthrough"), [openTutor]);
  useTutorOpenRequests(lessonId, reopenWalkthrough);

  const closeTutor = useCallback(() => {
    pause();
    if (live.current.phase === "thinking") {
      inFlight.current?.abort();
      setPhase("paused");
    }
    setOpen(false);
    if (started && live.current.phase !== "done") dock({ lessonId, title: lessonTitle });
  }, [dock, lessonId, lessonTitle, pause, started]);

  const endSession = useCallback(() => {
    inFlight.current?.abort();
    unexplained.current = null;
    setCountdown(null);
    setPhase(initialPhase(null));
    setOpen(false);
    if (docked?.lessonId === lessonId) undock();
  }, [docked?.lessonId, lessonId, undock]);

  const setAutoAdvance = useCallback(
    (on: boolean) => {
      writeAutoAdvance(on);
      if (!on) pause();
    },
    [pause],
  );

  const doneExploring = useCallback(() => {
    if (live.current.phase === "interactive") next();
  }, [next]);

  const skipPractice = useCallback(() => {
    if (live.current.phase === "practice") next();
  }, [next]);

  const jumpToCurrent = useCallback(() => {
    scrollToBlock(live.current.cursor);
    if (isMobile) setSheetExpanded(false);
  }, [isMobile]);

  const stillAsking = useCallback((index: number) => {
    const { cursor: current, phase: now, mode: showing, open: visible } = live.current;
    return (
      visible &&
      showing === "walkthrough" &&
      current === index &&
      (now === "practice" || now === "thinking")
    );
  }, []);

  const reportPractice = useCallback(
    async (
      index: number,
      questionId: string,
      answer: string,
      correct: boolean,
      shown: string,
    ): Promise<boolean> => {
      const missedBefore = misses.current.get(questionId) ?? 0;
      const attempt = missedBefore + 1;
      if (!correct) misses.current.set(questionId, attempt);
      setPhase("thinking");
      const reply = await send(
        { type: "practice_result", blockIndex: index, answer, correct, attempt },
        { kind: "feedback", blockIndex: index, mode: "walkthrough" },
        { kind: "answer", text: shown, blockIndex: index, mode: "walkthrough" },
      );
      if (reply.status !== "done") {
        // No hint arrived, so this miss shouldn't use up the learner's hint.
        misses.current.set(questionId, missedBefore);
        if (reply.status === "failed" && stillAsking(index)) setPhase("practice");
        return false;
      }
      if (!stillAsking(index)) return true;
      const outcome = practiceFeedback(correct, attempt);
      if (outcome === "correct") beginCountdown(reply.text);
      else if (outcome === "hint") setPhase("practice");
      else {
        beforeDoubt.current = "paused";
        setPhase("confirm");
      }
      if (isMobile && outcome !== "hint") setSheetExpanded(true);
      return true;
    },
    [beginCountdown, isMobile, send, stillAsking],
  );

  const practiceGuide = useCallback(
    (questionId: string | undefined): PracticeGuide | null => {
      if (!questionId || !open || mode !== "walkthrough") return null;
      if (phase !== "practice" && phase !== "thinking") return null;
      if (blocks[cursor]?.questionId !== questionId) return null;
      const index = cursor;
      return {
        concealWrong: (misses.current.get(questionId) ?? 0) < PRACTICE_HINTS,
        report: (answer, correct, shown) => {
          if (!stillAsking(index)) return null;
          return reportPractice(index, questionId, answer, correct, shown);
        },
      };
    },
    [blocks, cursor, mode, open, phase, reportPractice, stillAsking],
  );

  const value = useMemo<LessonTutorValue>(
    () => ({
      lessonId,
      lessonTitle,
      blocks,
      open,
      sheetExpanded,
      mode,
      phase,
      cursor,
      started,
      messages,
      countdown,
      autoAdvance,
      draft,
      setDraft,
      openTutor,
      closeTutor,
      endSession,
      setSheetExpanded,
      start,
      next,
      pause,
      carryOn,
      doneExploring,
      skipPractice,
      ask,
      setMode,
      setAutoAdvance,
      jumpToCurrent,
      practiceGuide,
    }),
    [
      lessonId,
      lessonTitle,
      blocks,
      open,
      sheetExpanded,
      mode,
      phase,
      cursor,
      started,
      messages,
      countdown,
      autoAdvance,
      draft,
      setDraft,
      openTutor,
      closeTutor,
      endSession,
      start,
      next,
      pause,
      carryOn,
      doneExploring,
      skipPractice,
      ask,
      setMode,
      setAutoAdvance,
      jumpToCurrent,
      practiceGuide,
    ],
  );

  return <LessonTutorContext.Provider value={value}>{children}</LessonTutorContext.Provider>;
}

export function useLessonTutor(): LessonTutorValue {
  const value = useContext(LessonTutorContext);
  if (!value) throw new Error("useLessonTutor must be used inside LessonTutorProvider");
  return value;
}

/** Null outside a tutor-enabled lesson, so shared blocks can still render alone. */
export function useOptionalLessonTutor(): LessonTutorValue | null {
  return useContext(LessonTutorContext);
}
