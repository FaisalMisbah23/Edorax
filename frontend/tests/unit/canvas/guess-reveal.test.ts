import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  checkGuessReveal,
  formatValue,
  gapSentence,
  guessRevealDataSchema,
  guessTally,
  isClose,
  isGuessDone,
  linePosition,
  lockGuess,
  nextQuestion,
  setGuess,
  snapGuess,
  startGuess,
  stepGuess,
  type GuessRevealData,
} from "@buildment/learning-ui/canvas/models/guess-reveal";
import { GuessReveal } from "@buildment/learning-ui/canvas/primitives/guess-reveal";

const raw = {
  title: "Guess the number",
  limits: "Rounded numbers from one source each.",
  questions: [
    {
      context: "A quick check on your sense of scale.",
      question: "What share of adults get enough sleep?",
      min: 0,
      max: 100,
      step: 5,
      unit: "%",
      answer: 70,
      tolerance: 10,
      explanation: "About 7 in 10 adults sleep 7 hours or more.",
      source: "CDC, checked 2026-11",
    },
    { question: "How many hours of sleep do adults need, at least?", min: 3, max: 12, step: 0.5, unit: " h", answer: 7, tolerance: 0.5, explanation: "Health agencies say 7 or more hours." },
  ],
};
const data: GuessRevealData = guessRevealDataSchema.parse(raw);
const [q1, q2] = data.questions;

describe("guess reveal schema", () => {
  it("parses good data and fills defaults", () => {
    expect(data.purpose).toBe("");
    expect(q2.unit).toBe(" h");
    expect(guessRevealDataSchema.parse({ ...raw, questions: [{ ...raw.questions[1], unit: undefined }] }).questions[0].unit).toBe("");
  });

  it("accepts a single question as a one-item list", () => {
    expect(guessRevealDataSchema.safeParse({ ...raw, questions: [raw.questions[0]] }).success).toBe(true);
  });

  it("rejects bad data", () => {
    expect(guessRevealDataSchema.safeParse({ ...raw, questions: [] }).success).toBe(false);
    expect(guessRevealDataSchema.safeParse({ ...raw, questions: [{ ...raw.questions[0], step: 0 }] }).success).toBe(false);
    expect(guessRevealDataSchema.safeParse({ ...raw, questions: [{ ...raw.questions[0], tolerance: -1 }] }).success).toBe(false);
    expect(guessRevealDataSchema.safeParse({ ...raw, questions: [{ ...raw.questions[0], answer: "70" }] }).success).toBe(false);
    expect(guessRevealDataSchema.safeParse({ title: "t", limits: "l", question: "q" }).success).toBe(false);
  });
});

describe("numbers", () => {
  it("snaps and steps on the grid, inside the range", () => {
    expect(snapGuess(42, q1)).toBe(40);
    expect(snapGuess(130, q1)).toBe(100);
    expect(snapGuess(7.3, q2)).toBe(7.5);
    expect(stepGuess(3, q2, 1)).toBe(3.5);
    expect(stepGuess(3, q2, -1)).toBe(3);
    expect(stepGuess(0.1 + 0.2, { min: 0, max: 1, step: 0.1 }, 1)).toBe(0.4);
  });

  it("formats values with the unit as written", () => {
    expect(formatValue(40, "%")).toBe("40%");
    expect(formatValue(7.5, " h", 1)).toBe("7.5 h");
    expect(formatValue(7, " h", 1)).toBe("7 h");
    expect(formatValue(12000, " ms")).toBe("12,000 ms");
  });

  it("says the gap in words", () => {
    expect(gapSentence(40, q1)).toBe("You said 40%. The real number is 70%. You were 30 points low.");
    expect(gapSentence(75, q1)).toBe("You said 75%. The real number is 70%. You were 5 points high. That counts as close.");
    expect(gapSentence(70, q1)).toBe("You said 70%. The real number is 70%. You got it exactly.");
    expect(gapSentence(9, q2)).toBe("You said 9 h. The real number is 7 h. You were 2 h high.");
    expect(isClose(80, q1)).toBe(true);
    expect(isClose(85, q1)).toBe(false);
    expect(linePosition(70, q1)).toBe(0.7);
  });
});

describe("guess reveal model", () => {
  it("starts at min, and locks only after the slider moved", () => {
    const s = startGuess(data.questions);
    expect(s).toEqual({ index: 0, guess: 0, moved: false, locked: false, results: [] });
    expect(lockGuess(s, data.questions)).toBe(s);
  });

  it("records results, ignores moves after the lock, and tallies", () => {
    let s = lockGuess(setGuess(startGuess(data.questions), data.questions, 40), data.questions);
    expect(s.results).toEqual([{ guess: 40, close: false }]);
    expect(setGuess(s, data.questions, 70)).toBe(s);
    s = nextQuestion(s, data.questions);
    expect(s).toMatchObject({ index: 1, guess: 3, moved: false, locked: false });
    s = nextQuestion(lockGuess(setGuess(s, data.questions, 7.4), data.questions), data.questions);
    expect(isGuessDone(s, data.questions)).toBe(true);
    expect(guessTally(s)).toBe(1);
    expect(nextQuestion(s, data.questions)).toBe(s);
  });
});

describe("checkGuessReveal", () => {
  it("accepts good data", () => {
    expect(checkGuessReveal(data)).toEqual([]);
  });

  it("flags ranges, steps, answers and tolerance", () => {
    const problems = checkGuessReveal({
      ...data,
      questions: [
        { ...q1, min: 10, max: 5 },
        { ...q1, step: 30 },
        { ...q1, answer: 120 },
        { ...q1, tolerance: 60 },
        { ...q1, answer: 0 },
        { ...q1, step: 0.01 },
        { ...q1, explanation: "x".repeat(400) },
      ],
    }).join("\n");
    expect(problems).toContain("7 questions, need 1 to 6");
    expect(problems).toContain("question 1: max (5) must be more than min (10)");
    expect(problems).toContain("question 2: the range 0 to 100 is not a whole number of steps of 30");
    expect(problems).toContain("question 3: answer 120 is outside min 0 and max 100");
    expect(problems).toContain("question 4: tolerance 60 covers half the line or more");
    expect(problems).toContain("question 5: answer equals min");
    expect(problems).toContain("question 6: 10000 steps between min and max, at most 1000");
    expect(problems).toContain("question 7 explanation: 400 characters, at most 320");
  });
});

describe("guess reveal canvas", () => {
  it("server-renders the question, the number line, the slider and the lock button", () => {
    const html = renderToString(createElement(GuessReveal, data)).replaceAll("<!-- -->", "");
    expect(html).toContain("Question 1 of 2");
    expect(html).toContain("What share of adults get enough sleep?");
    expect(html).toContain("A quick check on your sense of scale.");
    expect(html).toContain("<svg");
    expect(html).toContain('type="range"');
    expect(html).toContain("Lock my guess");
    expect(html).toContain("Move the slider to guess");
    expect(html).toContain('aria-live="polite"');
    expect(html).not.toContain("70%");
  });

  it("hides the question count for a single question", () => {
    const one = guessRevealDataSchema.parse({ ...raw, questions: [raw.questions[0]] });
    const html = renderToString(createElement(GuessReveal, one)).replaceAll("<!-- -->", "");
    expect(html).not.toContain("Question 1 of");
  });
});
