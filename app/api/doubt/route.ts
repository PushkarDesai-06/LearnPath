/**
 * Doubt threads on /doubt. POST asks in the topic's General thread and streams
 * the tutor's answer as plain text (a lesson's thread is asked through
 * /api/lesson/[id]/tutor). DELETE clears one thread: the lesson's when
 * `lessonRef` is given, otherwise General. See lib/server/topicDoubt.ts.
 */
import { z } from "zod";
import { requireUser } from "@/lib/auth/guards";
import { handler, json, readJson } from "@/lib/http";
import { TUTOR_MESSAGE_MAX_CHARS } from "@/lib/domain/tutor";
import { clearLessonDoubts } from "@/lib/server/lessonTutor";
import { askTopicDoubt, clearTopicDoubts } from "@/lib/server/topicDoubt";

const Ask = z.object({
  message: z.string().trim().min(1).max(TUTOR_MESSAGE_MAX_CHARS),
  curriculumId: z.string().optional(),
});

const Clear = z.object({
  curriculumId: z.string().optional(),
  lessonRef: z.string().min(1).max(200).nullish(),
});

export const POST = handler(async (request) => {
  const user = await requireUser();
  const { message, curriculumId } = await readJson(request, Ask);
  return askTopicDoubt(user._id, curriculumId, message);
});

export const DELETE = handler(async (request) => {
  const user = await requireUser();
  const { curriculumId, lessonRef } = await readJson(request, Clear);
  if (lessonRef) await clearLessonDoubts(user._id, lessonRef);
  else await clearTopicDoubts(user._id, curriculumId);
  return json({ ok: true });
});
