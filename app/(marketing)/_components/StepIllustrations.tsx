import type { CSSProperties } from "react";

const svgProps = {
  viewBox: "0 0 320 200",
  fill: "none",
  "aria-hidden": true,
  className: "mx-auto h-36 w-auto max-w-full md:h-auto md:w-full",
} as const;

const delay = (step: number) => ({ "--d": step }) as CSSProperties;
const stop = (color: string, opacity = 1) =>
  ({ stopColor: color, stopOpacity: opacity }) as CSSProperties;

const SUGGESTIONS = [
  { label: "for data work", x: 70, width: 96, picked: true },
  { label: "from scratch", x: 174, width: 86, picked: false },
  { label: "in 4 weeks", x: 262, width: 74, picked: false },
] as const;

export function GoalIllustration() {
  return (
    <svg {...svgProps}>
      <defs>
        <linearGradient id="lp-goal-edge" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={stop("var(--lp-edge)", 0)} />
          <stop offset="0.5" style={stop("var(--lp-edge)")} />
          <stop offset="1" style={stop("var(--lp-edge)", 0)} />
        </linearGradient>
      </defs>

      <ellipse cx="160" cy="84" rx="130" ry="34" className="lp-illo-glow" />

      <rect
        x="36"
        y="62"
        width="248"
        height="44"
        rx="12"
        className="fill-surface-1 stroke-border-strong"
      />
      <path d="M52 62.5h216" stroke="url(#lp-goal-edge)" />
      <path
        d="M58 76l1.6 4.4L64 82l-4.4 1.6L58 88l-1.6-4.4L52 82l4.4-1.6z"
        className="fill-foreground"
      />
      <text
        x="74"
        y="88"
        fontSize="13"
        fontWeight="500"
        className="fill-foreground"
      >
        I want to learn statistics
        <tspan dx="2" className="lp-caret fill-(--lp-edge)">
          |
        </tspan>
      </text>

      <path
        d="M70 106v16"
        className="lp-pop stroke-border-strong"
        strokeDasharray="2 3"
        style={delay(1)}
      />

      {SUGGESTIONS.map((chip, index) => (
        <g key={chip.label} className="lp-pop" style={delay(index + 2)}>
          <rect
            x={chip.x - chip.width / 2}
            y="122"
            width={chip.width}
            height="26"
            rx="13"
            className={
              chip.picked
                ? "fill-surface-2 stroke-(--lp-edge)"
                : "fill-surface-1 stroke-border"
            }
          />
          <text
            x={chip.x}
            y="139"
            fontSize="11"
            textAnchor="middle"
            className={
              chip.picked ? "fill-foreground" : "fill-muted-foreground"
            }
          >
            {chip.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

const TICKS = Array.from({ length: 11 }, (_, index) => 30 + index * 26);

export function LevelIllustration() {
  return (
    <svg {...svgProps}>
      <defs>
        <linearGradient id="lp-level-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={stop("var(--lp-edge)", 0.45)} />
          <stop offset="1" style={stop("var(--lp-edge)", 0)} />
        </linearGradient>
      </defs>

      <ellipse cx="134" cy="120" rx="90" ry="50" className="lp-illo-glow" />

      <path d="M30 150h260" className="stroke-border-strong" />
      {TICKS.map((x) => (
        <path key={x} d={`M${x} 147v6`} className="stroke-border-strong" />
      ))}

      <path
        d="M30 150C80 150 92 96 134 96s58 54 108 54"
        className="stroke-faint"
        strokeDasharray="3 4"
      />
      <path
        d="M84 150c26 0 30-92 50-92s24 92 50 92z"
        fill="url(#lp-level-fill)"
        className="lp-pop"
        style={delay(3)}
      />
      <path
        d="M84 150c26 0 30-92 50-92s24 92 50 92"
        pathLength={1}
        className="lp-draw stroke-foreground"
        strokeWidth="1.5"
      />

      <path
        d="M134 64v86"
        className="lp-pop stroke-(--lp-edge)"
        strokeDasharray="2 3"
        style={delay(4)}
      />
      <circle
        cx="134"
        cy="150"
        r="10"
        className="fill-(--lp-edge) opacity-40"
      />
      <circle cx="134" cy="150" r="4.5" className="fill-foreground" />

      <g className="lp-pop" style={delay(5)}>
        <rect
          x="98"
          y="26"
          width="72"
          height="24"
          rx="12"
          className="fill-surface-1 stroke-(--lp-edge)"
        />
        <text
          x="134"
          y="42"
          fontSize="11"
          fontWeight="500"
          textAnchor="middle"
          className="fill-foreground"
        >
          You are here
        </text>
      </g>

      <text x="30" y="174" fontSize="10" className="fill-muted-foreground">
        New to it
      </text>
      <text
        x="290"
        y="174"
        fontSize="10"
        textAnchor="end"
        className="fill-muted-foreground"
      >
        Expert
      </text>
    </svg>
  );
}

const NODES = [
  { x: 40, y: 152, state: "done" },
  { x: 96, y: 132, state: "done" },
  { x: 152, y: 110, state: "current" },
  { x: 206, y: 88, state: "skipped" },
  { x: 256, y: 68, state: "ahead" },
  { x: 296, y: 50, state: "ahead" },
] as const;

export function PathIllustration() {
  return (
    <svg {...svgProps}>
      <defs>
        <linearGradient id="lp-path-done" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={stop("var(--foreground)", 0.25)} />
          <stop offset="1" style={stop("var(--foreground)")} />
        </linearGradient>
        <marker
          id="lp-path-arrow"
          viewBox="0 0 8 8"
          refX="6"
          refY="4"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M1 1l5 3-5 3" className="stroke-(--lp-edge)" fill="none" />
        </marker>
      </defs>

      <ellipse cx="152" cy="110" rx="70" ry="44" className="lp-illo-glow" />

      <path
        d="M152 110c28 0 26-22 54-22s22-20 50-20 22-18 40-18"
        className="stroke-border-strong"
        strokeDasharray="3 4"
      />
      <path
        d="M40 152c30 0 28-20 56-20s28-22 56-22"
        pathLength={1}
        stroke="url(#lp-path-done)"
        strokeWidth="1.5"
        className="lp-draw"
      />

      <g className="lp-pop" style={delay(4)}>
        <path
          d="M160 100C180 56 230 46 250 60"
          className="stroke-(--lp-edge)"
          strokeDasharray="3 3"
          markerEnd="url(#lp-path-arrow)"
        />
        <rect
          x="160"
          y="20"
          width="96"
          height="24"
          rx="12"
          className="fill-surface-1 stroke-(--lp-edge)"
        />
        <text
          x="208"
          y="36"
          fontSize="11"
          fontWeight="500"
          textAnchor="middle"
          className="fill-foreground"
        >
          Already know it
        </text>
      </g>

      {NODES.map(({ x, y, state }, index) => (
        <g key={`${x}-${y}`} className="lp-pop" style={delay(index * 0.6)}>
          {state === "done" && (
            <>
              <circle cx={x} cy={y} r="8" className="fill-foreground" />
              <path
                d={`M${x - 3.5} ${y}l2.5 2.5 4.5-5`}
                className="stroke-background"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}
          {state === "current" && (
            <>
              <circle
                cx={x}
                cy={y}
                r="12"
                className="fill-(--lp-edge) opacity-40"
              />
              <circle
                cx={x}
                cy={y}
                r="9"
                strokeWidth="1.5"
                className="fill-surface-1 stroke-foreground"
              />
              <circle cx={x} cy={y} r="3.5" className="fill-foreground" />
            </>
          )}
          {state === "skipped" && (
            <circle
              cx={x}
              cy={y}
              r="6"
              strokeDasharray="2 2"
              className="fill-surface-1 stroke-faint"
            />
          )}
          {state === "ahead" && (
            <circle
              cx={x}
              cy={y}
              r="6"
              className="fill-surface-1 stroke-border-strong"
            />
          )}
        </g>
      ))}
    </svg>
  );
}
