/**
 * Mongoose schemas + compiled models, plus accessor functions.
 *
 * The accessor functions (`usersCollection()` etc.) keep their historical names
 * but now return the corresponding **Mongoose model** after ensuring the
 * connection is open. Reads in the codebase use `.lean()` to return plain
 * objects (matching `lib/db/models.ts` interfaces) — so we get Mongoose for
 * connection management, schema-declared indexes, and write-time validation,
 * but NOT document hydration / instance methods / virtuals on read results.
 *
 * Every subdocument field is declared explicitly: in strict mode (the default)
 * Mongoose silently drops fields absent from the schema on write, which would
 * cause hard-to-spot data loss (e.g. assessment answers added after grading).
 */
import mongoose, { Schema, type Model } from "mongoose";
import { connectMongoose } from "@/lib/db/client";
import type {
  AssessmentDoc,
  BlockVariantDoc,
  CurriculumDoc,
  FlashcardDeckDoc,
  FlashcardDoc,
  LessonDoc,
  OnboardingDoc,
  ProgressEventDoc,
  SessionDoc,
  TutorSessionDoc,
  UserDoc,
  UserPrefsDoc,
} from "@/lib/db/models";

const subOpts = { _id: false } as const;

// --- shared subdocuments ---------------------------------------------------

const clarityExchangeSchema = new Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    text: { type: String, required: true },
    at: { type: Date, required: true },
  },
  subOpts,
);

const assessmentQuestionSchema = new Schema(
  {
    id: { type: String, required: true },
    round: { type: Number, required: true },
    levelIdx: { type: Number, required: true },
    topic: { type: String, required: true },
    prompt: { type: String, required: true },
    type: { type: String, enum: ["mcq", "short"], required: true },
    choices: { type: [String], default: undefined },
    correctKey: { type: String },
    rubric: { type: String },
    answer: { type: String },
    correct: { type: Boolean },
    confidence: { type: Number },
    askedAt: { type: Date, required: true },
  },
  subOpts,
);

const topicMasterySchema = new Schema(
  { topic: { type: String, required: true }, score: { type: Number, required: true } },
  subOpts,
);

const assessmentResultSchema = new Schema(
  {
    estimatedLevel: { type: String, required: true },
    score: { type: Number, default: 0 },
    perTopicMastery: { type: [topicMasterySchema], default: [] },
    strengths: { type: [String], default: [] },
    gaps: { type: [String], default: [] },
  },
  subOpts,
);

const curriculumLessonSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    objectives: { type: [String], default: [] },
    order: { type: Number, required: true },
    estMinutes: { type: Number, required: true },
    difficultyLevel: { type: String, required: true },
    topics: { type: [String], default: [] },
    contentGenerated: { type: Boolean, default: false },
    status: { type: String, required: true },
    masteryScore: { type: Number, default: 0 },
    practiceAttempts: {
      type: [new Schema({
        questionId: { type: String, required: true },
        correct: { type: Boolean, required: true },
        score: { type: Number, required: true },
        at: { type: Date, required: true },
      }, subOpts)],
      default: undefined,
    },
    completion: {
      type: new Schema({
        at: { type: Date, required: true },
        timeSpentMs: { type: Number },
      }, subOpts),
      default: undefined,
    },
  },
  subOpts,
);

const curriculumModuleSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    summary: { type: String, default: "" },
    order: { type: Number, required: true },
    prerequisites: { type: [String], default: [] },
    status: { type: String, required: true },
    lessons: { type: [curriculumLessonSchema], default: [] },
  },
  subOpts,
);

const lessonBlockSchema = new Schema(
  {
    kind: {
      type: String,
      enum: ["text", "code", "analogy", "example", "practice", "interactive"],
      required: true,
    },
    markdown: { type: String },
    language: { type: String },
    code: { type: String },
    caption: { type: String },
    questionId: { type: String },
    prompt: { type: String },
    type: { type: String, enum: ["mcq", "short"] },
    choices: { type: [String], default: undefined },
    correctKey: { type: String },
    rubric: { type: String },
    explanation: { type: String },
    blockId: { type: String },
    spec: { type: String },
    artifactStatus: { type: String, enum: ["pending", "ready", "failed"] },
    artifactHtml: { type: String },
    artifactError: { type: String },
  },
  subOpts,
);

