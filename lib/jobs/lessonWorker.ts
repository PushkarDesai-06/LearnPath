/**
 * Lesson generation job.
 *
 * A lesson doc is created in `genStatus: "generating"` the first time its page
 * polls `GET /api/lesson/[id]` (the unique (userId, curriculumId, lessonRef)
 * index makes that the dedup point). The same route schedules `runLessonJob`
 * with `after()`, so generation runs in the invocation that served the poll,
 * after its response is sent. No timer loops: Vercel freezes an instance between
 * requests, so only work tied to a request is guaranteed to run.
 *
 * Properties:
 *  - Dedup: claims are atomic and per lesson; only the current claim may save results.
 *  - Recovery: a run killed mid flight leaves its claim behind. Once it is older
 *    than CLAIM_STALE_MS the next poll takes it over, up to MAX_LESSON_ATTEMPTS runs.
 */
import { randomUUID } from "node:crypto";
import { lessonsCollection, progressEventsCollection } from "@/lib/db/collections";
import type { LessonBlock, LessonDoc } from "@/lib/db/models";
import { runLessonAgent } from "@/lib/ai/agents/lesson";
import { modelName } from "@/lib/ai/provider";
import { locateLesson } from "@/lib/server/curriculumLocate";
import { mutateCurriculum } from "@/lib/server/curriculumMutation";
import { ObjectId } from "mongodb";
import {
  CLAIM_STALE_MS,
  MAX_LESSON_ATTEMPTS,
  LessonGoneError,
  isLessonGone,
} from "@/lib/jobs/lessonPolicy";
import { loadLearnerContext } from "@/lib/jobs/learnerContext";

/**
 * The lesson agent's structured output marks per-kind fields nullish, so a block
 * may carry explicit nulls for fields its kind doesn't use. Drop those so the
 * stored block matches LessonBlock (whose optional fields are undefined, not
 * null). `kind` is never null, so the result is always a valid LessonBlock.
 */
function stripNullFields(block: Record<string, unknown>): LessonBlock {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(block)) {
    if (v !== null) out[k] = v;
  }
  return out as unknown as LessonBlock;
}

/**
 * Give practice blocks a `questionId`, every other block a `blockId` (what block
 * variants are keyed by), and the (at most one) interactive block a pending
 * artifact state. The prompt asks for one interactive block at most; extras are
 * dropped rather than failing an otherwise good lesson.
 */
export function assignBlockIds(blocks: LessonBlock[]): LessonBlock[] {
  let seenInteractive = false;
  return blocks.flatMap((b): LessonBlock[] => {
    if (b.kind === "practice") return [{ ...b, questionId: randomUUID() }];
    if (b.kind === "interactive") {
      if (seenInteractive) return [];
      seenInteractive = true;
      return [{ ...b, blockId: randomUUID(), artifactStatus: "pending" }];
    }
    return [{ ...b, blockId: randomUUID() }];
  });
}

/** Claim, generate, and never throw: this runs after the response, with nobody to report to. */
export async function runLessonJob(lessonId: ObjectId): Promise<void> {
  try {
    const doc = await claimLesson(lessonId);
    if (doc) await generate(doc);
  } catch (error) {
    console.error("[lessons] job error:", lessonId.toHexString(), error);
  }
}

/**
 * Atomically claim one generating lesson if nobody holds a live claim on it.
 * A lesson already out of attempts is marked failed instead.
 */
export async function claimLesson(lessonId: ObjectId): Promise<LessonDoc | null> {
  const lessons = await lessonsCollection();
  const staleBefore = new Date(Date.now() - CLAIM_STALE_MS);
  const unclaimed = { $or: [{ claimedAt: null }, { claimedAt: { $lt: staleBefore } }] };
  await lessons.updateOne(
    { _id: lessonId, genStatus: "generating", generationAttempts: { $gte: MAX_LESSON_ATTEMPTS }, ...unclaimed },
    { $set: { genStatus: "failed", genError: "Generation timed out", failedAt: new Date(), claimedAt: null, claimToken: null } },
  );
  const doc = await lessons
    .findOneAndUpdate(
      {
        _id: lessonId,
        genStatus: "generating",
        $and: [
          unclaimed,
          { $or: [{ generationAttempts: { $lt: MAX_LESSON_ATTEMPTS } }, { generationAttempts: { $exists: false } }] },
        ],
      },
      { $set: { claimedAt: new Date(), claimToken: randomUUID() }, $inc: { generationAttempts: 1 } },
      { returnDocument: "after" },
    )
    .lean();
  return (doc as LessonDoc | null) ?? null;
}

export async function generate(doc: LessonDoc): Promise<void> {
  const lessons = await lessonsCollection();
  try {
    const located = await locateLesson(doc.userId, doc.lessonRef);
    if (!located) throw new LessonGoneError("Lesson no longer exists in any curriculum");
    const { curriculum, lesson } = located;

    const learner = await loadLearnerContext(curriculum, lesson);

    console.log("[lessons] generating:", lesson.title);
    const content = await runLessonAgent({
      lessonTitle: lesson.title,
      objectives: lesson.objectives,
      topics: lesson.topics,
      difficultyLevel: lesson.difficultyLevel,
      ...learner,
    });

    const blocks = assignBlockIds(content.blocks.map(stripNullFields));
    const hasArtifacts = blocks.some((b) => b.kind === "interactive");

    const saved = await lessons.updateOne(
      { _id: doc._id, claimToken: doc.claimToken, genStatus: "generating" },
      {
        $set: {
          blocks,
          genStatus: "ready",
          genError: null,
          model: modelName(),
          generatedAt: new Date(),
          claimedAt: null,
          claimToken: null,
          failedAt: null,
          // Hand interactive blocks to the artifact job; the lesson is
          // readable now and the demos fill in when they're written.
          ...(hasArtifacts
            ? { artifactsStatus: "pending", artifactClaimedAt: null, artifactClaimToken: null, artifactAttempts: 0 }
            : {}),
        },
      },
    );
    if (!saved.matchedCount) return; // another run took over the stale claim

    // Side effects (same as the old synchronous route): mark generated, flip
    // available -> in_progress, log the start event.
    await mutateCurriculum(doc.userId, curriculum._id, (current) => {
      const target = current.modules.flatMap((m) => m.lessons).find((l) => l.id === doc.lessonRef);
      if (!target) throw new LessonGoneError("Lesson no longer exists in curriculum");
      target.contentGenerated = true;
      if (target.status === "available") target.status = "in_progress";
      return { changed: true, value: undefined };
    });

    const events = await progressEventsCollection();
    await events.create({
      _id: new ObjectId(),
      userId: doc.userId,
      curriculumId: curriculum._id,
      lessonRef: doc.lessonRef,
      type: "lesson_started",
      topics: lesson.topics,
      at: new Date(),
    });

    console.log("[lessons] ready:", lesson.title);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!isLessonGone(err)) console.error("[lessons] generation failed:", doc.lessonRef, message);
    await lessons.updateOne(
      { _id: doc._id, claimToken: doc.claimToken, genStatus: "generating" },
      { $set: { genStatus: "failed", genError: message, failedAt: new Date(), claimedAt: null, claimToken: null } },
    );
  }
}
