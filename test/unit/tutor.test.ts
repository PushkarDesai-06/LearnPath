import { describe, expect, it } from "vitest";
import {
  AUTO_ADVANCE_PAUSE_MS,
  answerKey,
  coveredSoFar,
  currentBlock,
  isGoAhead,
  lessonRecap,
  nextWalkableIndex,
  practiceFeedback,
  readingDelayMs,
  wholeLesson,
  type TutorBlock,
} from "@/lib/domain/tutor";
import { explainPrompt, feedbackPrompt, walkthroughDoubtPrompt } from "@/lib/ai/agents/tutor";

const blocks: TutorBlock[] = [
  { kind: "text", markdown: "PAST_CONCEPT about variables." },
  { kind: "code", language: "py", code: "x = 1\nprint(x)" },
  { kind: "interactive", caption: "Broken demo", spec: "never written", artifactStatus: "failed" },
  {
    kind: "practice",
    questionId: "q1",
    type: "mcq",
    prompt: "What prints?",
    choices: ["0", "1"],
    correctKey: "1",
    explanation: "SECRET_EXPLANATION",
  },
  { kind: "analogy", markdown: "FUTURE_ANALOGY about boxes." },
];

const frame = {
  title: "Variables",
  objectives: ["Name a value"],
  learner: { learnerLevel: "beginner", topicMastery: [] },
  recaps: [],
  history: [],
};

describe("walkthrough order", () => {
  it("skips demos that never got written", () => {
    expect(nextWalkableIndex(blocks, 2)).toBe(3);
    expect(nextWalkableIndex(blocks, 0)).toBe(0);
  });

  it("ends past the last block", () => {
    expect(nextWalkableIndex(blocks, 5)).toBeNull();
  });
});

describe("practice feedback", () => {
  it("hints once, then explains", () => {
    expect(practiceFeedback(false, 1)).toBe("hint");
    expect(practiceFeedback(false, 2)).toBe("reveal");
    expect(practiceFeedback(true, 1)).toBe("correct");
    expect(practiceFeedback(true, 2)).toBe("correct");
  });
});

describe("pacing", () => {
  it("always leaves the pause after reading time", () => {
    expect(readingDelayMs("ok")).toBeGreaterThan(AUTO_ADVANCE_PAUSE_MS);
  });

  it("gives longer replies more time, up to a cap", () => {
    const short = readingDelayMs("one two three");
    const long = readingDelayMs("word ".repeat(80));
    const huge = readingDelayMs("word ".repeat(5000));
    expect(long).toBeGreaterThan(short);
    expect(huge).toBe(readingDelayMs("word ".repeat(10_000)));
  });

  it.each(["yes", "Yes.", "ok", "next", "go on", "got it!", "I'm ready", "done", "All done."])(
    "treats %s as carry on",
    (text) => expect(isGoAhead(text)).toBe(true),
  );

  it.each(["yes but why is x 1?", "what does print do", "no"])(
    "treats %s as a doubt",
    (text) => expect(isGoAhead(text)).toBe(false),
  );
});

describe("context horizon", () => {
  it("covers only blocks before the cursor", () => {
    const covered = coveredSoFar(blocks, 1);
    expect(covered).toContain("PAST_CONCEPT");
    expect(covered).not.toContain("print(x)");
    expect(covered).not.toContain("FUTURE_ANALOGY");
  });

  it("numbers code lines so the tutor can point at them", () => {
    expect(currentBlock(blocks, 1)).toContain(" 2| print(x)");
  });

  it("keeps code indentation, which decides what the code does", () => {
    const nested: TutorBlock[] = [
      { kind: "code", language: "py", code: "if ready:\n    start()\nlog()" },
    ];
    for (const context of [currentBlock(nested, 0), wholeLesson(nested, new Set())]) {
      expect(context).toContain(" 2|     start()\n 3| log()");
    }
  });

  it("never puts a later block in a walkthrough prompt", () => {
    const turn = { frame, blocks, index: 1 };
    for (const prompt of [
      explainPrompt(turn),
      walkthroughDoubtPrompt(turn, "why?"),
    ]) {
      expect(prompt).toContain("print(x)");
      expect(prompt).not.toContain("FUTURE_ANALOGY");
      expect(prompt).not.toContain("What prints?");
    }
  });

  it("keeps the practice key out of the question itself", () => {
    expect(currentBlock(blocks, 3)).not.toContain("SECRET_EXPLANATION");
  });

  it("gives the key only for feedback on an answer", () => {
    const prompt = feedbackPrompt({ frame, blocks, index: 3 }, "0", "hint");
    expect(prompt).toContain("never reveal");
    expect(prompt).toContain(answerKey(blocks[3]));
    expect(prompt).not.toContain("FUTURE_ANALOGY");
  });

  it("shows doubt mode the whole lesson but only answered keys", () => {
    expect(wholeLesson(blocks, new Set())).toContain("FUTURE_ANALOGY");
    expect(wholeLesson(blocks, new Set())).not.toContain("SECRET_EXPLANATION");
    expect(wholeLesson(blocks, new Set(["q1"]))).toContain("SECRET_EXPLANATION");
  });
});

describe("recap", () => {
  it("records objectives, doubts and missed questions", () => {
    const recap = lessonRecap({
      title: "Variables",
      objectives: ["Name a value"],
      doubts: ["why is x 1?"],
      missedQuestions: ["What prints?"],
    });
    expect(recap).toContain("Variables");
    expect(recap).toContain("why is x 1?");
    expect(recap).toContain("What prints?");
  });
});
