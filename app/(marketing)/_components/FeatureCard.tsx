"use client";

import { useId, useState, type ReactNode } from "react";
import { IconFrame, SolarGlyph } from "@/components/icons";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { ScrollReveal } from "./ScrollReveal";

const motion =
  "transition-transform duration-(--dur-slow) ease-(--ease-out) motion-reduce:transition-none motion-reduce:transform-none";

function FeatureIcon({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="bg-surface-2 border-border flex size-9 shrink-0 items-center justify-center rounded-lg border *:size-4 *:transition-transform *:duration-(--dur-slow) *:ease-(--ease-out) motion-reduce:*:transition-none motion-reduce:*:transform-none"
    >
      {children}
    </span>
  );
}

/** Always open from tablet up; on phones it collapses to a tappable row. */
export function FeatureCard({
  icon,
  title,
  text,
  delay = 0,
  className,
  children,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();
  const bodyId = useId();
  const collapsed = isMobile && !open;

  return (
    <ScrollReveal delay={delay} className={className}>
      <article
        data-open={open}
        className="group lp-card border-border hover:border-border-strong flex h-full flex-col rounded-2xl border p-5 transition-colors duration-(--dur-slow) max-md:p-4"
      >
        <h3 className="text-base font-semibold">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen((value) => !value)}
            className="focus-visible:ring-ring -m-1 flex w-[calc(100%+0.5rem)] items-center gap-3 rounded-lg p-1 text-left outline-none focus-visible:ring-2 md:hidden"
          >
            <FeatureIcon>{icon}</FeatureIcon>
            <span className="flex-1">{title}</span>
            <IconFrame
              aria-hidden
              className={cn(
                "text-muted-foreground size-4",
                motion,
                open && "rotate-45",
              )}
            >
              <SolarGlyph name="add" />
            </IconFrame>
          </button>
          <span className="flex items-center gap-3 max-md:hidden">
            <FeatureIcon>{icon}</FeatureIcon>
            {title}
          </span>
        </h3>

        <div
          id={bodyId}
          inert={collapsed}
          className={cn(
            "grid flex-1 grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,visibility] duration-(--dur-slow) ease-(--ease-out) motion-reduce:transition-none",
            "grid-rows-[0fr] group-data-[open=true]:grid-rows-[1fr] md:grid-rows-[1fr]",
            "max-md:invisible group-data-[open=true]:visible",
          )}
        >
          <div className="flex min-h-0 flex-col gap-4 overflow-hidden md:overflow-visible">
            <p className="text-muted-foreground pt-3 text-[13px] leading-relaxed">
              {text}
            </p>
            <div className="mt-auto max-md:pb-0.5">{children}</div>
          </div>
        </div>
      </article>
    </ScrollReveal>
  );
}
