"use client";

import { useState } from "react";
import { Check, CircleCheck, CircleX, PencilLine, RotateCw, RotateCcw, X } from "@/components/icons";
import { toast } from "sonner";
import { api } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "@/components/Markdown";
import { gradeMcq } from "@/lib/domain/grade";
import { cn } from "@/lib/utils";
import type { LessonBlockDTO } from "@/lib/data/types";
import { BlockLabel } from "./BlockLabel";
import { useOptionalLessonTutor } from "./tutor/LessonTutorProvider";

interface PracticeResult {
  counted: boolean;
  correct: boolean;
  feedback: string | null;
  explanation: string | null;
}

type HintStatus = "writing" | "arrived" | "failed";

/**
 * A graded attempt, plus whether it was the one that counted. `concealed` is a
 * wrong answer the tutor is giving a hint for: the key and explanation stay
 * hidden so the retry is still worth something. `hint` tracks that hint.
 */
type Attempt = PracticeResult & { counted: boolean; concealed: boolean; hint: HintStatus | null };

const HINT_NOTE: Record<HintStatus, string> = {
  writing: "Your tutor is writing you a hint.",
  arrived: "Your tutor has a hint. Have another go once you've read it.",
  failed: "Your tutor's hint didn't come through. Have another go when you're ready.",
};

/**
 * A wrong answer the tutor is hinting at: no key, no explanation, just a retry.
 * The retry waits for the hint, since a second miss reveals the answer.
 */
function HintPending({ status, onRetry }: { status: HintStatus; onRetry: () => void }) {
  return (
    <div className="animate-in fade-in-0 slide-in-from-bottom-2 flex flex-col gap-3 text-sm duration-300 ease-out">
      <div className="bg-surface-2 border-border flex flex-col gap-1 rounded-lg border p-3">
        <p className="flex items-center gap-2 font-semibold">
          <CircleX aria-hidden className="size-4 shrink-0" />
          Not quite
        </p>
        <p className="text-fg-2" aria-live="polite">{HINT_NOTE[status]}</p>
      </div>
      <div>
        <Button size="sm" variant="secondary" onClick={onRetry} loading={status === "writing"}>
          <RotateCcw data-icon="inline-start" />
          Try again
        </Button>
      </div>
    </div>
  );
}

/** The three-dot "working on it" indicator used during agent grading. */
function GradingIndicator() {
  return (
    <div
      role="status"
      aria-label="Grading your answer"
      className="animate-in fade-in-0 slide-in-from-bottom-1 text-muted-foreground flex items-center gap-1.5 text-xs duration-300 ease-out"
    >
      <span className="bg-muted-foreground/70 size-1.5 animate-bounce rounded-full [animation-delay:-0.3s]" />
      <span className="bg-muted-foreground/70 size-1.5 animate-bounce rounded-full [animation-delay:-0.15s]" />
      <span className="bg-muted-foreground/70 size-1.5 animate-bounce rounded-full" />
      <span className="ml-1.5">Grading your answer...</span>
    </div>
  );
}

/**
 * One inline practice question.
 *
 * MCQs are graded here in the browser (the key shipped with the lesson), so
 * the verdict and explanation appear the instant a choice is submitted. The
 * POST still goes out, in the background, because the server's re-grade is what
 * actually moves mastery; only its failure is surfaced (with a retry).
 *
 * Short answers have no local key: they go to the grading agent and wait, which
 * takes seconds on this provider, so the card animates while it thinks.
 *
 * Reset clears the answer and lets the learner take the question again. Replays
 * are still graded (an MCQ locally, a short answer by the agent) but they do
 * NOT move mastery: the answer has been on screen since the first attempt, so
 * only that first one is honest signal.
 *
 * When the lesson tutor is waiting on this question, each answer is reported to
 * it, and the first wrong one is shown without the key so the tutor's hint
 * comes before the reveal.
 */
