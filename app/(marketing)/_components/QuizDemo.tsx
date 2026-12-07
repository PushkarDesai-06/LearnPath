"use client";

import { useState } from "react";
import { Check, RotateCcw } from "@/components/icons";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { label: "Sort the rows by region", level: 0.26 },
  { label: "Group by region, then sum", level: 0.68 },
  { label: "I don't know", level: 0.3 },
] as const;
const CORRECT = 1;
const START_LEVEL = 0.4;

function bandFor(level: number) {
  if (level < 0.35) return "Beginner";
  if (level < 0.6) return "Intermediate";
  return "Advanced";
}

export function QuizDemo() {
  const [picked, setPicked] = useState<number | null>(null);
  const level = picked === null ? START_LEVEL : OPTIONS[picked].level;

  return (
    <div className="bg-surface-2 border-border flex flex-col gap-3 rounded-xl border p-3.5">
      <p className="text-[13px] font-medium">
        How do you get one sales total per region?
      </p>
      <div role="group" aria-label="Answers" className="flex flex-col gap-1.5">
        {OPTIONS.map((option, index) => {
          const isPicked = picked === index;
          return (
            <button
              key={option.label}
              type="button"
              disabled={picked !== null}
              aria-pressed={isPicked}
              onClick={() => setPicked(index)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-[background-color,color] duration-(--dur-fast) outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
                "bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-strong)] enabled:hover:bg-hover",
                isPicked && "bg-active font-medium",
                picked !== null && !isPicked && "text-muted-foreground",
              )}
            >
              <span className="flex size-3.5 shrink-0 items-center justify-center">
                {picked !== null && index === CORRECT && (
                  <Check className="size-3.5" aria-label="Correct answer" />
                )}
              </span>
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-1.5" aria-live="polite">
        <div className="flex h-5 items-center justify-between text-xs">
          <span className="text-muted-foreground">Level estimate</span>
          <span className="flex items-center gap-1.5 font-medium">
            {picked === null ? "Starting point" : bandFor(level)}
            {picked !== null && (
              <button
                type="button"
                aria-label="Try again"
                onClick={() => setPicked(null)}
                className="text-muted-foreground hover:text-foreground hover:bg-hover flex size-5 items-center justify-center rounded-md transition-colors duration-(--dur-fast) outline-none focus-visible:outline-2 focus-visible:outline-foreground"
              >
                <RotateCcw className="size-3" />
              </button>
            )}
          </span>
        </div>
        <div
          aria-hidden
          className="bg-surface-3 h-1.5 overflow-hidden rounded-full"
        >
          <div
            className="bg-foreground h-full origin-left rounded-full transition-transform duration-500 ease-(--ease-out) motion-reduce:transition-none"
            style={{ transform: `scaleX(${level})` }}
          />
        </div>
      </div>
    </div>
  );
}
