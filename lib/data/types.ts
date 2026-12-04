/**
 * Plain, JSON-serializable shapes returned by the data layer (`lib/data/*`).
 *
 * Everything here is safe to pass from a Server Component to a Client
 * Component: ids are hex strings, dates are ISO strings, no ObjectIds. Client
 * islands `import type` from this file; it has no runtime code.
 */
import type {
  DashboardPrefs,
  FlashcardSchedule,
  TutorTurnKind,
  VariantStyle,
} from "@/lib/db/models";

export interface CurriculumSummary {
  modulesTotal: number;
  modulesCompleted: number;
  lessonsTotal: number;
  lessonsMastered: number;
  lessonsNeedingReview: number;
  overallMastery: number;
}

export interface TopicListItem {
  id: string;
  title: string;
  domain: string;
  version: number;
  createdAt: string;
  summary: CurriculumSummary;
}

export interface InProgressFunnel {
  onboardingId: string;
  topic: string;
  status: string;
  /** Where the learner should continue. */
  next: "onboarding" | "assessment";
}

// ── Dashboard ───────────────────────────────────────────────────────────────

export interface DashboardLesson {
  id: string;
  title: string;
  status: string;
  difficultyLevel: string;
  estMinutes: number;
  masteryScore: number;
  /** Content already written. */
  generated: boolean;
  objectives: string[];
  /** Newest counted practice attempt or completion, ISO; null if never practiced. */
  lastPracticedAt: string | null;
}

export interface DashboardModule {
  id: string;
  title: string;
  summary: string;
  status: string;
  lessonsTotal: number;
  lessonsMastered: number;
  mastery: number;
  lessons: DashboardLesson[];
}

export interface RecommendedNext {
  reason: "needs_review" | "weakest_available";
  moduleId: string;
  moduleTitle: string;
  lessonId: string;
  lessonTitle: string;
  generated: boolean;
  masteryScore: number;
}

export type DashboardData =
  | { hasCurriculum: false }
  | {
      hasCurriculum: true;
      curriculumId: string;
      title: string;
      version: number;
      summary: CurriculumSummary & { totalTimeMs: number };
      modules: DashboardModule[];
      recommendedNext: RecommendedNext | null;
      flashcards: { total: number; due: number };
    };

// ── Shell (sidebar, command palette) ────────────────────────────────────────

export interface ShellLesson {
  id: string;
  title: string;
  status: string;
  masteryScore: number;
}

export interface ShellModule {
  id: string;
  title: string;
  status: string;
  lessonsTotal: number;
  lessonsMastered: number;
  lessons: ShellLesson[];
}

export interface ShellTopic {
  id: string;
  title: string;
  mastery: number;
  dueCards: number;
  modules: ShellModule[];
}

export interface ShellArchivedTopic {
  id: string;
  title: string;
  archivedAt: string;
}

/** A pinned or recent lesson, resolved against the live curriculum. */
export interface ShellLessonLink {
  curriculumId: string;
  lessonId: string;
  title: string;
  topicTitle: string;
  moduleTitle: string;
  /** The module's gated status, so the UI can mark links into locked modules. */
  moduleStatus: string;
  status: string;
  masteryScore: number;
}

export interface UserPrefsDTO {
  dashboard: DashboardPrefs;
  collapsedGroups: string[];
  focusLessons: boolean;
}

export interface ShellData {
  topics: ShellTopic[];
  archivedTopics: ShellArchivedTopic[];
  pins: ShellLessonLink[];
  recents: ShellLessonLink[];
  dueCardsTotal: number;
  prefs: UserPrefsDTO;
}

export interface ActivityData {
  days: { date: string; lessons: number; answers: number; total: number }[];
  currentStreak: number;
  bestStreak: number;
}

// ── Lessons ─────────────────────────────────────────────────────────────────

export interface LessonBlockDTO {
  kind: "text" | "code" | "analogy" | "example" | "practice" | "interactive";
  markdown?: string;
  language?: string;
  code?: string;
  caption?: string;
  questionId?: string;
  attempted?: boolean;
  prompt?: string;
  type?: "mcq" | "short";
  choices?: string[] | null;
  /**
   * MCQ practice only — the key and explanation ride along with the lesson so
   * the page can grade a choice and reveal the answer with no round trip.
   * Short-answer blocks never carry these (see `publicLessonBlock`).
   */
  correctKey?: string | null;
  explanation?: string | null;
  /** Interactive only — the HTML itself is served by the artifact route. */
  blockId?: string;
  artifactStatus?: "pending" | "ready" | "failed";
  /**
   * Blocks that can be explained differently (see lib/domain/variants): the
   * address the variants route takes, and the rewrites already written. Only
   * the page read attaches `variants`; the poller's GET leaves it off.
   */
  blockKey?: string;
  variants?: BlockVariantDTO[];
}

