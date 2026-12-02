/**
 * GET a lesson's content — non-blocking, and the ONLY place a lesson gets
 * enqueued for generation. The learn page renders server-side with a pure read;
 * when the lesson isn't written yet its client poller hits this route, whose
 * first call enqueues (see `ensureLessonQueued`).
 *
 * Generation itself runs in `after()`: the response goes out at once and the
 * job keeps this invocation alive until it finishes, within `maxDuration`.
 * Polls that find a job already running just read.
 *
 * Response is one of:
 *   { status: "ready", lesson: {...blocks} }
 *   { status: "generating", curriculumId }
 */
import { after } from "next/server";
import { requireUser } from "@/lib/auth/guards";
import { ensureLessonQueued } from "@/lib/data/lesson";
import { handler, json, notFound } from "@/lib/http";
import type { LessonJob } from "@/lib/jobs/lessonPolicy";
import { runLessonJob } from "@/lib/jobs/lessonWorker";
import { runArtifactJob } from "@/lib/jobs/artifactWorker";

/** The Vercel Hobby ceiling. Agent calls stop at 240 s so a run can record its failure in time. */
export const maxDuration = 300;

function startJob(job: LessonJob) {
  after(() => (job.kind === "lesson" ? runLessonJob(job.lessonId) : runArtifactJob(job.lessonId)));
}

export const GET = handler(
  async (_request, ctx: { params: Promise<{ lessonId: string }> }) => {
    const { lessonId } = await ctx.params;
    const user = await requireUser();
    const view = await ensureLessonQueued(user._id, lessonId, { onJobDue: startJob });
    if (!view) throw notFound("Lesson not found");
    return json(view);
  },
);

/** Explicit retry; GET polling must never restart a failed generation. */
export const POST = handler(
  async (_request, ctx: { params: Promise<{ lessonId: string }> }) => {
    const { lessonId } = await ctx.params;
    const user = await requireUser();
    const view = await ensureLessonQueued(user._id, lessonId, { retry: true, onJobDue: startJob });
    if (!view) throw notFound("Lesson not found");
    return json(view);
  },
);