const tutorMessageSchema = new Schema(
  {
    role: { type: String, enum: ["learner", "tutor"], required: true },
    kind: {
      type: String,
      enum: ["explain", "practice", "interactive", "feedback", "reply", "wrap", "doubt", "answer"],
      required: true,
    },
    text: { type: String, required: true },
    blockIndex: { type: Number, default: null },
    mode: { type: String, enum: ["walkthrough", "doubt"], required: true },
    at: { type: Date, required: true },
  },
  subOpts,
);

// --- top-level collections -------------------------------------------------

const userSchema = new Schema<UserDoc>({
  email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true },
  displayName: { type: String },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});

const sessionSchema = new Schema<SessionDoc>({
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  tokenId: { type: String, required: true, unique: true },
  createdAt: { type: Date, required: true },
  // TTL index: the document is removed once expiresAt passes.
  expiresAt: { type: Date, required: true, expires: 0 },
  userAgent: { type: String },
});

const onboardingSchema = new Schema<OnboardingDoc>({
  userId: { type: Schema.Types.ObjectId, required: true },
  rawDescription: { type: String, required: true },
  refinedTopic: { type: String },
  domain: { type: String },
  clarity: {
    clearEnough: { type: Boolean, required: true },
    cycle: { type: Number, required: true },
    maxCycles: { type: Number, required: true },
    exchanges: { type: [clarityExchangeSchema], default: [] },
  },
  status: { type: String, required: true },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});
onboardingSchema.index({ userId: 1, status: 1 });

const assessmentSchema = new Schema<AssessmentDoc>({
  userId: { type: Schema.Types.ObjectId, required: true },
  onboardingId: { type: Schema.Types.ObjectId, required: true },
  domain: { type: String, required: true },
  refinedTopic: { type: String, required: true },
  state: { type: String, required: true },
  levels: { type: [String], default: [] },
  rounds: { type: Number, default: 1 },
  questions: { type: [assessmentQuestionSchema], default: [] },
  result: { type: assessmentResultSchema, default: undefined },
  curriculumClaimToken: { type: String, default: null },
  curriculumClaimedAt: { type: Date, default: null },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});
assessmentSchema.index({ userId: 1, state: 1 });

const curriculumSchema = new Schema<CurriculumDoc>({
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  assessmentId: { type: Schema.Types.ObjectId, required: true },
  domain: { type: String, required: true },
  title: { type: String, required: true },
  modules: { type: [curriculumModuleSchema], default: [] },
  version: { type: Number, default: 1 },
  revision: { type: Number, default: 0 },
  archivedAt: { type: Date },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});

const lessonSchema = new Schema<LessonDoc>({
  userId: { type: Schema.Types.ObjectId, required: true },
  curriculumId: { type: Schema.Types.ObjectId, required: true },
  lessonRef: { type: String, required: true },
  title: { type: String, required: true },
  blocks: { type: [lessonBlockSchema], default: [] },
  generatedAt: { type: Date, required: true },
  model: { type: String, default: "" },
  genStatus: { type: String, default: "ready" },
  genError: { type: String },
  claimedAt: { type: Date, default: null },
  claimToken: { type: String, default: null },
  generationAttempts: { type: Number, default: 0 },
  failedAt: { type: Date, default: null },
  artifactsStatus: { type: String },
  artifactClaimedAt: { type: Date, default: null },
  artifactClaimToken: { type: String, default: null },
  artifactAttempts: { type: Number, default: 0 },
});
lessonSchema.index({ userId: 1, curriculumId: 1, lessonRef: 1 }, { unique: true });
// Worker scans for lessons awaiting generation.
lessonSchema.index({ genStatus: 1, claimedAt: 1 });
// Artifact worker scans for lessons whose interactive blocks await HTML.
lessonSchema.index({ artifactsStatus: 1, artifactClaimedAt: 1 });

