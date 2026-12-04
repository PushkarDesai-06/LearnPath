"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ChevronDown,
  GraduationCap,
  ListOrdered,
  MessageCircleQuestionMark,
  MoreHorizontal,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Markdown } from "@/components/Markdown";
import {
  AssistantAvatar,
  AssistantTurn,
  ChatComposer,
  TypingBars,
  UserBubble,
} from "@/components/chat/ChatParts";
import { BLOCK_KIND_LABEL, isWalkable } from "@/lib/domain/tutor";
import { scrollToBlock } from "./blockDom";
import type { TutorBlockMeta } from "./blockMeta";
import { useLessonTutor, type TutorChatMessage } from "./LessonTutorProvider";

const STEP_KINDS = new Set(["explain", "practice", "interactive"]);

function blockName(blocks: TutorBlockMeta[], index: number) {
  const block = blocks[index];
  return block ? `Block ${index + 1} · ${BLOCK_KIND_LABEL[block.kind]}` : "";
}

function JumpMenu({ label = "Jump to" }: { label?: string }) {
  const { blocks, start } = useLessonTutor();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost">
          <ListOrdered data-icon="inline-start" />
          {label}
          <ChevronDown data-icon="inline-end" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-72 overflow-y-auto">
        <DropdownMenuLabel>Start from</DropdownMenuLabel>
        {blocks.map((block, index) =>
          isWalkable(block) ? (
            <DropdownMenuItem key={index} onSelect={() => start(index)}>
              <span className="w-5 shrink-0 text-faint tabular-nums">{index + 1}</span>
              <span className="min-w-0 flex-1 truncate">
                <span className="text-foreground">{BLOCK_KIND_LABEL[block.kind]}</span>
                {block.snippet && <span className="text-muted-foreground">: {block.snippet}</span>}
              </span>
            </DropdownMenuItem>
          ) : null,
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function IntroCard() {
  const { started, phase, cursor, blocks, start } = useLessonTutor();

  if (phase === "done") {
    return (
      <AssistantTurn>
        <p>That&apos;s the whole lesson. Ask me a doubt anytime, or go through it again.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => start(0)}>
            <RotateCcw data-icon="inline-start" />
            Walk through again
          </Button>
          <JumpMenu />
        </div>
      </AssistantTurn>
    );
  }

  if (started) {
    return (
      <AssistantTurn>
        <p>
          Welcome back. We were on <span className="text-foreground">{blockName(blocks, cursor)}</span>.
          Where do you want to start?
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => start(cursor)}>
            <Play data-icon="inline-start" />
            Resume
          </Button>
          <Button size="sm" variant="secondary" onClick={() => start(0)}>
            <RotateCcw data-icon="inline-start" />
            Start over
          </Button>
          <JumpMenu />
        </div>
      </AssistantTurn>
    );
  }

  return (
    <AssistantTurn>
      <p>
        I&apos;ll take you through this lesson one block at a time. After each one I pause for a
        moment, then carry on, so jump in with a doubt whenever something doesn&apos;t click.
      </p>
      <p className="mt-2 text-[12.5px] text-muted-foreground">
        Practice questions are answered on the page. I&apos;ll respond to what you pick.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => start(0)}>
          <Play data-icon="inline-start" />
          Start walkthrough
        </Button>
        <JumpMenu />
      </div>
    </AssistantTurn>
  );
}

function Divider({ index }: { index: number }) {
  const { blocks } = useLessonTutor();
  return (
    <button
      type="button"
      onClick={() => scrollToBlock(index)}
      className="flex items-center gap-2 self-stretch text-[11px] font-medium tracking-[0.08em] text-faint uppercase outline-none transition-colors duration-(--dur-fast) hover:text-foreground focus-visible:text-foreground"
    >
      <span className="h-px flex-1 bg-border" />
      {blockName(blocks, index)}
      <span className="h-px flex-1 bg-border" />
    </button>
  );
}

