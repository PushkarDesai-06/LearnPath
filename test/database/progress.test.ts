import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { assessmentsCollection, curriculaCollection, lessonsCollection, progressEventsCollection } from "@/lib/db/collections";
import { recordPractice } from "@/lib/server/practiceProgress";
import { completeLesson } from "@/lib/server/completeLesson";
import { curriculumFixture, lessonFixture } from "../helpers/curriculum";
import { ensureLessonQueued, readLessonView } from "@/lib/data/lesson";
import { claimLesson, generate } from "@/lib/jobs/lessonWorker";
import type { LessonJob } from "@/lib/jobs/lessonPolicy";
import { generateCurriculum } from "@/lib/server/curriculumGeneration";
import { getDashboard } from "@/lib/data/progress";
import type { AssessmentDoc } from "@/lib/db/models";
import type { CurriculumOutput } from "@/lib/ai/schemas";

const ai = vi.hoisted(() => ({ lesson: vi.fn(), curriculum: vi.fn() }));
vi.mock("@/lib/ai/agents/lesson", () => ({ runLessonAgent: ai.lesson }));
vi.mock("@/lib/ai/agents/curriculum", () => ({ runCurriculumAgent: ai.curriculum }));
vi.mock("@/lib/ai/provider", () => ({ modelName: () => "test" }));

