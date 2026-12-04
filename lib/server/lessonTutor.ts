/**
 * One turn of the lesson tutor. The browser drives the walkthrough (it owns the
 * pause and decides when to move on) and sends one event per step; this module
 * checks the learner may see the lesson, builds the prompt for that step with
 * only the blocks the learner has reached, and streams the tutor's reply.
 *
 * The walkthrough and the lesson's doubts are separate threads: each prompt
 * carries only its own thread's history. Doubts from both reach the recap.
 *
 * The reply and the turn that caused it are saved together once the stream
 * finishes, so a failed or abandoned reply leaves no half turn behind. The
 * cursor is saved up front: reaching a block is progress even if the tutor's
 * explanation of it fails.
 *
 * Nothing here moves mastery. Practice answers are graded and counted by the
 * practice route; the tutor only reacts to them.
 */
import { ObjectId } from "mongodb";
import { lessonsCollection } from "@/lib/db/collections";
import type {
  LessonBlock,
  LessonDoc,
  TutorMessage,
  TutorSessionDoc,
  TutorThread,
} from "@/lib/db/models";
import {
  explainPrompt,
  feedbackPrompt,
  lessonDoubtPrompt,
  tutorAgent,
  walkthroughDoubtPrompt,
  wrapUpPrompt,
  type WalkthroughTurn,
} from "@/lib/ai/agents/tutor";
import { fixedText, streamAgentText, streamTextResponse } from "@/lib/ai/streamAgent";
import { gradeMcq } from "@/lib/domain/grade";
import {
  isWalkable,
  lessonRecap,
  practiceFeedback,
  practiceIntro,
  stepFor,
  TUTOR_HISTORY_WINDOW,
} from "@/lib/domain/tutor";
import { loadLearnerContext } from "@/lib/jobs/learnerContext";
import { locateLesson, type LocatedLesson } from "@/lib/server/curriculumLocate";
import { requireLessonAccess } from "@/lib/server/lessonAccess";
import { isLessonReady } from "@/lib/server/lessonReady";
import {
  appendTutorTurns,
  clearDoubts,
  earlierRecaps,
  openTutorSession,
  threadTurns,
  tutorTurn,
  updateTutorSession,
} from "@/lib/server/tutorSession";
import { badRequest, conflict, notFound } from "@/lib/http";

export type LessonTutorEvent =
  | { type: "step"; blockIndex: number }
  | { type: "practice_result"; blockIndex: number; answer: string; correct: boolean; attempt: number }
  | { type: "doubt"; mode: "walkthrough" | "doubt"; blockIndex: number | null; message: string }
  | { type: "finish" };

interface TurnContext {
  located: LocatedLesson;
  lesson: LessonDoc;
  session: TutorSessionDoc;
}

async function loadTurnContext(userId: ObjectId, lessonRef: string): Promise<TurnContext> {
  const located = await locateLesson(userId, lessonRef);
  if (!located) throw notFound("Lesson not found");
  requireLessonAccess(located.curriculum, lessonRef);
  const lessons = await lessonsCollection();
  const lesson = await lessons
    .findOne({ userId, curriculumId: located.curriculum._id, lessonRef })
    .lean();
  if (!lesson || !isLessonReady(lesson)) throw conflict("This lesson isn't ready yet.");
  const session = await openTutorSession(userId, located.curriculum._id, lessonRef);
  return { located, lesson, session };
}

function blockAt(lesson: LessonDoc, index: number | null): LessonBlock {
  const block = index === null ? undefined : lesson.blocks[index];
  if (!block) throw badRequest("That block doesn't exist in this lesson");
  return block;
}

/**
 * The walkthrough sees nothing ahead of the learner, and that includes its own
 * earlier explanations of later blocks when the learner jumps back.
 */
const reachedBy = (turn: TutorMessage, index: number) =>
  turn.blockIndex === null || turn.blockIndex === undefined || turn.blockIndex <= index;

async function walkthroughTurn(
  ctx: TurnContext,
  index: number,
  thread: TutorThread = "walkthrough",
): Promise<WalkthroughTurn> {
  const { located, lesson, session } = ctx;
  const [learner, recaps] = await Promise.all([
    loadLearnerContext(located.curriculum, located.lesson),
    earlierRecaps(session.userId, session.curriculumId, session.lessonRef),
  ]);
  return {
    frame: {
      title: lesson.title,
      objectives: located.lesson.objectives,
      learner,
      recaps,
      history: threadTurns(session, thread)
        .filter((turn) => thread === "doubt" || reachedBy(turn, index))
        .slice(-TUTOR_HISTORY_WINDOW),
    },
    blocks: lesson.blocks,
    index,
  };
}

/** Questions the learner has answered at least once, here or on the page. */
function answeredQuestions(ctx: TurnContext): Set<string> {
  const answered = new Set(
    (ctx.located.lesson.practiceAttempts ?? []).map((attempt) => attempt.questionId),
  );
  for (const message of ctx.session.messages) {
    if (message.kind !== "answer" || message.blockIndex === null) continue;
    const id = ctx.lesson.blocks[message.blockIndex]?.questionId;
    if (id) answered.add(id);
  }
  return answered;
}