export function PracticeBlock({
  block,
  lessonId,
}: {
  block: LessonBlockDTO;
  lessonId: string;
}) {
  const isMcq = block.type === "mcq" && !!block.choices;
  const [answer, setAnswer] = useState("");
  const [grading, setGrading] = useState(false);
  const [result, setResult] = useState<Attempt | null>(null);
  /** The counted answer whose save failed, kept through "Try again" so it can still be retried. */
  const [unsaved, setUnsaved] = useState<string | null>(null);
  /** Set once the mastery-moving attempt has been made; reset does not clear it. */
  const [spent, setSpent] = useState(block.attempted ?? false);
  const guide = useOptionalLessonTutor()?.practiceGuide(block.questionId) ?? null;

  /** Send the attempt to the server: the authoritative re-grade + mastery update. */
  const record = (value: string, counts: boolean) =>
    api<PracticeResult>(`/api/lesson/${lessonId}/practice`, {
      body: {
        questionId: block.questionId,
        answer: value,
        countsTowardMastery: counts,
      },
    });

  /** Follow the tutor's hint for a concealed answer, so the card never promises one that failed. */
  function trackHint(reply: Promise<boolean> | null, concealed: boolean): HintStatus | null {
    if (!reply || !concealed) return null;
    void reply.then((arrived) =>
      setResult((prev) =>
        prev?.hint === "writing" ? { ...prev, hint: arrived ? "arrived" : "failed" } : prev,
      ),
    );
    return "writing";
  }

  function announce(correct: boolean, concealed: boolean) {
    if (correct) toast.success("Correct.");
    else if (!concealed) toast.warning("Not quite. Read the explanation.");
  }

  async function submit() {
    const value = answer.trim();
    if (!value || grading || result) return;

    const counted = !spent;

    if (isMcq) {
      // Same grader the route uses, so the local verdict and the one being
      // written server-side can't disagree.
      const correct = gradeMcq(
        value,
        block.correctKey ?? undefined,
        block.choices ?? undefined,
      );
      const reply = guide?.report(value, correct, block.choices?.[Number(value)] ?? value) ?? null;
      const concealed = reply !== null && !correct && !!guide?.concealWrong;
      setResult({
        correct,
        feedback: null,
        explanation: block.explanation ?? null,
        counted,
        concealed,
        hint: trackHint(reply, concealed),
      });
      announce(correct, concealed);
      // A replay needs no round trip at all: nothing to record, and the key is
      // already here.
      if (counted) {
        setSpent(true);
        setUnsaved(null);
        record(value, true)
          .then((saved) => setResult((prev) => prev ? { ...prev, counted: saved.counted } : prev))
          .catch(() => setUnsaved(value));
      }
      return;
    }

    setGrading(true);
    try {
      const res = await record(value, counted);
      const reply = guide?.report(value, res.correct, value) ?? null;
      const concealed = reply !== null && !res.correct && !!guide?.concealWrong;
      setResult({ ...res, concealed, hint: trackHint(reply, concealed) });
      if (counted) setSpent(true);
      announce(res.correct, concealed);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not grade answer",
      );
    } finally {
      setGrading(false);
    }
  }

  function retrySave() {
    if (unsaved === null) return;
    const value = unsaved;
    setUnsaved(null);
    record(value, true).catch(() => setUnsaved(value));
  }

  /** Clear the attempt and take the question again. `spent` deliberately survives. */
  function reset() {
    setAnswer("");
    setResult(null);
  }

  const verdict = result?.correct ? "Correct" : "Not quite";
  const VerdictIcon = result?.correct ? CircleCheck : CircleX;

  return (
    <section className="bg-surface-1 border-border relative overflow-hidden rounded-xl border">
      {/* Light travelling across the card while the agent grades. */}
      {grading && (
        <div
          aria-hidden
          className="animate-sweep via-foreground/5 pointer-events-none absolute inset-0 bg-linear-to-r from-transparent to-transparent"
        />
      )}
      <div className="flex flex-col gap-3 p-4">
        <BlockLabel label="Practice" Icon={PencilLine} />
        <p className="font-medium">{block.prompt}</p>
        {isMcq ? (
          <RadioGroup
            value={answer}
            onValueChange={(next) => {
              if (!result) setAnswer(next);
            }}
            className="gap-1"
          >
            {block.choices!.map((c, i) => {
              const key = String(i);
              // Only meaningful once graded; before that every choice is neutral.
              const isKey = key === (block.correctKey ?? "").trim();
              const isCorrect = !!result && !result.concealed && isKey;
              const isYoursWrong = !!result && key === answer && !isKey;
              return (
                <Label
                  key={i}
                  htmlFor={`${block.questionId}-${i}`}
                  className={cn(
                    "flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13.5px] font-normal transition-colors duration-(--dur-fast)",
                    result ? "cursor-default" : "hover:bg-hover cursor-pointer",
                    !result && key === answer && "bg-active",
                    isCorrect && "bg-surface-2 text-foreground font-semibold",
                    isYoursWrong && "text-muted-foreground bg-hover",
                  )}
                >
                  <RadioGroupItem
                    value={key}
                    id={`${block.questionId}-${i}`}
                  />
                  <span className={cn(isYoursWrong && "line-through decoration-1")}>{c}</span>
                  {isCorrect && (
                    <Check className="animate-in zoom-in-50 ml-auto size-4 shrink-0 duration-300 ease-out" />
                  )}
                  {isYoursWrong && (
                    <X className="animate-in zoom-in-50 ml-auto size-4 shrink-0 duration-300 ease-out" />
                  )}
                </Label>
              );
            })}
          </RadioGroup>
        ) : (
          <Textarea
            rows={2}
            value={answer}
            disabled={!!result || grading}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Your answer..."
          />
        )}
        {!result ? (
          grading ? (
            <GradingIndicator />
          ) : (
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={submit} disabled={!answer.trim()}>
                Check answer
              </Button>
              {/* A radio can't be unpicked, so clearing needs its own control. */}
              {answer.trim() && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={reset}
                  className="text-muted-foreground animate-in fade-in-0 duration-200"
                >
                  <RotateCcw data-icon="inline-start" />
                  Reset
                </Button>
              )}
            </div>
          )
        ) : result.concealed && result.hint ? (
          <HintPending status={result.hint} onRetry={reset} />
        ) : (
          <div className="animate-in fade-in-0 slide-in-from-bottom-2 flex flex-col gap-3 text-sm duration-300 ease-out">
            <div className="bg-surface-2 border-border flex flex-col gap-2 rounded-lg border p-3">
              <p className="flex items-center gap-2 font-semibold">
                <VerdictIcon aria-hidden className="size-4 shrink-0" />
                {verdict}
              </p>
              {result.feedback && <p className="text-fg-2">{result.feedback}</p>}
              {result.explanation && (
                <div className="border-border border-t pt-2">
                  <p className="text-muted-foreground mb-1 text-[10.5px] font-medium tracking-[0.14em] uppercase">
                    Explanation
                  </p>
                  <Markdown>{result.explanation}</Markdown>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" variant="secondary" onClick={reset}>
                <RotateCcw data-icon="inline-start" />
                Try again
              </Button>
              {!result.counted && (
                <span className="text-muted-foreground text-xs">
                  Practice only. Your first attempt is the one that counted.
                </span>
              )}
            </div>
          </div>
        )}
        {unsaved !== null && (
          <p className="text-muted-foreground flex items-center gap-2 text-xs">
            Couldn&apos;t save your first answer to your progress.
            <button
              type="button"
              onClick={retrySave}
              className="text-foreground inline-flex items-center gap-1 underline underline-offset-2"
            >
              <RotateCw className="size-3" />
              Retry
            </button>
          </p>
        )}
      </div>
    </section>
  );
}
