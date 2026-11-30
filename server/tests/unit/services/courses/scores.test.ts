import { describe, expect, it } from "vitest";
import {
  COURSE_READY_MIN_AVERAGE,
  COURSE_READY_MIN_SCORES,
  chapterScoreRequired,
  courseReadiness,
  courseScoreRequired,
  scoreNeedsReason,
} from "../../../../src/shared/api/course-scores.js";

const base = { chapterIndex: 2, chapterComplete: false, chaptersCompleted: 2, hasScore: false };

describe("scoreNeedsReason", () => {
  it("asks for a reason at 8 or lower and not at 9 or 10", () => {
    expect([1, 5, 8].every(scoreNeedsReason)).toBe(true);
    expect([9, 10].some(scoreNeedsReason)).toBe(false);
  });
});

describe("chapterScoreRequired", () => {
  const pair = { chapterIndex: 4, chapterComplete: false, previousTwoComplete: true, hasScore: false };

  it("asks before every second chapter from the fifth on", () => {
    expect(chapterScoreRequired(pair)).toBe(true);
    expect(chapterScoreRequired({ ...pair, chapterIndex: 6 })).toBe(true);
    expect(chapterScoreRequired({ ...pair, chapterIndex: 20 })).toBe(true);
  });

  it("leaves the first pair to the course score and odd positions alone", () => {
    expect(chapterScoreRequired({ ...pair, chapterIndex: 2 })).toBe(false);
    expect(chapterScoreRequired({ ...pair, chapterIndex: 5 })).toBe(false);
    expect(chapterScoreRequired({ ...pair, chapterIndex: 7 })).toBe(false);
  });

  it("never blocks a finished chapter, a scored pair, or a learner who has not finished the pair", () => {
    expect(chapterScoreRequired({ ...pair, chapterComplete: true })).toBe(false);
    expect(chapterScoreRequired({ ...pair, hasScore: true })).toBe(false);
    expect(chapterScoreRequired({ ...pair, previousTwoComplete: false })).toBe(false);
  });
});

describe("courseScoreRequired", () => {
  it("asks from the third chapter once two chapters are finished", () => {
    expect(courseScoreRequired(base)).toBe(true);
    expect(courseScoreRequired({ ...base, chapterIndex: 7, chaptersCompleted: 6 })).toBe(true);
  });

  it("never asks on the first two chapters", () => {
    expect(courseScoreRequired({ ...base, chapterIndex: 0 })).toBe(false);
    expect(courseScoreRequired({ ...base, chapterIndex: 1 })).toBe(false);
  });

  it("does not ask before two chapters are finished, for a learner who jumped ahead", () => {
    expect(courseScoreRequired({ ...base, chaptersCompleted: 1 })).toBe(false);
  });

  it("never blocks a finished chapter, or anything once scored", () => {
    expect(courseScoreRequired({ ...base, chapterComplete: true })).toBe(false);
    expect(courseScoreRequired({ ...base, hasScore: true })).toBe(false);
  });
});

describe("courseReadiness", () => {
  it("separates never rated, too few scores, ready and needs work", () => {
    expect(courseReadiness(0, null)).toBe("NOT_RATED");
    expect(courseReadiness(COURSE_READY_MIN_SCORES - 1, 9.5)).toBe("EARLY");
    expect(courseReadiness(COURSE_READY_MIN_SCORES, COURSE_READY_MIN_AVERAGE)).toBe("READY");
    expect(courseReadiness(COURSE_READY_MIN_SCORES, COURSE_READY_MIN_AVERAGE - 0.1)).toBe("NEEDS_WORK");
  });
});