function Message({ message }: { message: TutorChatMessage }) {
  if (message.role === "learner") return <UserBubble>{message.text}</UserBubble>;
  if (message.streaming && !message.text) {
    return (
      <div className="flex items-center gap-3">
        <AssistantAvatar className="mt-0" />
        <TypingBars label="Tutor is writing" />
      </div>
    );
  }
  return (
    <AssistantTurn>
      <Markdown className="prose-p:my-2 prose-p:first:mt-0 prose-pre:my-2">{message.text}</Markdown>
    </AssistantTurn>
  );
}

function Transcript() {
  const { messages, mode, phase } = useLessonTutor();
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, phase, mode]);

  const items: ReactNode[] = [];
  let lastStep: number | null = null;
  for (const message of messages) {
    const isStep = message.role === "tutor" && STEP_KINDS.has(message.kind);
    if (isStep && message.blockIndex !== null && message.blockIndex !== lastStep) {
      items.push(<Divider key={`d-${message.id}`} index={message.blockIndex} />);
      lastStep = message.blockIndex;
    }
    items.push(<Message key={message.id} message={message} />);
  }

  const showIntro = mode === "walkthrough" && (phase === "intro" || phase === "done");

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="flex flex-col gap-4 px-4 py-4">
        {items}
        {mode === "doubt" && messages.length === 0 && (
          <AssistantTurn>
            <p>Ask anything about this lesson. I can see all of it, and what you covered before.</p>
          </AssistantTurn>
        )}
        {showIntro && <IntroCard />}
      </div>
    </div>
  );
}

function CountdownBar({ endsAt, ms }: { endsAt: number; ms: number }) {
  return (
    <div className="h-0.5 w-full overflow-hidden rounded-full bg-border" aria-hidden>
      <div
        key={endsAt}
        className="lp-countdown h-full w-full bg-foreground/70"
        style={{ animationDuration: `${ms}ms` }}
      />
    </div>
  );
}

function WalkthroughControls() {
  const tutor = useLessonTutor();
  const { phase, countdown } = tutor;

  if (phase === "countdown" && countdown) {
    return (
      <div className="flex flex-col gap-2">
        <CountdownBar endsAt={countdown.endsAt} ms={countdown.ms} />
        <div className="flex items-center gap-2">
          <span className="flex-1 text-[12px] text-muted-foreground">
            Moving on shortly. Type to stop and ask.
          </span>
          <Button size="sm" variant="ghost" onClick={tutor.pause}>
            <Pause data-icon="inline-start" />
            Pause
          </Button>
          <Button size="sm" variant="secondary" onClick={tutor.next}>
            Next
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </div>
    );
  }

  const row = (text: string, actions: ReactNode) => (
    <div className="flex items-center gap-2">
      <span className="flex-1 text-[12px] text-muted-foreground">{text}</span>
      {actions}
    </div>
  );

  switch (phase) {
    case "paused":
      return row(
        "Paused.",
        <Button size="sm" onClick={tutor.carryOn}>
          Continue
          <ArrowRight data-icon="inline-end" />
        </Button>,
      );
    case "confirm":
      return row(
        "Ready to move on?",
        <Button size="sm" onClick={tutor.carryOn}>
          Yes, continue
          <ArrowRight data-icon="inline-end" />
        </Button>,
      );
    case "practice":
      return row(
        "Answer the question on the page.",
        <>
          <Button size="sm" variant="ghost" onClick={tutor.jumpToCurrent}>
            Show me
          </Button>
          <Button size="sm" variant="ghost" onClick={tutor.skipPractice}>
            <SkipForward data-icon="inline-start" />
            Skip
          </Button>
        </>,
      );
    case "interactive":
      return row(
        "Try the demo on the page.",
        <Button size="sm" onClick={tutor.doneExploring}>
          Done exploring
          <ArrowRight data-icon="inline-end" />
        </Button>,
      );
    case "thinking":
      return row("Tutor is writing…", null);
    default:
      return null;
  }
}

