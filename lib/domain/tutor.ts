/**
 * Pure rules for the lesson tutor, shared by the route that builds its prompts
 * and the panel that drives the walkthrough. No I/O.
 *
 * The walkthrough's "context horizon" lives here: the tutor sees the blocks it
 * has covered (condensed), the block it is on (in full) and nothing after it.
 * The browser decides when to advance, so the model never receives a block
 * before the learner reaches it.
 */
import type { LessonBlock, LessonBlockKind } from "@/lib/db/models";

export const TUTOR_MESSAGE_MAX_CHARS = 2000;
/** Recent turns replayed to the model each request. */
export const TUTOR_HISTORY_WINDOW = 10;
/** Stored turns per session; older ones are trimmed on write. */
export const TUTOR_STORED_MESSAGES = 300;
/** Earlier lessons' recaps the tutor reads. */
export const TUTOR_RECAP_LIMIT = 5;
/** The quiet gap after a block before the walkthrough moves on. */
export const AUTO_ADVANCE_PAUSE_MS = 3000;
/** Wrong answers that earn a hint before the tutor explains the answer. */
export const PRACTICE_HINTS = 1;

const READING_WORDS_PER_SECOND = 3.8;
const MIN_READING_MS = 1500;
const MAX_READING_MS = 25_000;
const COVERED_BLOCK_CHARS = 320;
const COVERED_TOTAL_CHARS = 4500;
const CURRENT_BLOCK_CHARS = 6000;
const WHOLE_LESSON_BLOCK_CHARS = 1200;

export type TutorStep = "explain" | "practice" | "interactive";
export type PracticeFeedback = "correct" | "hint" | "reveal";

/** The fields of a lesson block the tutor reads. Both the stored block and its DTO fit. */
export type TutorBlock = Pick<
  LessonBlock,
  "kind" | "markdown" | "code" | "language" | "caption" | "prompt" | "type" | "choices"
> & {
  questionId?: string;
  correctKey?: string | null;
  explanation?: string | null;
  rubric?: string | null;
  spec?: string;
  artifactStatus?: LessonBlock["artifactStatus"];
};

export const BLOCK_KIND_LABEL: Record<LessonBlockKind, string> = {
  text: "Concept",
  analogy: "Analogy",
  example: "Example",
  code: "Code",
  practice: "Practice",
  interactive: "Demo",
};

export function stepFor(block: Pick<TutorBlock, "kind">): TutorStep {
  if (block.kind === "practice") return "practice";
  if (block.kind === "interactive") return "interactive";
  return "explain";
}

/** A demo that never got written is hidden on the page, so the tutor skips it too. */
export function isWalkable(block: Pick<TutorBlock, "kind" | "artifactStatus">): boolean {
  return block.kind !== "interactive" || block.artifactStatus === "ready";
}

/** The first walkable block at or after `from`, or null past the end. */
export function nextWalkableIndex(
  blocks: Pick<TutorBlock, "kind" | "artifactStatus">[],
  from: number,
): number | null {
  for (let i = Math.max(0, from); i < blocks.length; i++) {
    if (isWalkable(blocks[i])) return i;
  }
  return null;
}

/** The first answer right, or a hint first, then the full answer. */
export function practiceFeedback(correct: boolean, attempt: number): PracticeFeedback {
  if (correct) return "correct";
  return attempt <= PRACTICE_HINTS ? "hint" : "reveal";
}

/** How long a tutor message stays up before the walkthrough moves on: reading time plus the pause. */
export function readingDelayMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const reading = (words / READING_WORDS_PER_SECOND) * 1000;
  return Math.min(MAX_READING_MS, Math.max(MIN_READING_MS, reading)) + AUTO_ADVANCE_PAUSE_MS;
}

const GO_AHEAD =
  /^(y(es|ep|eah|up)?|ok(ay)?|k|sure|ready|continue|next|go( on| ahead)?|move on|let'?s go|got it|(all )?done|finished|makes sense|understood|i'?m ready|yes,? (continue|next|go on))[\s.!]*$/i;

/** A short "yes, carry on" that doesn't need the model. */
export function isGoAhead(text: string): boolean {
  return GO_AHEAD.test(text.trim());
}

/** Shorten to one line of prose. Only for summaries: it flattens code's indentation. */
function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

/** Shorten without touching line breaks or indentation, which code needs to keep its meaning. */
function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

function choiceList(choices: string[] | null | undefined): string {
  return (choices ?? []).map((c, i) => `  ${i}. ${c}`).join("\n");
}