export interface BlockVariantDTO {
  style: VariantStyle;
  markdown: string;
}

export type BlockVariantResult =
  | { status: "ready"; style: VariantStyle; markdown: string }
  | { status: "generating"; style: VariantStyle };

export interface LessonDTO {
  id: string;
  curriculumId: string;
  title: string;
  blocks: LessonBlockDTO[];
  /** This lesson's flashcards. Only the page read attaches it. */
  flashcards?: { made: boolean; cardCount: number };
}

export type LessonView =
  | { status: "ready"; lesson: LessonDTO }
  | { status: "locked"; curriculumId: string }
  | { status: "failed"; curriculumId: string; message: string; canRetry: boolean; retryAfterMs: number }
  | { status: "generating"; curriculumId: string };

// ── Flashcards ──────────────────────────────────────────────────────────────

export type FlashcardDeckResult =
  | { status: "ready"; cardCount: number }
  | { status: "generating" };

export interface FlashcardDTO {
  id: string;
  front: string;
  back: string;
  lessonRef: string;
  lessonTitle: string;
  schedule: FlashcardSchedule;
}

export interface FlashcardReviewResult {
  schedule: FlashcardSchedule;
  due: string;
}

export interface FlashcardLessonSummary {
  lessonRef: string;
  lessonTitle: string;
  cardCount: number;
  dueCount: number;
}

export type FlashcardsPageData =
  | { hasCurriculum: false }
  | {
      hasCurriculum: true;
      curriculumId: string;
      title: string;
      /** The session: due cards, soonest first, at most REVIEW_SESSION_LIMIT. */
      due: FlashcardDTO[];
      dueCount: number;
      totalCount: number;
      nextDueAt: string | null;
      lessons: FlashcardLessonSummary[];
    };

// ── Tutor ───────────────────────────────────────────────────────────────────

export interface TutorMessageDTO {
  role: "learner" | "tutor";
  kind: TutorTurnKind;
  text: string;
  blockIndex: number | null;
  mode: "walkthrough" | "doubt";
}

/** A lesson's tutor session: the walkthrough (to resume) and its doubt thread. */
export interface LessonTutorDTO {
  cursor: number;
  status: "active" | "completed";
  messages: TutorMessageDTO[];
  doubts: TutorMessageDTO[];
}

/** One entry in /doubt's thread list. `lessonRef: null` is the topic's General thread. */
export interface DoubtThreadDTO {
  lessonRef: string | null;
  title: string;
  moduleTitle: string | null;
  doubtCount: number;
  lastAt: string | null;
}

export interface DoubtsPageDTO {
  curriculumId: string;
  topicTitle: string;
  threads: DoubtThreadDTO[];
  selected: DoubtThreadDTO;
  messages: TutorMessageDTO[];
}

// ── Onboarding ──────────────────────────────────────────────────────────────

export interface OnboardingResume {
  id: string;
  status: string;
  refinedTopic: string | null;
  cycle: number;
  maxCycles: number;
  exchanges: { role: "user" | "assistant"; text: string }[];
}

// ── Assessment ──────────────────────────────────────────────────────────────

export interface PublicQuestion {
  id: string;
  round: number;
  prompt: string;
  type: string;
  choices: string[] | null;
  topic: string;
  level: number;
}

export interface ReviewItem {
  id: string;
  prompt: string;
  choices: string[] | null;
  topic: string;
  level: number;
  yourAnswer: string | null;
  correctKey: string | null;
  correct: boolean | null;
}

export type AssessmentState =
  | { kind: "no_onboarding" }
  | {
      kind: "complete";
      assessmentId: string;
      score: number;
      estimatedLevel: string;
      review: ReviewItem[];
    }
  | { kind: "in_progress"; assessmentId: string; questions: PublicQuestion[] }
  | { kind: "fresh" };