// Explicit opt-in; never load .env.local or connect to the application's DB.
const uri = process.env.RELIABILITY_TEST_DB_URI;
const authored: CurriculumOutput = { title: "Selected topic", modules: [{
  title: "Basics", summary: "Foundations", prerequisites: [], lessons: [{
    title: "Start here", objectives: ["Understand basics"], estMinutes: 10,
    difficultyLevel: "beginner", topics: ["basics"],
  }],
}] };
function assessmentFixture(): AssessmentDoc {
  return { _id: new ObjectId(), userId: new ObjectId(), onboardingId: new ObjectId(),
    domain: "Programming", refinedTopic: "Selected topic", state: "complete", levels: [],
    rounds: 1, questions: [], result: { estimatedLevel: "beginner", score: 0.5,
      perTopicMastery: [], strengths: [], gaps: [] }, createdAt: new Date(), updatedAt: new Date() };
}
describe.skipIf(!uri)("progress writes against MongoDB", () => {
  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", `learnpath_test_${randomUUID().replaceAll("-", "")}`);
    const curricula = await curriculaCollection();
    await curricula.init();
    const events = await progressEventsCollection();
    await events.init();
    const lessons = await lessonsCollection();
    await lessons.init();
  }, 15000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });

  it("atomically deduplicates simultaneous first attempts and event writes", async () => {
    const curricula = await curriculaCollection();
    const doc = curriculumFixture();
    await curricula.create(doc);
    const request = { userId: doc.userId, curriculumId: doc._id, lessonId: "lesson-1",
      questionId: "q1", correct: true, outcome: 1, countsTowardMastery: true };
    const results = await Promise.all(Array.from({ length: 5 }, () => recordPractice(request)));
    expect(results.filter((r) => r.counted)).toHaveLength(1);
    const saved = await curricula.findById(doc._id).lean();
    expect(saved!.modules[0].lessons[0].masteryScore).toBe(0.5);
    expect(saved!.modules[0].lessons[0].practiceAttempts).toHaveLength(1);
    const events = await progressEventsCollection();
    expect(await events.countDocuments({ curriculumId: doc._id, type: "practice_answered" })).toBe(1);
  });

  it("keeps distinct concurrent attempts and one completion receipt on a legacy document", async () => {
    const curricula = await curriculaCollection();
    const doc = curriculumFixture();
    delete doc.revision;
    await curricula.collection.insertOne(doc);
    await Promise.all(["q1", "q2", "q3"].map((questionId) => recordPractice({
      userId: doc.userId, curriculumId: doc._id, lessonId: "lesson-1", questionId,
      correct: true, outcome: 1, countsTowardMastery: true,
    })));
    await Promise.all([1, 2].map(() => completeLesson({
      userId: doc.userId, curriculumId: doc._id, lessonRef: "lesson-1", timeSpentMs: 1000,
    })));
    const saved = await curricula.findById(doc._id).lean();
    expect(saved!.modules[0].lessons[0].masteryScore).toBe(0.875);
    expect(saved!.modules[0].lessons[0].practiceAttempts).toHaveLength(3);
    const events = await progressEventsCollection();
    expect(await events.countDocuments({ curriculumId: doc._id, type: "lesson_completed" })).toBe(1);
  });

  it("leaves failed generation stopped until an explicit, bounded retry", async () => {
    const curricula = await curriculaCollection();
    const doc = curriculumFixture();
    // Lesson references are globally unique in real generated curricula.
    doc.modules[0].lessons[0].id = randomUUID();
    const ref = doc.modules[0].lessons[0].id;
    await curricula.create(doc);
    const jobs: LessonJob[] = [];
    const onJobDue = (job: LessonJob) => jobs.push(job);
    await ensureLessonQueued(doc.userId, ref, { onJobDue });
    expect(jobs).toHaveLength(1);
    const lessonId = jobs[0].lessonId;
    const claim = await claimLesson(lessonId);
    expect(claim!.generationAttempts).toBe(1);
    ai.lesson.mockRejectedValueOnce(new Error("provider unavailable"));
    await generate(claim!);
    expect(await ensureLessonQueued(doc.userId, ref, { onJobDue })).toMatchObject({ status: "failed", canRetry: true });
    expect(jobs).toHaveLength(1);
    expect(await claimLesson(lessonId)).toBeNull();
    await expect(ensureLessonQueued(doc.userId, ref, { retry: true, onJobDue })).rejects.toMatchObject({ status: 409 });
    const lessons = await lessonsCollection();
    await lessons.updateOne({ _id: lessonId }, { $set: { failedAt: new Date(Date.now() - 60_000) } });
    await Promise.all([
      ensureLessonQueued(doc.userId, ref, { retry: true, onJobDue }),
      ensureLessonQueued(doc.userId, ref, { retry: true, onJobDue }),
    ]);
    const retry = await claimLesson(lessonId);
    expect(retry!.generationAttempts).toBe(2);
    expect(await claimLesson(lessonId)).toBeNull();
    await lessons.updateOne({ _id: lessonId }, { $set: { genStatus: "failed", generationAttempts: 3 } });
    await expect(ensureLessonQueued(doc.userId, ref, { retry: true, onJobDue })).rejects.toMatchObject({ status: 409 });
  });

  it("rejects results from an expired claim", async () => {
    const curricula = await curriculaCollection();
    const doc = curriculumFixture();
    doc.modules[0].lessons[0].id = randomUUID();
    await curricula.create(doc);
    const jobs: LessonJob[] = [];
    await ensureLessonQueued(doc.userId, doc.modules[0].lessons[0].id, { onJobDue: (job) => jobs.push(job) });
    const old = await claimLesson(jobs[0].lessonId);
    const lessons = await lessonsCollection();
    await lessons.updateOne({ _id: old!._id }, { $set: { claimedAt: new Date(Date.now() - 360_000) } });
    const current = await claimLesson(old!._id);
    expect(current!.claimToken).not.toBe(old!.claimToken);
    ai.lesson.mockResolvedValueOnce({ blocks: [{ kind: "text", markdown: "Stale output" }] });
    await generate(old!);
    const saved = await lessons.findById(old!._id).lean();
    expect(saved!.blocks).toEqual([]);
    expect(saved!.claimToken).toBe(current!.claimToken);
    await lessons.updateOne({ _id: old!._id }, { $set: { genStatus: "failed" } });
  });

  it("marks a lesson failed when its last allowed run died", async () => {
    const curricula = await curriculaCollection();
    const doc = curriculumFixture();
    doc.modules[0].lessons[0].id = randomUUID();
    await curricula.create(doc);
    const jobs: LessonJob[] = [];
    await ensureLessonQueued(doc.userId, doc.modules[0].lessons[0].id, { onJobDue: (job) => jobs.push(job) });
    const lessons = await lessonsCollection();
    await lessons.updateOne(
      { _id: jobs[0].lessonId },
      { $set: { generationAttempts: 3, claimedAt: new Date(Date.now() - 360_000), claimToken: "dead" } },
    );
    expect(await claimLesson(jobs[0].lessonId)).toBeNull();
    const saved = await lessons.findById(jobs[0].lessonId).lean();
    expect(saved).toMatchObject({ genStatus: "failed", genError: "Generation timed out", claimToken: null });
  });

  it("generates the selected assessment once even when another tab requests it", async () => {
    ai.curriculum.mockReset();
    const assessments = await assessmentsCollection();
    const selected = assessmentFixture();
    const newer = { ...assessmentFixture(), userId: selected.userId, refinedTopic: "Wrong topic", updatedAt: new Date(Date.now() + 1000) };
    await assessments.create([selected, newer]);
    let resolve!: (output: CurriculumOutput) => void;
    ai.curriculum.mockReturnValueOnce(new Promise<CurriculumOutput>((done) => { resolve = done; }));
    const first = generateCurriculum(selected.userId, selected._id);
    await vi.waitFor(() => expect(ai.curriculum).toHaveBeenCalledTimes(1));
    await expect(generateCurriculum(selected.userId, selected._id)).rejects.toMatchObject({ status: 409 });
    resolve(authored);
    const result = await first;
    expect(result.curriculum.assessmentId).toEqual(selected._id);
    expect(result.curriculum._id).toEqual(selected._id);
    expect(ai.curriculum.mock.calls[0][0].refinedTopic).toBe("Selected topic");
    expect((await generateCurriculum(selected.userId, selected._id)).existed).toBe(true);
    expect(ai.curriculum).toHaveBeenCalledTimes(1);
    const curricula = await curriculaCollection();
    expect(await curricula.countDocuments({ assessmentId: selected._id })).toBe(1);
  });

  it("releases failed generation claims and rejects foreign or unfinished assessments", async () => {
    ai.curriculum.mockReset();
    const assessments = await assessmentsCollection();
    const selected = assessmentFixture();
    await assessments.create(selected);
    await expect(generateCurriculum(new ObjectId(), selected._id)).rejects.toMatchObject({ status: 404 });
    ai.curriculum.mockRejectedValueOnce(new Error("provider down"));
    await expect(generateCurriculum(selected.userId, selected._id)).rejects.toThrow("provider down");
    expect((await assessments.findById(selected._id).lean())!.curriculumClaimToken).toBeNull();
    ai.curriculum.mockResolvedValueOnce(authored);
    expect((await generateCurriculum(selected.userId, selected._id)).existed).toBe(false);
    const unfinished: AssessmentDoc = { ...assessmentFixture(), state: "in_progress" };
    await assessments.create(unfinished);
    await expect(generateCurriculum(unfinished.userId, unfinished._id)).rejects.toMatchObject({ status: 400 });
  });

  it("returns a legacy curriculum with a random ID without generating another", async () => {
    ai.curriculum.mockReset();
    const selected = assessmentFixture();
    const assessments = await assessmentsCollection();
    await assessments.create(selected);
    const legacy = { ...curriculumFixture(), userId: selected.userId, assessmentId: selected._id };
    const curricula = await curriculaCollection();
    await curricula.create(legacy);
    expect((await generateCurriculum(selected.userId, selected._id)).curriculum._id).toEqual(legacy._id);
    expect(ai.curriculum).not.toHaveBeenCalled();
  });

  it("does not publish output or release another request's replacement claim", async () => {
    ai.curriculum.mockReset();
    const selected = assessmentFixture();
    const assessments = await assessmentsCollection();
    await assessments.create(selected);
    let resolve!: (output: CurriculumOutput) => void;
    ai.curriculum.mockReturnValueOnce(new Promise<CurriculumOutput>((done) => { resolve = done; }));
    const original = generateCurriculum(selected.userId, selected._id);
    const rejected = expect(original).rejects.toMatchObject({ status: 409 });
    await vi.waitFor(() => expect(ai.curriculum).toHaveBeenCalledTimes(1));
    await assessments.updateOne({ _id: selected._id }, { $set: { curriculumClaimToken: "replacement" } });
    resolve(authored);
    await rejected;
    expect((await assessments.findById(selected._id).lean())!.curriculumClaimToken).toBe("replacement");
    const curricula = await curriculaCollection();
    expect(await curricula.countDocuments({ assessmentId: selected._id })).toBe(0);
  });

  it("blocks direct lesson reads, generation, grading, and completion outside the access window", async () => {
    const curricula = await curriculaCollection();
    const doc = curriculumFixture();
    doc.modules = Array.from({ length: 3 }, (_, i) => ({
      ...doc.modules[0], id: `m${i}`, order: i, lessons: [lessonFixture(randomUUID())],
    }));
    doc.modules[2].lessons[0].status = "needs_review";
    await curricula.create(doc);
    const ref = doc.modules[2].lessons[0].id;
    const lessons = await lessonsCollection();
    await lessons.create({ userId: doc.userId, curriculumId: doc._id, lessonRef: ref,
      title: "Locked lesson", blocks: [{ kind: "text", markdown: "Secret until unlocked" }],
      generatedAt: new Date(), model: "test", genStatus: "ready" });
    expect(await readLessonView(doc.userId.toHexString(), ref)).toEqual({ status: "locked", curriculumId: doc._id.toHexString() });
    await expect(ensureLessonQueued(doc.userId, ref, { onJobDue: () => undefined })).rejects.toMatchObject({ status: 403 });
    await expect(ensureLessonQueued(doc.userId, ref, { retry: true, onJobDue: () => undefined })).rejects.toMatchObject({ status: 403 });
    await expect(recordPractice({ userId: doc.userId, curriculumId: doc._id, lessonId: ref,
      questionId: "q1", correct: true, outcome: 1, countsTowardMastery: true })).rejects.toMatchObject({ status: 403 });
    await expect(completeLesson({ userId: doc.userId, curriculumId: doc._id, lessonRef: ref })).rejects.toMatchObject({ status: 403 });
    const events = await progressEventsCollection();
    expect(await events.countDocuments({ curriculumId: doc._id })).toBe(0);
    expect(await readLessonView(new ObjectId().toHexString(), ref)).toBeNull();
    const dashboard = await getDashboard(doc.userId.toHexString(), doc._id.toHexString());
    expect(dashboard.hasCurriculum && dashboard.recommendedNext?.lessonId).toBe(doc.modules[0].lessons[0].id);

    await curricula.collection.updateOne({ _id: doc._id }, { $set: {
      "modules.0.lessons.0.status": "mastered", "modules.0.lessons.0.masteryScore": 1,
    }, $inc: { revision: 1 } });
    expect((await readLessonView(doc.userId.toHexString(), ref))?.status).toBe("ready");
    await expect(completeLesson({ userId: doc.userId, curriculumId: doc._id, lessonRef: ref })).resolves.toMatchObject({ lessonRef: ref });
  });
});