/** The block's own content, without answer keys. */
function blockBody(block: TutorBlock): string {
  switch (block.kind) {
    case "code":
      return [
        block.caption ? `Caption: ${block.caption}` : "",
        "```" + (block.language ?? ""),
        (block.code ?? "")
          .split("\n")
          .map((line, i) => `${String(i + 1).padStart(2)}| ${line}`)
          .join("\n"),
        "```",
      ]
        .filter(Boolean)
        .join("\n");
    case "practice":
      return block.type === "mcq"
        ? `Question: ${block.prompt ?? ""}\nChoices:\n${choiceList(block.choices)}`
        : `Question (short answer): ${block.prompt ?? ""}`;
    case "interactive":
      return [
        block.caption ? `Demo: ${block.caption}` : "",
        block.spec ? `What the demo does: ${block.spec}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    default:
      return block.markdown ?? "";
  }
}

function heading(block: TutorBlock, index: number): string {
  return `[Block ${index + 1} · ${BLOCK_KIND_LABEL[block.kind]}]`;
}

/** The answer key, for feedback on an answer that's already been given. */
export function answerKey(block: TutorBlock): string {
  if (block.kind !== "practice") return "";
  const lines: string[] = [];
  if (block.type === "mcq" && block.correctKey != null) {
    const key = Number(block.correctKey);
    lines.push(`Correct choice: ${key}. ${block.choices?.[key] ?? ""}`);
  }
  if (block.rubric) lines.push(`What a correct answer needs: ${block.rubric}`);
  if (block.explanation) lines.push(`Explanation: ${block.explanation}`);
  return lines.join("\n");
}

/**
 * Everything before the cursor, condensed so a long lesson doesn't grow the
 * prompt. The most recent blocks win when the total runs over.
 */
export function coveredSoFar(blocks: TutorBlock[], cursor: number): string {
  const parts: string[] = [];
  let total = 0;
  for (let i = Math.min(cursor, blocks.length) - 1; i >= 0; i--) {
    const block = blocks[i];
    if (!isWalkable(block)) continue;
    const line = `${heading(block, i)} ${clip(blockBody(block), COVERED_BLOCK_CHARS)}`;
    if (total + line.length > COVERED_TOTAL_CHARS) break;
    parts.unshift(line);
    total += line.length;
  }
  return parts.length ? parts.join("\n") : "(nothing yet, this is the start of the lesson)";
}

export function currentBlock(blocks: TutorBlock[], index: number): string {
  const block = blocks[index];
  if (!block) return "(none)";
  return `${heading(block, index)}\n${truncate(blockBody(block), CURRENT_BLOCK_CHARS)}`;
}

/**
 * The whole lesson for doubt mode. A practice question's answer is included
 * only once the learner has answered it.
 */
export function wholeLesson(blocks: TutorBlock[], answered: ReadonlySet<string>): string {
  return blocks
    .map((block, i) => {
      if (!isWalkable(block)) return "";
      const body = truncate(blockBody(block), WHOLE_LESSON_BLOCK_CHARS);
      const key =
        block.kind === "practice" && block.questionId && answered.has(block.questionId)
          ? `\n${truncate(answerKey(block), WHOLE_LESSON_BLOCK_CHARS)}`
          : "";
      return `${heading(block, i)}\n${body}${key}`;
    })
    .filter(Boolean)
    .join("\n\n");
}

/** What the tutor says when it reaches a practice question. No model call needed. */
export function practiceIntro(block: Pick<TutorBlock, "type">): string {
  return block.type === "mcq"
    ? "Your turn. Pick an answer on the page and check it. I'll go from what you choose."
    : "Your turn. Write your answer on the page and check it. I'll go from what you write.";
}

/**
 * The note a finished walkthrough leaves for the lessons after it. Built from
 * what happened, not by the model, so it costs nothing and can't drift.
 */
export function lessonRecap(input: {
  title: string;
  objectives: string[];
  doubts: string[];
  missedQuestions: string[];
}): string {
  const lines = [`"${input.title}": ${input.objectives.join("; ")}.`];
  if (input.doubts.length) {
    lines.push(`Learner asked about: ${input.doubts.slice(-5).map((d) => clip(d, 140)).join(" | ")}`);
  }
  if (input.missedQuestions.length) {
    lines.push(`Missed at first: ${input.missedQuestions.map((q) => clip(q, 120)).join(" | ")}`);
  }
  return lines.join("\n");
}
