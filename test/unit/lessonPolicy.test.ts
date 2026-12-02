import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import type { LessonDoc } from "@/lib/db/models";
import { CLAIM_STALE_MS, dueJob, isClaimable } from "@/lib/jobs/lessonPolicy";

const now = Date.now();
const lesson = (fields: Partial<LessonDoc>): LessonDoc => ({
  _id: new ObjectId(), userId: new ObjectId(), curriculumId: new ObjectId(), lessonRef: "l1",
  title: "Lesson", blocks: [], generatedAt: new Date(), model: "", genStatus: "generating", ...fields,
});

describe("isClaimable", () => {
  it("treats a claim as abandoned only after one full invocation could have ended", () => {
    expect(CLAIM_STALE_MS).toBeGreaterThan(300_000);
    expect(isClaimable(null, now)).toBe(true);
    expect(isClaimable(new Date(now - 299_000), now)).toBe(false);
    expect(isClaimable(new Date(now - CLAIM_STALE_MS - 1), now)).toBe(true);
  });
});

describe("dueJob", () => {
  it("names the lesson job for an unclaimed generating lesson", () => {
    const doc = lesson({ claimedAt: null });
    expect(dueJob(doc, now)).toEqual({ kind: "lesson", lessonId: doc._id });
  });

  it("names the artifact job for a ready lesson with pending demos", () => {
    const doc = lesson({ genStatus: "ready", artifactsStatus: "pending", artifactClaimedAt: null });
    expect(dueJob(doc, now)).toEqual({ kind: "artifacts", lessonId: doc._id });
  });

  it("is empty while a run holds a live claim, or when nothing is pending", () => {
    expect(dueJob(lesson({ claimedAt: new Date(now) }), now)).toBeNull();
    expect(dueJob(lesson({ genStatus: "ready", artifactsStatus: "pending", artifactClaimedAt: new Date(now) }), now)).toBeNull();
    expect(dueJob(lesson({ genStatus: "ready", artifactsStatus: "done" }), now)).toBeNull();
    expect(dueJob(lesson({ genStatus: "failed" }), now)).toBeNull();
    expect(dueJob(null, now)).toBeNull();
  });
});
