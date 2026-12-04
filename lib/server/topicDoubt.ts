/**
 * A topic's General doubt thread on /doubt, for questions that aren't about one
 * lesson (a lesson's own doubts go through lessonTutor.ts). The tutor answers
 * from what the learner has covered (lessons they've opened, plus the recaps
 * finished walkthroughs leave behind), not from the rest of the path.
 */
import type { ObjectId } from "mongodb";
import { topicDoubtPrompt, tutorAgent } from "@/lib/ai/agents/tutor";
import { streamAgentText, streamTextResponse } from "@/lib/ai/streamAgent";
import { lookupTopicMaterial } from "@/lib/ai/tools/topicLookup";
import { TUTOR_HISTORY_WINDOW } from "@/lib/domain/tutor";
import { loadTopicLearnerContext } from "@/lib/jobs/learnerContext";
import { resolveCurriculum } from "@/lib/server/curriculumLocate";
import {
  appendTutorTurns,
  clearDoubts,
  earlierRecaps,
  openTutorSession,
  threadTurns,
  tutorTurn,
} from "@/lib/server/tutorSession";
import { badRequest, notFound } from "@/lib/http";

async function requireTopic(userId: ObjectId, curriculumId?: string) {
  const curriculum = await resolveCurriculum(userId, curriculumId);
  if (!curriculum) {
    if (curriculumId) throw notFound("Topic not found");
    throw badRequest("Start a topic before asking doubts");
  }
  return curriculum;
}

export async function askTopicDoubt(
  userId: ObjectId,
  curriculumId: string | undefined,
  message: string,
): Promise<Response> {
  const curriculum = await requireTopic(userId, curriculumId);
  const [session, learner, recaps, material] = await Promise.all([
    openTutorSession(userId, curriculum._id, null),
    loadTopicLearnerContext(curriculum),
    earlierRecaps(userId, curriculum._id, null),
    lookupTopicMaterial({ userId, curriculumId: curriculum._id, query: message, coveredOnly: true }),
  ]);
  const prompt = topicDoubtPrompt({
    topicTitle: curriculum.title,
    learner,
    recaps,
    material,
    history: threadTurns(session, "doubt").slice(-TUTOR_HISTORY_WINDOW),
    doubt: message,
  });
  return streamTextResponse((stop) => streamAgentText(tutorAgent, prompt, stop), (text) =>
    appendTutorTurns(session, "doubt", [
      tutorTurn("learner", "doubt", message, null, "doubt"),
      tutorTurn("tutor", "reply", text, null, "doubt"),
    ]),
  );
}

export async function clearTopicDoubts(userId: ObjectId, curriculumId?: string): Promise<void> {
  const curriculum = await requireTopic(userId, curriculumId);
  await clearDoubts(userId, curriculum._id, null);
}