function NowCard() {
  const { blocks, cursor, jumpToCurrent } = useLessonTutor();
  const block = blocks[cursor];
  if (!block) return null;
  return (
    <button
      type="button"
      onClick={jumpToCurrent}
      className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-border bg-surface-1 px-3 py-2 text-left text-[12.5px] outline-none transition-colors duration-(--dur-fast) hover:bg-hover focus-visible:outline-2 focus-visible:outline-foreground"
    >
      <span className="shrink-0 font-medium text-foreground">
        {cursor + 1}/{blocks.length} · {BLOCK_KIND_LABEL[block.kind]}
      </span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{block.snippet}</span>
      <span className="shrink-0 text-faint">Show</span>
    </button>
  );
}

function PanelMenu() {
  const tutor = useLessonTutor();
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Tutor options">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Tutor options</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuCheckboxItem
          checked={tutor.autoAdvance}
          onCheckedChange={(on) => tutor.setAutoAdvance(on === true)}
        >
          Move on automatically
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => tutor.start(0)}>
          <RotateCcw />
          Restart walkthrough
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={tutor.endSession}>
          <X />
          End session
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PanelHeader({ onMinimize }: { onMinimize?: () => void }) {
  const tutor = useLessonTutor();
  const inDoubt = tutor.mode === "doubt";
  return (
    <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-border px-3">
      <GraduationCap aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
        {inDoubt ? "Doubts" : "Tutor"}
      </span>
      {inDoubt ? (
        <Button size="sm" variant="ghost" onClick={() => tutor.setMode("walkthrough")}>
          <GraduationCap data-icon="inline-start" />
          Walkthrough
        </Button>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => tutor.setMode("doubt")}>
          <MessageCircleQuestionMark data-icon="inline-start" />
          Ask doubt
        </Button>
      )}
      <PanelMenu />
      {onMinimize && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Minimize tutor" onClick={onMinimize}>
              <ChevronDown />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Back to the lesson</TooltipContent>
        </Tooltip>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Close tutor" onClick={tutor.closeTutor}>
            <X />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Close (stays in the sidebar)</TooltipContent>
      </Tooltip>
    </div>
  );
}

/** The tutor itself; the desktop column and the phone sheet both render this. */
export function TutorPanel({ onMinimize }: { onMinimize?: () => void }) {
  const tutor = useLessonTutor();
  const [draft, setDraft] = useState("");
  const walking =
    tutor.mode === "walkthrough" &&
    tutor.started &&
    tutor.phase !== "intro" &&
    tutor.phase !== "done";
  const busy = tutor.phase === "thinking";

  function submit() {
    const text = draft.trim();
    if (!text || busy) return;
    tutor.ask(text);
    setDraft("");
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <PanelHeader onMinimize={onMinimize} />
      {walking && <NowCard />}
      <Transcript />
      <div className="flex shrink-0 flex-col gap-3 border-t border-border px-4 pt-3 pb-4">
        {tutor.mode === "walkthrough" && <WalkthroughControls />}
        <ChatComposer
          label={tutor.mode === "doubt" ? "Ask a doubt about this lesson" : "Ask the tutor"}
          placeholder={
            tutor.mode === "doubt"
              ? "What's unclear in this lesson?"
              : walking
                ? "Ask a doubt about this…"
                : "Ask anything about this lesson…"
          }
          value={draft}
          onChange={(value) => {
            setDraft(value);
            if (value) tutor.pause();
          }}
          onSubmit={submit}
          busy={busy}
          disabled={busy}
        />
      </div>
    </div>
  );
}

/** One line of the latest tutor message, for the phone pill. */
export function lastTutorLine(messages: TutorChatMessage[]): string {
  const last = [...messages].reverse().find((m) => m.role === "tutor" && m.text);
  if (!last) return "";
  return last.text.replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();
}

