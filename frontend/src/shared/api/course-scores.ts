// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
// The required 1 to 10 course score. Internal: it ranks courses for the team. It is separate from
// the public 1 to 5 star rating on the course page.

export const COURSE_SCORE_MIN = 1;
export const COURSE_SCORE_MAX = 10;
/** The learner is asked for a score once they have completed this many chapters of the course. */
export const COURSE_SCORE_AFTER_CHAPTERS = 2;
/** The comment is required, so the score always comes with something the instructor can act on. */
export const COURSE_SCORE_COMMENT_MIN = 15;
export const COURSE_SCORE_COMMENT_MAX = 2000;

/**
 * "Ready to market" signal on the admin ranking. A course needs at least this many scores and an
 * average at or above the bar. Tune the two numbers here; the API and the page both read them.
 */
export const COURSE_READY_MIN_SCORES = 10;
export const COURSE_READY_MIN_AVERAGE = 8;

export type CourseScoreView = {
  score: number;
  comment: string;
  chaptersCompleted: number;
  updatedAt: string;
};

export type CourseScoreInput = {
  score: number;
  comment: string;
};

/** Sent instead of a chapter when the learner has to score the course first. */
export type CourseScoreGate = {
  chaptersCompleted: number;
  /** Where the learner can go back to while they decide. */
  continueFrom: { slug: string; title: string } | null;
};

/** Where a course stands against the "ready to market" bar. */
export type CourseReadiness = "NOT_RATED" | "EARLY" | "READY" | "NEEDS_WORK";

export type CourseScoreRankingRow = {
  courseId: string;
  slug: string;
  title: string;
  status: string;
  instructorLabel: string;
  enrolled: number;
  /** Learners who have completed enough chapters to be asked. */
  eligible: number;
  scoreCount: number;
  average: number | null;
  /** Index 0 is the count of 1s, index 9 the count of 10s. */
  distribution: number[];
  latestAt: string | null;
  readiness: CourseReadiness;
};

export type CourseScoreRanking = {
  thresholds: { minScores: number; minAverage: number };
  rows: CourseScoreRankingRow[];
  summary: { courses: number; rated: number; notRated: number; ready: number };
};

/**
 * Whether the learner must score the course before this chapter opens. The first chapters, any
 * chapter already finished, and every chapter after a score has been given stay open.
 */
export function courseScoreRequired(input: {
  /** Zero-based position of the chapter in the learner's course order. */
  chapterIndex: number;
  chapterComplete: boolean;
  chaptersCompleted: number;
  hasScore: boolean;
}): boolean {
  if (input.hasScore || input.chapterComplete) return false;
  if (input.chapterIndex < COURSE_SCORE_AFTER_CHAPTERS) return false;
  return input.chaptersCompleted >= COURSE_SCORE_AFTER_CHAPTERS;
}

export function courseReadiness(count: number, average: number | null): CourseReadiness {
  if (count === 0 || average === null) return "NOT_RATED";
  if (count < COURSE_READY_MIN_SCORES) return "EARLY";
  return average >= COURSE_READY_MIN_AVERAGE ? "READY" : "NEEDS_WORK";
}
