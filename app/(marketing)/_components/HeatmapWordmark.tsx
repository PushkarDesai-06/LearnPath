"use client";

import { useEffect, useRef } from "react";

const STACK_BELOW_WIDTH = 600;
const TOP_PADDING = 12;
const VISIBLE_CAP_FRACTION = 0.76;
const CAP_HEIGHT_EM = 0.727;
const LINE_GAP_EM = 0.16;
const LETTER_SPACING_EM = -0.05;
const L_KERNING_EM = 0.08;
const FILLED_COVERAGE = 0.45;
const GRID_ALPHA = 0.04;

const TRAIL_RADIUS = 110;
const TRAIL_EASE_IN = 0.09;
const TRAIL_COOL = 0.94;
const TRAIL_LETTER_BOOST = 0.4;
const TRAIL_GRID_BOOST = 0.07;
const REVEAL_MS = 1400;

type Cell = {
  x: number;
  y: number;
  filled: boolean;
  fade: number;
  strength: number;
  revealOrder: number;
  heat: number;
  target: number;
};

type Layout = {
  cells: Cell[];
  cellSize: number;
  width: number;
  height: number;
};

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}

function cellSizeFor(width: number) {
  if (width < STACK_BELOW_WIDTH) return 7;
  if (width < 900) return 8;
  return 10;
}

function linesFor(width: number) {
  return width < STACK_BELOW_WIDTH ? ["Learn", "Path"] : ["LearnPath"];
}

function setFont(ctx: CanvasRenderingContext2D, size: number, family: string) {
  ctx.font = `600 ${size}px ${family}`;
  ctx.letterSpacing = `${LETTER_SPACING_EM * size}px`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
}

function splitLeadingL(text: string) {
  return text.startsWith("L") ? ["L", text.slice(1)] : ["", text];
}

function lineWidth(ctx: CanvasRenderingContext2D, text: string, size: number) {
  const [lead, rest] = splitLeadingL(text);
  if (!lead) return ctx.measureText(rest).width;
  return (
    ctx.measureText(lead).width -
    L_KERNING_EM * size +
    ctx.measureText(rest).width
  );
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  baseline: number,
  size: number,
) {
  const [lead, rest] = splitLeadingL(text);
  if (lead) {
    ctx.fillText(lead, x, baseline);
    ctx.fillText(
      rest,
      x + ctx.measureText(lead).width - L_KERNING_EM * size,
      baseline,
    );
  } else {
    ctx.fillText(rest, x, baseline);
  }
}

function buildLayout(width: number, family: string): Layout {
  const cellSize = cellSizeFor(width);
  const lines = linesFor(width);
  const mask = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true })!;

  setFont(mask, 100, family);
  const widest = Math.max(...lines.map((line) => lineWidth(mask, line, 100)));
  const size = (100 * width) / widest;
  const cap = CAP_HEIGHT_EM * size;
  const gap = LINE_GAP_EM * size;
  const leadingLines = lines.length - 1;
  const fullHeight =
    Math.ceil(TOP_PADDING + cap * lines.length + gap * leadingLines) + 2;
  const height = Math.round(
    TOP_PADDING + (cap + gap) * leadingLines + cap * VISIBLE_CAP_FRACTION,
  );

  mask.canvas.width = width;
  mask.canvas.height = fullHeight;
  setFont(mask, size, family);
  mask.fillStyle = "#fff";
  lines.forEach((line, index) => {
    const baseline = TOP_PADDING + cap * (index + 1) + gap * index;
    drawLine(
      mask,
      line,
      (width - lineWidth(mask, line, size)) / 2,
      baseline,
      size,
    );
  });
  const alpha = mask.getImageData(0, 0, width, fullHeight).data;

  const random = seededRandom(17);
  const columns = Math.floor(width / cellSize);
  const rows = Math.ceil(height / cellSize);
  const offsetX = (width - columns * cellSize) / 2;
  const cells: Cell[] = [];

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = offsetX + column * cellSize;
      const y = row * cellSize;
      let coverage = 0;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const px = Math.floor(x + ((sx + 0.5) * cellSize) / 4);
          const py = Math.floor(y + ((sy + 0.5) * cellSize) / 4);
          if (px < width && py < fullHeight)
            coverage += alpha[(py * width + px) * 4 + 3] / 255;
        }
      }
      const fade =
        1 - Math.pow(Math.min(1, (y + cellSize / 2) / height), 1.8) * 0.85;
      cells.push({
        x,
        y,
        filled: coverage / 16 > FILLED_COVERAGE,
        fade,
        strength: fade * (0.62 + 0.38 * random()),
        revealOrder: (x / width) * 0.75 + (y / height) * 0.25,
        heat: 0,
        target: 0,
      });
    }
  }

  return { cells, cellSize, width, height };
}

