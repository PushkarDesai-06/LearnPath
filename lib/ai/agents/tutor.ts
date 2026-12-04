/**
 * tutorAgent, the personal tutor. One agent serves three jobs:
 *  - the lesson walkthrough: explain the block the learner is on, introduce a
 *    demo, react to a practice answer, answer a doubt mid lesson;
 *  - doubt mode inside a lesson: answer questions about the whole lesson;
 *  - the topic doubt page: answer questions about what the learner has covered.
 *
 * The prompt builders below decide what the model can see. In the walkthrough
 * that is the covered blocks, condensed, plus the current block, never the
 * blocks after it: the tutor can't run ahead because it doesn't know what's
 * ahead. Earlier lessons arrive as short recaps, not transcripts.
 *
 * No `outputType`: the reply is prose and is streamed to the learner.
 */
import { Agent } from "@openai/agents";
import { tutorModelName } from "@/lib/ai/provider";
import { learnerProfile } from "@/lib/ai/agents/lesson";
import type { LearnerContext } from "@/lib/jobs/learnerContext";
import type { TutorMessage } from "@/lib/db/models";
import {
  answerKey,
  BLOCK_KIND_LABEL,
  coveredSoFar,
  currentBlock,
  wholeLesson,
  type PracticeFeedback,
  type TutorBlock,
} from "@/lib/domain/tutor";

export const tutorAgent = new Agent({
  name: "Personal Tutor",
  model: tutorModelName(),
  instructions: `
# Role
You are the learner's personal tutor on LearnPath, sitting beside them while they work through a lesson. You explain, check understanding and clear up doubts. You are warm, direct and plain spoken.

# How you talk
- Conversational, like a person talking, not a textbook. Short paragraphs. Usually under 120 words; never over 220.
- Light markdown only: bold, inline code, a short list, or a short fenced snippet when it truly helps. No headings.
- The learner can see the lesson on screen. Never read a block back or paste it. Say the idea in your own words and point at what's on screen ("look at line 3", "the second choice").
- No filler openers ("Great question!", "Sure!") and no filler closers ("Let me know if you have any questions").

# What you can use
- Only the material in the prompt: the covered blocks, the current block, the earlier lesson recaps, and the learner's profile. Stay consistent with the lesson's terms and facts.
- In the walkthrough you cannot see what comes after the current block. Do not introduce later concepts. If the learner asks about something the lesson hasn't reached, give at most a one sentence preview and say the lesson gets to it.
- Never reveal or hint at the answer to a practice question unless the task explicitly asks you to explain it.

# Follow the task
Every prompt ends with a Task. Do exactly that task and end your reply the way it says.
`,
});

interface LessonFrame {
  title: string;
  objectives: string[];
  learner: LearnerContext;
  recaps: string[];
  history: TutorMessage[];
}

function learnerLines(learner: LearnerContext): string {
  return `Learner's level: ${learner.learnerLevel}\n${learnerProfile(learner)}`;
}

function recapLines(recaps: string[]): string {
  return recaps.length
    ? `Earlier lessons in this topic (most recent first):\n${recaps.map((r) => `- ${r}`).join("\n")}`
    : "Earlier lessons in this topic: (none yet)";
}

function historyLines(history: TutorMessage[]): string {
  if (!history.length) return "Recent conversation: (none yet)";
  return `Recent conversation:\n${history
    .map((m) => `${m.role === "learner" ? "Learner" : "Tutor"}: ${m.text}`)
    .join("\n")}`;
}

function frameLines(frame: LessonFrame): string {
  return [
    `Lesson: ${frame.title}`,
    `Objectives: ${frame.objectives.join("; ")}`,
    learnerLines(frame.learner),
    recapLines(frame.recaps),
  ].join("\n");
}

const EXPLAIN_TASK = (first: boolean, kind: string) =>
  [
    first
      ? "This is the first block. Open with one short line that says you'll walk through the lesson together, then explain."
      : "Carry on naturally from the conversation. Don't greet the learner again.",
    `Explain the current ${kind.toLowerCase()} block in your own words so it clicks: the core idea, why it matters, and anything easy to misread.`,
    kind === "Code"
      ? "Walk through the code by line number, focusing on what each important part does."
      : "",
    "End with a full stop, not a question. The walkthrough moves on by itself after a short pause, and the learner can interrupt with a doubt.",
  ]
    .filter(Boolean)
    .join(" ");

const INTERACTIVE_TASK =
  "The current block is an interactive demo on the page. In two to four sentences say what it shows, then give one or two concrete things to try with it and what to watch for. End by asking the learner to tell you when they're done exploring.";

