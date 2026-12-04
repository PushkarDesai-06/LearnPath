/**
 * Storage for tutor sessions: one per lesson, one per topic (`lessonRef: null`)
 * for General doubts. The unique (userId, curriculumId, lessonRef) index is the
 * dedup point, so two tabs opening the same lesson share one session.
 *
 * Each session holds two threads that never mix: the walkthrough (`messages`)
 * and the doubts (`doubts`).
 */
import { ObjectId } from "mongodb";
import { tutorSessionsCollection } from "@/lib/db/collections";
import type { TutorMessage, TutorSessionDoc, TutorThread } from "@/lib/db/models";
import { TUTOR_RECAP_LIMIT, TUTOR_STORED_MESSAGES } from "@/lib/domain/tutor";

const THREAD_FIELD = { walkthrough: "messages", doubt: "doubts" } as const;

export function threadTurns(session: TutorSessionDoc, thread: TutorThread): TutorMessage[] {
  return (thread === "walkthrough" ? session.messages : session.doubts) ?? [];
}

const isDuplicateKey = (error: unknown) =>
  (error as { code?: number } | null)?.code === 11000;

export async function openTutorSession(
  userId: ObjectId,
  curriculumId: ObjectId,
  lessonRef: string | null,
): Promise<TutorSessionDoc> {
  const sessions = await tutorSessionsCollection();
  const filter = { userId, curriculumId, lessonRef };
  const now = new Date();
  // Two first requests can both miss and both upsert; the loser reads the winner's.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const doc = await sessions
        .findOneAndUpdate(
          filter,
          {
            $setOnInsert: {
              ...filter,
              cursor: 0,
              status: "active",
              messages: [],
              doubts: [],
              doubtsAt: null,
              doubtsGeneration: 0,
              recap: null,
              completedAt: null,
              createdAt: now,
              updatedAt: now,
            },
          },
          { upsert: true, new: true },
        )
        .lean();
      if (doc) return doc;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
  }
  const doc = await sessions.findOne(filter).lean();
  if (!doc) throw new Error("Tutor session could not be opened");
  return doc;
}

/** Older sessions have no generation yet, which counts as 0. */
function atGeneration(generation: number) {
  return generation === 0
    ? { doubtsGeneration: { $in: [0, null] } }
    : { doubtsGeneration: generation };
}

/**
 * Save turns to one thread of the session as it was read. Doubt turns are
 * dropped if the thread was cleared since then.
 */
export async function appendTutorTurns(
  session: Pick<TutorSessionDoc, "_id" | "doubtsGeneration">,
  thread: TutorThread,
  turns: TutorMessage[],
): Promise<void> {
  const sessions = await tutorSessionsCollection();
  const now = new Date();
  const notClearedSince = thread === "doubt" ? atGeneration(session.doubtsGeneration ?? 0) : {};
  await sessions.updateOne(
    { _id: session._id, ...notClearedSince },
    {
      $push: { [THREAD_FIELD[thread]]: { $each: turns, $slice: -TUTOR_STORED_MESSAGES } },
      $set: thread === "doubt" ? { doubtsAt: now, updatedAt: now } : { updatedAt: now },
    },
  );
}

export async function updateTutorSession(
  sessionId: ObjectId,
  set: Partial<Pick<TutorSessionDoc, "cursor" | "status" | "recap" | "completedAt">>,
): Promise<void> {
  const sessions = await tutorSessionsCollection();
  await sessions.updateOne({ _id: sessionId }, { $set: { ...set, updatedAt: new Date() } });
}

/** Empties one doubt thread. Never creates a session. */
export async function clearDoubts(
  userId: ObjectId,
  curriculumId: ObjectId,
  lessonRef: string | null,
): Promise<void> {
  const sessions = await tutorSessionsCollection();
  await sessions.updateOne(
    { userId, curriculumId, lessonRef },
    {
      $set: { doubts: [], doubtsAt: null, updatedAt: new Date() },
      $inc: { doubtsGeneration: 1 },
    },
  );
}

/** Recaps of finished walkthroughs in this topic, newest first, excluding one lesson. */
export async function earlierRecaps(
  userId: ObjectId,
  curriculumId: ObjectId,
  excludeLessonRef: string | null,
): Promise<string[]> {
  const sessions = await tutorSessionsCollection();
  const rows = await sessions
    .find(
      {
        userId,
        curriculumId,
        lessonRef: { $nin: [null, excludeLessonRef] },
        recap: { $nin: [null, ""] },
      },
      { recap: 1 },
    )
    .sort({ completedAt: -1 })
    .limit(TUTOR_RECAP_LIMIT)
    .lean();
  return rows.map((row) => row.recap).filter((r): r is string => !!r);
}

export function tutorTurn(
  role: TutorMessage["role"],
  kind: TutorMessage["kind"],
  text: string,
  blockIndex: number | null,
  mode: TutorMessage["mode"] = "walkthrough",
): TutorMessage {
  return { role, kind, text, blockIndex, mode, at: new Date() };
}