function reply(
  ctx: TurnContext,
  chunks: (stop: AbortSignal) => AsyncIterable<string>,
  learnerTurn: TutorMessage | null,
  tutorKind: TutorMessage["kind"],
  blockIndex: number | null,
  thread: TutorThread = "walkthrough",
): Promise<Response> {
  return streamTextResponse(chunks, (text) =>
    appendTutorTurns(ctx.session, thread, [
      ...(learnerTurn ? [learnerTurn] : []),
      tutorTurn("tutor", tutorKind, text, blockIndex, thread),
    ]),
  );
}

async function step(ctx: TurnContext, index: number): Promise<Response> {
  const block = blockAt(ctx.lesson, index);
  if (!isWalkable(block)) throw badRequest("That block can't be walked through");
  await updateTutorSession(ctx.session._id, { cursor: index, status: "active", completedAt: null });

  const kind = stepFor(block);
  if (kind === "practice") return reply(ctx, () => fixedText(practiceIntro(block)), null, "practice", index);
  const turn = await walkthroughTurn(ctx, index);
  return reply(ctx, (stop) => streamAgentText(tutorAgent, explainPrompt(turn), stop), null, kind, index);
}

async function practiceResult(
  ctx: TurnContext,
  event: Extract<LessonTutorEvent, { type: "practice_result" }>,
): Promise<Response> {
  const block = blockAt(ctx.lesson, event.blockIndex);
  if (block.kind !== "practice") throw badRequest("That block isn't a practice question");

  // An MCQ is re-graded here, the same way the practice route grades it. A short
  // answer's verdict came from the grading agent in that route; the tutor only
  // reacts to it, so trusting it can't change anything that's scored.
  const isMcq = block.type === "mcq";
  const correct = isMcq ? gradeMcq(event.answer, block.correctKey, block.choices) : event.correct;
  const answer = isMcq ? (block.choices?.[Number(event.answer)] ?? event.answer) : event.answer;
  const feedback = practiceFeedback(correct, event.attempt);

  const turn = await walkthroughTurn(ctx, event.blockIndex);
  return reply(
    ctx,
    (stop) => streamAgentText(tutorAgent, feedbackPrompt(turn, answer, feedback), stop),
    tutorTurn("learner", "answer", answer, event.blockIndex),
    "feedback",
    event.blockIndex,
  );
}

async function doubt(
  ctx: TurnContext,
  event: Extract<LessonTutorEvent, { type: "doubt" }>,
): Promise<Response> {
  const learnerTurn = tutorTurn("learner", "doubt", event.message, event.blockIndex, event.mode);
  if (event.mode === "walkthrough") {
    const index = event.blockIndex ?? ctx.session.cursor;
    blockAt(ctx.lesson, index);
    const turn = await walkthroughTurn(ctx, index);
    return reply(
      ctx,
      (stop) => streamAgentText(tutorAgent, walkthroughDoubtPrompt(turn, event.message), stop),
      learnerTurn,
      "reply",
      index,
    );
  }

  const focus =
    event.blockIndex !== null && ctx.lesson.blocks[event.blockIndex] ? event.blockIndex : null;
  const turn = await walkthroughTurn(ctx, ctx.session.cursor, "doubt");
  const prompt = lessonDoubtPrompt(
    turn.frame,
    ctx.lesson.blocks,
    answeredQuestions(ctx),
    focus,
    event.message,
  );
  return reply(ctx, (stop) => streamAgentText(tutorAgent, prompt, stop), learnerTurn, "reply", focus, "doubt");
}

async function finish(ctx: TurnContext): Promise<Response> {
  const { lesson, located, session } = ctx;
  const questionPrompt = new Map(
    lesson.blocks.filter((b) => b.questionId).map((b) => [b.questionId!, b.prompt ?? ""]),
  );
  const recap = lessonRecap({
    title: lesson.title,
    objectives: located.lesson.objectives,
    doubts: [...session.messages, ...threadTurns(session, "doubt")]
      .filter((m) => m.kind === "doubt")
      .map((m) => m.text),
    missedQuestions: (located.lesson.practiceAttempts ?? [])
      .filter((attempt) => !attempt.correct)
      .map((attempt) => questionPrompt.get(attempt.questionId) ?? "")
      .filter(Boolean),
  });
  const done = {
    cursor: lesson.blocks.length,
    status: "completed" as const,
    recap,
    completedAt: new Date(),
  };
  // The recap is what later lessons read, so it's saved even if the goodbye fails.
  await updateTutorSession(session._id, done);
  const turn = await walkthroughTurn(ctx, session.cursor);
  return reply(
    ctx,
    (stop) => streamAgentText(tutorAgent, wrapUpPrompt(turn.frame, lesson.blocks), stop),
    null,
    "wrap",
    null,
  );
}

export async function lessonTutorTurn(
  userId: ObjectId,
  lessonRef: string,
  event: LessonTutorEvent,
): Promise<Response> {
  const ctx = await loadTurnContext(userId, lessonRef);
  switch (event.type) {
    case "step":
      return step(ctx, event.blockIndex);
    case "practice_result":
      return practiceResult(ctx, event);
    case "doubt":
      return doubt(ctx, event);
    case "finish":
      return finish(ctx);
  }
}

/** Empties a lesson's doubt thread; its walkthrough is untouched. */
export async function clearLessonDoubts(userId: ObjectId, lessonRef: string): Promise<void> {
  const located = await locateLesson(userId, lessonRef);
  if (!located) throw notFound("Lesson not found");
  await clearDoubts(userId, located.curriculum._id, lessonRef);
}
