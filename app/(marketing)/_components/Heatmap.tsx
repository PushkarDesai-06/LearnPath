import { ScrollReveal } from "./ScrollReveal";

const WEEKS = 64;
const DAYS = 4;
const OPACITY = [0.07, 0.25, 0.45, 0.7, 1] as const;

function levelAt(week: number, day: number) {
  const raw = (week * 5 + day * 11 + ((week * day) % 7)) % 5;
  return week < 3 ? Math.min(raw, 1) : raw;
}

/** Decorative activity strip, wider than any card, faded out at the right edge. */
export function Heatmap() {
  return (
    <ScrollReveal
      reveal={false}
      threshold={0.5}
      className="overflow-hidden contain-inline-size mask-r-from-60%"
    >
      <div
        aria-hidden
        className="grid w-max grid-flow-col grid-rows-4 gap-[3px]"
        style={{ gridTemplateColumns: `repeat(${WEEKS}, 0.75rem)` }}
      >
        {Array.from({ length: WEEKS * DAYS }, (_, index) => {
          const week = Math.floor(index / DAYS);
          const day = index % DAYS;
          return (
            <span
              key={index}
              className="lp-cell bg-foreground aspect-square rounded-[2px]"
              style={
                {
                  "--c": week / 2,
                  "--o": OPACITY[levelAt(week, day)],
                } as React.CSSProperties
              }
            />
          );
        })}
      </div>
    </ScrollReveal>
  );
}
