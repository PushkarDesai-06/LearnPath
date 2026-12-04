import type { LessonBlockDTO } from "@/lib/data/types";

/** What the tutor panel needs to know about each block, without its content. */
export interface TutorBlockMeta {
  kind: LessonBlockDTO["kind"];
  questionId?: string;
  artifactStatus?: LessonBlockDTO["artifactStatus"];
  /** A short line to name the block in "jump to" lists. */
  snippet: string;
}

const SNIPPET_CHARS = 70;

function firstLine(text: string | undefined | null): string {
  const line = (text ?? "")
    .split("\n")
    .map((l) => l.replace(/^[#>*\-\s`]+/, "").replace(/[*_`]/g, "").trim())
    .find(Boolean);
  if (!line) return "";
  return line.length > SNIPPET_CHARS ? `${line.slice(0, SNIPPET_CHARS)}…` : line;
}

export function tutorBlockMeta(block: LessonBlockDTO): TutorBlockMeta {
  const snippet =
    block.kind === "practice"
      ? firstLine(block.prompt)
      : block.kind === "code" || block.kind === "interactive"
        ? firstLine(block.caption) || firstLine(block.code)
        : firstLine(block.markdown);
  return {
    kind: block.kind,
    questionId: block.questionId,
    artifactStatus: block.artifactStatus,
    snippet,
  };
}