function revealAmount(order: number, progress: number) {
  return Math.min(1, Math.max(0, (progress * 1.6 - order) / 0.6));
}

/** A cropped, heatmap-celled LearnPath wordmark that warms softly under the pointer. */
export function HeatmapWordmark() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let layout: Layout | null = null;
    let color = "";
    let revealStart: number | null = reducedMotion ? -Infinity : null;
    let frame = 0;
    let disposed = false;

    const readColor = () => {
      color = getComputedStyle(document.documentElement)
        .getPropertyValue("--foreground")
        .trim();
    };

    const revealProgress = (now: number) => {
      if (revealStart === null) return 0;
      return Math.min(1, (now - revealStart) / REVEAL_MS);
    };

    const draw = (now: number) => {
      if (!layout) return;
      const { cells, cellSize, width, height } = layout;
      const inset = cellSize * 0.125;
      const side = cellSize - inset * 2;
      const progress = revealProgress(now);

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = color;
      for (const cell of cells) {
        const visible = revealAmount(cell.revealOrder, progress);
        const alpha = cell.filled
          ? (cell.strength +
              (1 - cell.strength) * TRAIL_LETTER_BOOST * cell.heat) *
            visible
          : (GRID_ALPHA + TRAIL_GRID_BOOST * cell.heat) * cell.fade;
        if (alpha < 0.004) continue;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.roundRect(
          cell.x + inset,
          cell.y + inset,
          side,
          side,
          cellSize * 0.22,
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const step = (now: number) => {
      frame = 0;
      if (!layout || disposed) return;
      let active = revealStart !== null && revealProgress(now) < 1;
      for (const cell of layout.cells) {
        cell.heat += (cell.target - cell.heat) * TRAIL_EASE_IN;
        cell.target *= TRAIL_COOL;
        if (cell.target < 0.005) cell.target = 0;
        if (cell.heat < 0.005 && cell.target === 0) cell.heat = 0;
        else active = true;
      }
      draw(now);
      if (active) frame = requestAnimationFrame(step);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };

    const relayout = () => {
      const width = canvas.clientWidth;
      if (!width) return;
      layout = buildLayout(width, getComputedStyle(canvas).fontFamily);
      const ratio = window.devicePixelRatio || 1;
      canvas.style.height = `${layout.height}px`;
      canvas.style.aspectRatio = "auto";
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(layout.height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw(performance.now());
    };

    const warm = (event: PointerEvent) => {
      if (!layout || reducedMotion) return;
      const bounds = canvas.getBoundingClientRect();
      const px = event.clientX - bounds.left;
      const py = event.clientY - bounds.top;
      const half = layout.cellSize / 2;
      for (const cell of layout.cells) {
        const distance = Math.hypot(cell.x + half - px, cell.y + half - py);
        if (distance < TRAIL_RADIUS) {
          cell.target = Math.max(
            cell.target,
            (1 - distance / TRAIL_RADIUS) ** 2,
          );
        }
      }
      schedule();
    };

    const resizeObserver = new ResizeObserver(relayout);
    const themeObserver = new MutationObserver(() => {
      readColor();
      draw(performance.now());
    });
    const revealObserver = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        revealObserver.disconnect();
        if (revealStart === null) revealStart = performance.now();
        schedule();
      },
      { threshold: 0.3 },
    );

    readColor();
    document.fonts.ready.then(() => {
      if (disposed) return;
      relayout();
      resizeObserver.observe(canvas);
      revealObserver.observe(canvas);
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });
    canvas.addEventListener("pointermove", warm);
    canvas.addEventListener("pointerdown", warm);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      revealObserver.disconnect();
      canvas.removeEventListener("pointermove", warm);
      canvas.removeEventListener("pointerdown", warm);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="block aspect-[9/5] w-full touch-pan-y select-none sm:aspect-[8/1]"
    />
  );
}
