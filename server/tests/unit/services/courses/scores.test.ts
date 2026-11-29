import { describe, expect, it } from "vitest";
import {
  COURSE_READY_MIN_AVERAGE,
  COURSE_READY_MIN_SCORES,
  courseReadiness,
  courseScoreRequired,
} from "../../../../src/shared/api/course-scores.js";

const base = { chapterIndex: 2, chapterComplete: false, chaptersCompleted: 2, hasScore: false };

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