const progressEventSchema = new Schema<ProgressEventDoc>({
  userId: { type: Schema.Types.ObjectId, required: true },
  curriculumId: { type: Schema.Types.ObjectId, required: true },
  lessonRef: { type: String },
  type: { type: String, required: true },
  topics: { type: [String], default: undefined },
  correct: { type: Boolean },
  score: { type: Number },
  timeSpentMs: { type: Number },
  at: { type: Date, required: true },
});
progressEventSchema.index({ userId: 1, at: -1 });
progressEventSchema.index({ userId: 1, curriculumId: 1 });
// Activity heatmap and streaks: one topic's events over time.
progressEventSchema.index({ userId: 1, curriculumId: 1, at: 1 });

const tutorSessionSchema = new Schema<TutorSessionDoc>({
  userId: { type: Schema.Types.ObjectId, required: true },
  curriculumId: { type: Schema.Types.ObjectId, required: true },
  lessonRef: { type: String, default: null },
  cursor: { type: Number, default: 0 },
  status: { type: String, enum: ["active", "completed"], default: "active" },
  messages: { type: [tutorMessageSchema], default: [] },
  doubts: { type: [tutorMessageSchema], default: [] },
  doubtsAt: { type: Date, default: null },
  doubtsGeneration: { type: Number, default: 0 },
  recap: { type: String, default: null },
  completedAt: { type: Date, default: null },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});
// One session per lesson, and one doubt thread per topic (lessonRef null).
tutorSessionSchema.index({ userId: 1, curriculumId: 1, lessonRef: 1 }, { unique: true });
// Earlier lessons' recaps for the next lesson's tutor.
tutorSessionSchema.index({ userId: 1, curriculumId: 1, completedAt: -1 });
// The doubt threads listed on /doubt, most recent first.
tutorSessionSchema.index({ userId: 1, curriculumId: 1, doubtsAt: -1 });

const blockVariantSchema = new Schema<BlockVariantDoc>({
  userId: { type: Schema.Types.ObjectId, required: true },
  curriculumId: { type: Schema.Types.ObjectId, required: true },
  lessonRef: { type: String, required: true },
  blockKey: { type: String, required: true },
  style: {
    type: String,
    enum: ["simpler", "analogy", "example", "walkthrough"],
    required: true,
  },
  status: {
    type: String,
    enum: ["generating", "ready", "failed"],
    required: true,
  },
  markdown: { type: String },
  error: { type: String },
  claimToken: { type: String, default: null },
  claimedAt: { type: Date, default: null },
  attempts: { type: Number, default: 0 },
  model: { type: String },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});
// One record per (block, style): the insert that wins this index runs the agent.
blockVariantSchema.index(
  { userId: 1, curriculumId: 1, lessonRef: 1, blockKey: 1, style: 1 },
  { unique: true },
);
// Daily quota: variants a learner started in the last 24 hours.
blockVariantSchema.index({ userId: 1, createdAt: -1 });

const flashcardDeckSchema = new Schema<FlashcardDeckDoc>({
  userId: { type: Schema.Types.ObjectId, required: true },
  curriculumId: { type: Schema.Types.ObjectId, required: true },
  lessonRef: { type: String, required: true },
  status: {
    type: String,
    enum: ["generating", "ready", "failed"],
    required: true,
  },
  error: { type: String },
  claimToken: { type: String, default: null },
  claimedAt: { type: Date, default: null },
  attempts: { type: Number, default: 0 },
  model: { type: String },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});
// One deck per lesson: the insert that wins this index runs the agent.
flashcardDeckSchema.index({ userId: 1, curriculumId: 1, lessonRef: 1 }, { unique: true });
// Daily quota: decks a learner started in the last 24 hours.
flashcardDeckSchema.index({ userId: 1, createdAt: -1 });

const flashcardSchema = new Schema<FlashcardDoc>({
  userId: { type: Schema.Types.ObjectId, required: true },
  curriculumId: { type: Schema.Types.ObjectId, required: true },
  lessonRef: { type: String, required: true },
  deckId: { type: Schema.Types.ObjectId, required: true },
  front: { type: String, required: true },
  back: { type: String, required: true },
  due: { type: Date, required: true },
  reps: { type: Number, default: 0 },
  intervalDays: { type: Number, default: 0 },
  ease: { type: Number, default: 2.5 },
  lapses: { type: Number, default: 0 },
  reviewCount: { type: Number, default: 0 },
  lastReviewedAt: { type: Date, default: null },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});
