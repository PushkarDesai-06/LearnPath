/**
 * Artifact job, the second generation pass for `interactive` lesson blocks.
 *
 * The lesson job saves a lesson with `artifactsStatus: "pending"` when it
 * contains an interactive block (a `spec`, no HTML yet). The lesson is already
 * readable; the next poll of `GET /api/lesson/[id]` schedules `runArtifactJob`
 * with `after()`, in its own invocation so it gets its own 300 s budget. The job
 * has the artifact agent write each pending block's HTML and marks the block
 * `ready` or `failed`. An artifact is optional, so a failure only affects its
 * own block, never the lesson.
 *
 * Same properties as the lesson job: atomic per-lesson claims guarded by a
 * token, stale-claim takeover, and an attempt cap. There are no automatic
 * retries of a block that failed; the page simply hides it.
 */
import { randomUUID } from "node:crypto";
import type { ObjectId } from "mongodb";
import { lessonsCollection } from "@/lib/db/collections";
import type { LessonBlock, LessonDoc } from "@/lib/db/models";
import { runArtifactAgent } from "@/lib/ai/agents/artifact";
import { locateLesson } from "@/lib/server/curriculumLocate";
import {
  CLAIM_STALE_MS,
  MAX_LESSON_ATTEMPTS,
  LessonGoneError,
  isLessonGone,
} from "@/lib/jobs/lessonPolicy";
import { loadLearnerContext } from "@/lib/jobs/learnerContext";

/** Claim, build, and never throw: this runs after the response, with nobody to report to. */
export async function runArtifactJob(lessonId: ObjectId): Promise<void> {
  try {
    const doc = await claimArtifacts(lessonId);
    if (doc) await generateArtifacts(doc);
  } catch (error) {
    console.error("[artifacts] job error:", lessonId.toHexString(), error);
  }
}

/** The markdown of the nearest text-like block before `index`, for context. */
export function precedingText(blocks: LessonBlock[], index: number): string | undefined {
  for (let i = index - 1; i >= 0; i--) {
    if (blocks[i].markdown) return blocks[i].markdown;
  }
  return undefined;
}

/**
 * Atomically claim one lesson's pending artifacts if nobody holds a live claim.
 * Out of attempts (runs kept dying mid flight): give up on its blocks instead.
 */
export async function claimArtifacts(lessonId: ObjectId): Promise<LessonDoc | null> {
  const lessons = await lessonsCollection();
  const staleBefore = new Date(Date.now() - CLAIM_STALE_MS);
  const unclaimed = { $or: [{ artifactClaimedAt: null }, { artifactClaimedAt: { $lt: staleBefore } }] };

  await lessons.updateOne(
    { _id: lessonId, artifactsStatus: "pending", artifactAttempts: { $gte: MAX_LESSON_ATTEMPTS }, ...unclaimed },
    {
      $set: {
        "blocks.$[b].artifactStatus": "failed",
        "blocks.$[b].artifactError": "Generation timed out",
        artifactsStatus: "done",
        artifactClaimedAt: null,
        artifactClaimToken: null,
      },
    },
    { arrayFilters: [{ "b.artifactStatus": "pending" }] },
  );

  const doc = await lessons
    .findOneAndUpdate(
      {
        _id: lessonId,
        artifactsStatus: "pending",
        $and: [
          unclaimed,
          { $or: [{ artifactAttempts: { $lt: MAX_LESSON_ATTEMPTS } }, { artifactAttempts: { $exists: false } }] },
        ],
      },
      { $set: { artifactClaimedAt: new Date(), artifactClaimToken: randomUUID() }, $inc: { artifactAttempts: 1 } },
      { returnDocument: "after" },
    )
    .lean();
  return (doc as LessonDoc | null) ?? null;
}

export async function generateArtifacts(doc: LessonDoc): Promise<void> {
  const lessons = await lessonsCollection();
  const owned = { _id: doc._id, artifactClaimToken: doc.artifactClaimToken };

  const setBlock = async (blockId: string, fields: Partial<LessonBlock>) => {
    const $set = Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [`blocks.$[b].${k}`, v]),
    );
    const res = await lessons.updateOne(owned, { $set }, { arrayFilters: [{ "b.blockId": blockId }] });
    return res.matchedCount > 0;
  };

  const pending = doc.blocks
    .map((block, index) => ({ block, index }))
    .filter(({ block }) => block.kind === "interactive" && block.artifactStatus === "pending" && block.blockId);

  const located = await locateLesson(doc.userId, doc.lessonRef);
  for (const { block, index } of pending) {
    const blockId = block.blockId!;
    try {
      if (!located) throw new LessonGoneError("Lesson no longer exists in any curriculum");
      if (!block.spec?.trim()) throw new Error("Interactive block has no spec");
      const learner = await loadLearnerContext(located.curriculum, located.lesson);

      console.log("[artifacts] building:", block.caption ?? blockId);
      const html = await runArtifactAgent({
        lessonTitle: located.lesson.title,
        objectives: located.lesson.objectives,
        ...learner,
        title: block.caption ?? located.lesson.title,
        spec: block.spec,
        context: precedingText(doc.blocks, index),
      });
      if (!(await setBlock(blockId, { artifactStatus: "ready", artifactHtml: html }))) return; // claim lost
      console.log("[artifacts] ready:", block.caption ?? blockId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!isLessonGone(err)) console.error("[artifacts] failed:", doc.lessonRef, blockId, message);
      if (!(await setBlock(blockId, { artifactStatus: "failed", artifactError: message }))) return;
    }
  }

  await lessons.updateOne(owned, {
    $set: { artifactsStatus: "done", artifactClaimedAt: null, artifactClaimToken: null },
  });
}
