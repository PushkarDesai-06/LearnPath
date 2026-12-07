"use client";

import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { ChevronUp, GraduationCap, MessageCircleQuestionMark } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypingBars } from "@/components/chat/ChatParts";
import { cn } from "@/lib/utils";
import { useWideLayout } from "./blockDom";
import { lastTutorLine, TutorPanel } from "./TutorPanel";
import { useLessonTutor, type TutorPhase } from "./LessonTutorProvider";

const PILL_STATUS: Partial<Record<TutorPhase, string>> = {
  countdown: "Moving on shortly",
  paused: "Paused",
  practice: "Your turn on the page",
  interactive: "Try the demo",
  confirm: "Ready to move on?",
  done: "Lesson walked through",
};

/** The phone's collapsed tutor: status and the latest line, tap to expand. */
function TutorPill() {
  const tutor = useLessonTutor();
  const line = lastTutorLine(tutor.messages);
  const status = tutor.mode === "doubt" ? "Doubts" : (PILL_STATUS[tutor.phase] ?? "Tutor");

  return (
    <button
      type="button"
      data-tutor-pill
      onClick={() => tutor.setSheetExpanded(true)}
      aria-label="Open tutor"
      className="animate-in fade-in-0 slide-in-from-bottom-2 fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 items-center gap-3 rounded-full border border-border-strong bg-background/95 py-2 pr-3 pl-2 text-left shadow-lg backdrop-blur-md duration-(--dur-base)"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2">
        <GraduationCap className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[12px] font-medium text-foreground">{status}</span>
        {tutor.phase === "thinking" ? (
          <TypingBars label="Tutor is writing" />
        ) : (
          <span className="truncate text-[12px] text-muted-foreground">{line || tutor.lessonTitle}</span>
        )}
      </span>
      <ChevronUp className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

/** The phone's expanded tutor: a sheet over the bottom of the lesson, which stays usable above it. */
function TutorSheet({ ref }: { ref: Ref<HTMLDivElement> }) {
  const tutor = useLessonTutor();
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Tutor"
      tabIndex={-1}
      className="outline-none animate-in slide-in-from-bottom fixed inset-x-0 bottom-0 z-40 flex h-[72svh] flex-col overflow-hidden rounded-t-2xl border-t border-border-strong bg-background shadow-[0_-12px_32px_-12px_rgb(0_0_0/0.25)] duration-(--dur-slow)"
    >
      <button
        type="button"
        aria-label="Back to the lesson"
        onClick={() => tutor.setSheetExpanded(false)}
        className="flex h-4 shrink-0 items-center justify-center"
      >
        <span className="h-1 w-9 rounded-full bg-border-strong" />
      </button>
      <div className="min-h-0 flex-1">
        <TutorPanel onMinimize={() => tutor.setSheetExpanded(false)} />
      </div>
    </div>
  );
}

/**
 * Lays the lesson out with its tutor: side by side when there's room (the
 * tutor column sticks below the page header while the lesson scrolls), and a
 * bottom sheet that shrinks to a pill on smaller screens.
 */
export function TutorWorkspace({ children }: { children: ReactNode }) {
  const tutor = useLessonTutor();
  const wide = useWideLayout();
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetShowing = tutor.open && !wide && tutor.sheetExpanded;

  // The sheet is non-modal, so focus isn't trapped: it moves in on open and,
  // if it was inside when the sheet went away, back to the pill or an opener.
  useEffect(() => {
    if (!sheetShowing) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sheetRef.current?.focus({ preventScroll: true });
    return () => {
      const focusLost = !document.activeElement || document.activeElement === document.body;
      if (!focusLost) return;
      const pill = document.querySelector<HTMLElement>("[data-tutor-pill]");
      const headerOpener = document.querySelector<HTMLElement>("[data-tutor-opener]");
      (pill ?? (opener?.isConnected ? opener : headerOpener))?.focus({ preventScroll: true });
    };
  }, [sheetShowing]);

  return (
    <div className="flex min-w-0 flex-1">
      <div className={cn("min-w-0 flex-1", tutor.open && !wide && "pb-24")}>{children}</div>
      {tutor.open && wide && (
        <aside
          aria-label="Tutor"
          className="animate-in fade-in-0 slide-in-from-right-4 sticky top-11 flex h-[calc(100svh-2.75rem)] w-[clamp(340px,32vw,440px)] shrink-0 flex-col border-l border-border duration-(--dur-base)"
        >
          <TutorPanel />
        </aside>
      )}
      {tutor.open &&
        !wide &&
        (tutor.sheetExpanded ? <TutorSheet ref={sheetRef} /> : <TutorPill />)}
    </div>
  );
}

/** Page header buttons: open the walkthrough, and the one "Ask doubt" button. */
export function TutorHeaderButtons() {
  const tutor = useLessonTutor();
  const wide = useWideLayout();
  const panelShowing = tutor.open && (wide || tutor.sheetExpanded);

  return (
    <>
      {!(panelShowing && wide) && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Walk me through this lesson"
              data-tutor-opener
              aria-pressed={tutor.open && tutor.mode === "walkthrough"}
              onClick={() => tutor.openTutor("walkthrough")}
            >
              <GraduationCap />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Walk me through</TooltipContent>
        </Tooltip>
      )}
      {!(panelShowing && wide) && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => tutor.openTutor("doubt")}
          className="max-sm:px-2.5"
        >
          <MessageCircleQuestionMark data-icon="inline-start" />
          Ask doubt
        </Button>
      )}
    </>
  );
}