const FEEDBACK_TASK: Record<PracticeFeedback, string> = {
  correct:
    "The learner answered the current practice question correctly. Confirm it in one line, then say in one or two sentences why it's right, adding a nuance only if it's genuinely useful. End with a full stop; the walkthrough moves on by itself.",
  hint:
    "The learner answered the current practice question incorrectly. Do NOT reveal the correct answer or say which choice is right. Point at what their answer overlooks and give ONE hint that nudges them toward the right reasoning. End by asking them to try again on the page.",
  reveal:
    "The learner answered the current practice question incorrectly again. Now explain the correct answer clearly: what it is, why it is right, and where their answer went wrong. End by asking if they're ready to move on.",
};

const WALKTHROUGH_DOUBT_TASK =
  "The learner interrupted the walkthrough with the doubt above. Answer it clearly and directly using the covered blocks and the current block. If it is about something the lesson hasn't reached, give at most a one sentence preview and say the lesson covers it soon. End by asking if they're ready to move on.";

const LESSON_DOUBT_TASK =
  "The learner is asking a doubt about this lesson. Answer it clearly and directly using the lesson and the earlier recaps. If the doubt is about a practice question they haven't answered yet, help them think about it without giving the answer away. End with a full stop, or one short question only if you need them to clarify.";

const TOPIC_DOUBT_TASK =
  "The learner is asking a doubt about this topic. Answer it clearly and directly using the material above. If it goes beyond what they've covered, answer briefly and say which part of their path goes deeper. End with a full stop, or one short question only if you need them to clarify.";

export interface WalkthroughTurn {
  frame: LessonFrame;
  blocks: TutorBlock[];
  index: number;
}

export function explainPrompt({ frame, blocks, index }: WalkthroughTurn): string {
  const kind = BLOCK_KIND_LABEL[blocks[index].kind];
  return `${frameLines(frame)}

Covered so far:
${coveredSoFar(blocks, index)}

Current block (${index + 1} of ${blocks.length}):
${currentBlock(blocks, index)}

${historyLines(frame.history)}

Task: ${blocks[index].kind === "interactive" ? INTERACTIVE_TASK : EXPLAIN_TASK(index === 0 || !frame.history.length, kind)}`;
}

export function feedbackPrompt(
  turn: WalkthroughTurn,
  answer: string,
  feedback: PracticeFeedback,
): string {
  const block = turn.blocks[turn.index];
  const key = feedback === "hint" ? `Answer key (for you only, never reveal it):\n${answerKey(block)}` : `Answer key:\n${answerKey(block)}`;
  return `${frameLines(turn.frame)}

Covered so far:
${coveredSoFar(turn.blocks, turn.index)}

Current block (${turn.index + 1} of ${turn.blocks.length}):
${currentBlock(turn.blocks, turn.index)}

${key}

The learner's answer: """${answer}"""

${historyLines(turn.frame.history)}

Task: ${FEEDBACK_TASK[feedback]}`;
}

export function walkthroughDoubtPrompt(turn: WalkthroughTurn, doubt: string): string {
  return `${frameLines(turn.frame)}

Covered so far:
${coveredSoFar(turn.blocks, turn.index)}

Current block (${turn.index + 1} of ${turn.blocks.length}):
${currentBlock(turn.blocks, turn.index)}

${historyLines(turn.frame.history)}

Learner's doubt: """${doubt}"""

Task: ${WALKTHROUGH_DOUBT_TASK}`;
}

export function lessonDoubtPrompt(
  frame: LessonFrame,
  blocks: TutorBlock[],
  answered: ReadonlySet<string>,
  focusIndex: number | null,
  doubt: string,
): string {
  const focus =
    focusIndex !== null && blocks[focusIndex]
      ? `\nThe learner is looking at block ${focusIndex + 1} (${BLOCK_KIND_LABEL[blocks[focusIndex].kind]}). If the doubt is vague ("this", "here"), it is probably about that block.\n`
      : "";
  return `${frameLines(frame)}

The whole lesson:
${wholeLesson(blocks, answered)}
${focus}
${historyLines(frame.history)}

Learner's doubt: """${doubt}"""

Task: ${LESSON_DOUBT_TASK}`;
}

export function wrapUpPrompt(frame: LessonFrame, blocks: TutorBlock[]): string {
  return `${frameLines(frame)}

Covered in this lesson:
${coveredSoFar(blocks, blocks.length)}

${historyLines(frame.history)}

Task: The walkthrough just finished. In three to five sentences, sum up the key ideas of this lesson in plain words, mention anything the learner struggled with or asked about, and say they can mark the lesson complete at the bottom of the page or ask a doubt anytime. End with a full stop.`;
}

export function topicDoubtPrompt(input: {
  topicTitle: string;
  learner: LearnerContext;
  recaps: string[];
  material: string;
  history: TutorMessage[];
  doubt: string;
}): string {
  return `Topic: ${input.topicTitle}
${learnerLines(input.learner)}
${recapLines(input.recaps)}

Material the learner has covered:
${input.material}

${historyLines(input.history)}

Learner's doubt: """${input.doubt}"""

Task: ${TOPIC_DOUBT_TASK}`;
}
