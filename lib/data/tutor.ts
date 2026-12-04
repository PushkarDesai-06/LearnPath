/**
 * Tutor reads for server rendering: a lesson's session (so the panel can offer
 * to resume, and show the lesson's doubts) and the doubt threads on /doubt.
 * Reads never create a session; the first tutor turn does.
 */
import "server-only";
import { ObjectId } from "mongodb";
import { tutorSessionsCollection } from "@/lib/db/collections";
import type { CurriculumDoc, TutorMessage } from "@/lib/db/models";
import { resolveCurriculum } from "@/lib/server/curriculumLocate";
import type {
  DoubtsPageDTO,
  DoubtThreadDTO,
  LessonTutorDTO,
  TutorMessageDTO,
} from "@/lib/data/types";

/** Transcript turns sent to the page; older ones stay stored but aren't rendered. */
const RENDERED_MESSAGES = 120;

const GENERAL_THREAD_TITLE = "General";

function toMessageDTO(message: TutorMessage): TutorMessageDTO {
  return {
    role: message.role,
    kind: message.kind,
    text: message.text,
    blockIndex: message.blockIndex ?? null,
    mode: message.mode,
  };
}

const rendered = (messages: TutorMessage[] | undefined) =>
  (messages ?? []).slice(-RENDERED_MESSAGES).map(toMessageDTO);

export async function readLessonTutor(
  userId: string,
  curriculumId: string,
  lessonRef: string,
): Promise<LessonTutorDTO | null> {
  const sessions = await tutorSessionsCollection();
  const doc = await sessions
    .findOne({
      userId: new ObjectId(userId),
      curriculumId: new ObjectId(curriculumId),
      lessonRef,
    })
    .lean();
  if (!doc) return null;
  return {
    cursor: doc.cursor,
    status: doc.status,
    messages: rendered(doc.messages),
    doubts: rendered(doc.doubts),
  };
}

function lessonTitles(curriculum: CurriculumDoc) {
  return new Map(
    curriculum.modules.flatMap((module) =>
      module.lessons.map((lesson) => [lesson.id, { title: lesson.title, moduleTitle: module.title }]),
    ),
  );
}

interface ThreadRow {
  lessonRef: string | null;
  doubtsAt: Date | null;
  doubtCount: number;
}

async function threadRows(userId: ObjectId, curriculumId: ObjectId): Promise<ThreadRow[]> {
  const sessions = await tutorSessionsCollection();
  return sessions.aggregate<ThreadRow>([
    { $match: { userId, curriculumId, "doubts.0": { $exists: true } } },
    {
      $project: {
        _id: 0,
        lessonRef: 1,
        doubtsAt: 1,
        doubtCount: {
          $size: { $filter: { input: "$doubts", cond: { $eq: ["$$this.role", "learner"] } } },
        },
      },
    },
    { $sort: { doubtsAt: -1 } },
  ]);
}

/**
 * The /doubt page: the topic's General thread first, then every lesson with
 * doubts (newest first), plus the selected thread's transcript. A lesson with
 * no doubts yet can still be selected, to start its thread.
 *
 * `null` = the topic, or the lesson within it, doesn't exist or isn't owned;
 * `undefined` = the learner has no topic at all yet.
 */
export async function readDoubts(
  userId: string,
  curriculumId?: string | null,
  lessonRef?: string | null,
): Promise<DoubtsPageDTO | null | undefined> {
  const uid = new ObjectId(userId);
  const curriculum = await resolveCurriculum(uid, curriculumId);
  if (!curriculum) return curriculumId ? null : undefined;
  const titles = lessonTitles(curriculum);
  if (lessonRef && !titles.has(lessonRef)) return null;

  const rows = await threadRows(uid, curriculum._id);
  const general = rows.find((row) => row.lessonRef === null);
  const thread = (row: ThreadRow | undefined, ref: string | null): DoubtThreadDTO => {
    const lesson = ref ? titles.get(ref) : undefined;
    return {
      lessonRef: ref,
      title: lesson?.title ?? GENERAL_THREAD_TITLE,
      moduleTitle: lesson?.moduleTitle ?? null,
      doubtCount: row?.doubtCount ?? 0,
      lastAt: row?.doubtsAt?.toISOString() ?? null,
    };
  };
  const threads = [
    thread(general, null),
    ...rows
      .filter((row) => row.lessonRef !== null && titles.has(row.lessonRef))
      .map((row) => thread(row, row.lessonRef)),
  ];
  const selectedRef = lessonRef ?? null;
  const selected =
    threads.find((t) => t.lessonRef === selectedRef) ?? thread(undefined, selectedRef);
  if (!threads.includes(selected)) threads.splice(1, 0, selected);

  const sessions = await tutorSessionsCollection();
  const doc = await sessions
    .findOne({ userId: uid, curriculumId: curriculum._id, lessonRef: selectedRef }, { doubts: 1 })
    .lean();

  return {
    curriculumId: curriculum._id.toHexString(),
    topicTitle: curriculum.title,
    threads,
    selected,
    messages: rendered(doc?.doubts),
  };
}