// The review queue: a topic's cards, soonest due first.
flashcardSchema.index({ userId: 1, curriculumId: 1, due: 1 });
// A lesson's cards (lesson page count, deck list).
flashcardSchema.index({ userId: 1, curriculumId: 1, lessonRef: 1 });

const lessonRefEntrySchema = new Schema(
  {
    curriculumId: { type: Schema.Types.ObjectId, required: true },
    lessonId: { type: String, required: true },
    at: { type: Date, required: true },
  },
  subOpts,
);

const userPrefsSchema = new Schema<UserPrefsDoc>({
  userId: { type: Schema.Types.ObjectId, required: true, unique: true },
  pinnedLessons: { type: [lessonRefEntrySchema], default: [] },
  recentLessons: { type: [lessonRefEntrySchema], default: [] },
  dashboard: {
    groupBy: { type: String, enum: ["module", "status"], default: "module" },
    hideMastered: { type: Boolean, default: false },
    hideLocked: { type: Boolean, default: false },
    showSummaries: { type: Boolean, default: true },
  },
  collapsedGroups: { type: [String], default: [] },
  focusLessons: { type: Boolean, default: false },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
});

// --- model registration (HMR-safe) ----------------------------------------
// `mongoose.models.X || mongoose.model(...)` avoids OverwriteModelError when
// Next dev re-imports this module on hot reload. The collection name is pinned
// explicitly (3rd arg) so Mongoose's auto-pluralization doesn't rename them —
// keeping the exact original collection names (e.g. `onboarding`, `curricula`,
// `progressEvents`, not Mongoose's `onboardings`/`curriculums`/`progressevents`).

function model<T>(
  name: string,
  schema: Schema<T>,
  collection: string,
): Model<T> {
  return (
    (mongoose.models[name] as Model<T> | undefined) ??
    mongoose.model<T>(name, schema, collection)
  );
}

const User = model<UserDoc>("User", userSchema, "users");
const Session = model<SessionDoc>("Session", sessionSchema, "sessions");
const Onboarding = model<OnboardingDoc>(
  "Onboarding",
  onboardingSchema,
  "onboarding",
);
const Assessment = model<AssessmentDoc>(
  "Assessment",
  assessmentSchema,
  "assessments",
);
const Curriculum = model<CurriculumDoc>(
  "Curriculum",
  curriculumSchema,
  "curricula",
);
const Lesson = model<LessonDoc>("Lesson", lessonSchema, "lessons");
const ProgressEvent = model<ProgressEventDoc>(
  "ProgressEvent",
  progressEventSchema,
  "progressEvents",
);
const TutorSession = model<TutorSessionDoc>(
  "TutorSession",
  tutorSessionSchema,
  "tutorSessions",
);
const BlockVariant = model<BlockVariantDoc>(
  "BlockVariant",
  blockVariantSchema,
  "blockVariants",
);
const FlashcardDeck = model<FlashcardDeckDoc>(
  "FlashcardDeck",
  flashcardDeckSchema,
  "flashcardDecks",
);
const Flashcard = model<FlashcardDoc>("Flashcard", flashcardSchema, "flashcards");
const UserPrefs = model<UserPrefsDoc>("UserPrefs", userPrefsSchema, "userPrefs");

// --- accessors (ensure connection, return the model) -----------------------

async function ready<T>(m: Model<T>): Promise<Model<T>> {
  await connectMongoose();
  return m;
}

export const usersCollection = () => ready(User);
export const sessionsCollection = () => ready(Session);
export const onboardingCollection = () => ready(Onboarding);
export const assessmentsCollection = () => ready(Assessment);
export const curriculaCollection = () => ready(Curriculum);
export const lessonsCollection = () => ready(Lesson);
export const progressEventsCollection = () => ready(ProgressEvent);
export const tutorSessionsCollection = () => ready(TutorSession);
export const blockVariantsCollection = () => ready(BlockVariant);
export const flashcardDecksCollection = () => ready(FlashcardDeck);
export const flashcardsCollection = () => ready(Flashcard);
export const userPrefsCollection = () => ready(UserPrefs);

/** The retired Socratic tutor's history: no model any more, only kept so deleting a topic still removes it. */
export async function legacyChatsCollection() {
  await connectMongoose();
  return mongoose.connection.collection("chats");
}
