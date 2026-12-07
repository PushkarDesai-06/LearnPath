import type { CSSProperties } from "react";
import { ScrollReveal } from "./ScrollReveal";
import {
  GoalIllustration,
  LevelIllustration,
  PathIllustration,
} from "./StepIllustrations";

const STEPS = [
  {
    title: "Say what you want to learn",
    text: "Type a goal in your own words. A couple of quick questions make it specific.",
    Illustration: GoalIllustration,
    tint: "var(--lp-tint-1)",
  },
  {
    title: "Show what you already know",
    text: "A short quiz finds your starting point, so you never sit through things you know.",
    Illustration: LevelIllustration,
    tint: "var(--lp-tint-2)",
  },
  {
    title: "Learn on a path that keeps up",
    text: "Lessons are written for your level. As you improve, the path skips ahead or circles back.",
    Illustration: PathIllustration,
    tint: "var(--lp-tint-3)",
  },
] as const;

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-heading"
      className="lp-anchor lp-band lp-band-spot py-20 sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4">
        <ScrollReveal className="mx-auto max-w-xl text-center">
          <h2
            id="how-heading"
            className="h-display lp-gradient-text text-3xl sm:text-4xl"
          >
            From a goal to a plan in minutes
          </h2>
          <p className="text-muted-foreground mt-3 text-[15px]">
            No syllabus to pick and no level to guess.
          </p>
        </ScrollReveal>

        <ol className="mt-12 grid gap-4 md:grid-cols-3">
          {STEPS.map(({ title, text, Illustration, tint }, index) => (
            <li key={title}>
              <ScrollReveal delay={index * 100} className="h-full">
                <article className="lp-card border-border flex h-full flex-col overflow-hidden rounded-2xl border">
                  <div
                    className="lp-illo border-border border-b px-4 pt-4 pb-2 md:px-5 md:pt-5 md:pb-3"
                    style={{ "--lp-illo-tint": tint } as CSSProperties}
                  >
                    <Illustration />
                  </div>
                  <div className="flex flex-col gap-2 p-4 md:p-5">
                    <h3 className="text-base font-semibold">{title}</h3>
                    <p className="text-muted-foreground text-[13px] leading-relaxed">
                      {text}
                    </p>
                  </div>
                </article>
              </ScrollReveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
