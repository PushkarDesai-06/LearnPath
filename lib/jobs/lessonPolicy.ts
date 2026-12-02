import type { ObjectId } from "mongodb";
import type { LessonDoc } from "@/lib/db/models";
import { ApiError } from "@/lib/http";

export const MAX_LESSON_ATTEMPTS = 3;

/**
 * A job runs inside one Vercel invocation, which is killed at 300 s, so a claim
 * older than this belongs to a run that is gone and may be taken over.
 */
export const CLAIM_STALE_MS = 320_000;

export function isClaimable(claimedAt: Date | null | undefined, now = Date.now()): boolean {
  return !claimedAt || claimedAt.getTime() < now - CLAIM_STALE_MS;
}

export interface LessonJob {
  kind: "lesson" | "artifacts";
  lessonId: ObjectId;
}

/** The job a lesson is waiting on that nobody is running, if any. */
export function dueJob(doc: LessonDoc | null, now = Date.now()): LessonJob | null {
  if (!doc) return null;
  if (doc.genStatus === "generating" && isClaimable(doc.claimedAt, now)) {
    return { kind: "lesson", lessonId: doc._id };
  }
  if (doc.artifactsStatus === "pending" && isClaimable(doc.artifactClaimedAt, now)) {
    return { kind: "artifacts", lessonId: doc._id };
  }
  return null;
}

export function lessonRetryState(doc: LessonDoc, now = Date.now()) {
  const attempts = doc.generationAttempts ?? 1;
  const retryAt = doc.failedAt
    ? doc.failedAt.getTime() + 10_000 * 2 ** Math.max(0, attempts - 1)
    : now;
  return {
    canRetry: attempts < MAX_LESSON_ATTEMPTS,
    retryAfterMs: Math.max(0, retryAt - now),
  };
}

/** The lesson or its topic was deleted while a job was running. */
export class LessonGoneError extends Error {}

/** Expected when a topic is deleted mid flight: not worth an error log. */
export function isLessonGone(error: unknown): boolean {
  return error instanceof LessonGoneError || (error instanceof ApiError && error.status === 404);
}
