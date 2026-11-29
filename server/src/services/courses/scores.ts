import { prisma } from "../../db/prisma.js";
import { ForbiddenError, NotFoundError } from "../../utils/errors.js";
import type { SessionUser } from "../../types/auth.js";
import {
  COURSE_READY_MIN_AVERAGE,
  COURSE_READY_MIN_SCORES,
  COURSE_SCORE_AFTER_CHAPTERS,
  courseReadiness,
  type CourseScoreInput,
  type CourseScoreRanking,
  type CourseScoreView,
} from "../../shared/api/course-scores.js";
import { isCourseInstructor } from "../enrollment/own-course.js";

// The required 1 to 10 course score. A learner gives it once they have completed the first
// chapters, it can be changed later, and the written comment is mirrored into a help thread of
// kind COURSE_RATING so the instructor sees it on the feedback page and can resolve it.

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

function toView(row: { score: number; comment: string; chaptersCompleted: number; updatedAt: Date }): CourseScoreView {
  return {
    score: row.score,
    comment: row.comment,
    chaptersCompleted: row.chaptersCompleted,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function loadCourseScoreView(courseId: string, userId: string): Promise<CourseScoreView | null> {
  const row = await prisma.courseScore.findUnique({
    where: { courseId_userId: { courseId, userId } },
    select: { score: true, comment: true, chaptersCompleted: true, updatedAt: true },
  });
  return row ? toView(row) : null;
}

export async function getMyCourseScore(user: SessionUser, courseSlug: string): Promise<CourseScoreView | null> {
  const course = await prisma.course.findUnique({ where: { slug: courseSlug }, select: { id: true } });
  if (!course) throw new NotFoundError("Course not found");
  return loadCourseScoreView(course.id, user.id);
}

export async function saveCourseScore(
  user: SessionUser,
  courseSlug: string,
  input: CourseScoreInput,
): Promise<CourseScoreView> {
  const course = await prisma.course.findUnique({ where: { slug: courseSlug }, select: { id: true, mentorId: true } });
  if (!course) throw new NotFoundError("Course not found");
  // The instructor scoring their own course would only skew the ranking.
  if (isCourseInstructor(user.id, course)) {
    throw new ForbiddenError("You teach this course, so it is not scored by you.");
  }
  const enrollment = await prisma.enrollment.findUnique({
    where: { courseId_userId: { courseId: course.id, userId: user.id } },
    select: { chaptersCompleted: true },
  });
  if (!enrollment || enrollment.chaptersCompleted < COURSE_SCORE_AFTER_CHAPTERS) {
    throw new ForbiddenError(`Finish ${COURSE_SCORE_AFTER_CHAPTERS} chapters before scoring this course.`);
  }

  const comment = input.comment.trim();
  const saved = await prisma.$transaction(async (tx) => {
    const existing = await tx.courseScore.findUnique({
      where: { courseId_userId: { courseId: course.id, userId: user.id } },
      select: { helpThreadId: true, score: true, comment: true },
    });
    const changed = !existing || existing.score !== input.score || existing.comment !== comment;

    let threadId = existing?.helpThreadId ?? null;
    if (threadId) {
      const first = await tx.helpMessage.findFirst({
        where: { threadId },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (first) await tx.helpMessage.update({ where: { id: first.id }, data: { body: comment } });
      // A changed score or comment is new information, so a resolved item comes back to the instructor.
      if (changed) {
        await tx.helpThread.update({
          where: { id: threadId },
          data: { status: "OPEN", resolvedAt: null, feedbackAt: new Date() },
        });
      }
    } else {
      const thread = await tx.helpThread.create({
        data: {
          courseId: course.id,
          menteeId: user.id,
          kind: "COURSE_RATING",
          feedbackScope: "COURSE",
          feedbackAt: new Date(),
          menteeLastReadAt: new Date(),
          messages: { create: { authorId: user.id, body: comment } },
        },
        select: { id: true },
      });
      threadId = thread.id;
    }

    return tx.courseScore.upsert({
      where: { courseId_userId: { courseId: course.id, userId: user.id } },
      create: {
        courseId: course.id,
        userId: user.id,
        score: input.score,
        comment,
        chaptersCompleted: enrollment.chaptersCompleted,
        helpThreadId: threadId,
      },
      update: {
        score: input.score,
        comment,
        chaptersCompleted: enrollment.chaptersCompleted,
        helpThreadId: threadId,
      },
      select: { score: true, comment: true, chaptersCompleted: true, updatedAt: true },
    });
  });
  return toView(saved);
}

/** Admin view: every course with how many learners scored it, the average and the spread. */
export async function loadCourseScoreRanking(): Promise<CourseScoreRanking> {
  const [courses, byScore, latest, enrolled, eligible] = await Promise.all([
    prisma.course.findMany({
      select: { id: true, slug: true, title: true, status: true, mentor: { select: { name: true, email: true } } },
      orderBy: { title: "asc" },
    }),
    prisma.courseScore.groupBy({ by: ["courseId", "score"], _count: { _all: true } }),
    prisma.courseScore.groupBy({ by: ["courseId"], _max: { updatedAt: true } }),
    prisma.enrollment.groupBy({ by: ["courseId"], _count: { _all: true } }),
    prisma.enrollment.groupBy({
      by: ["courseId"],
      where: { chaptersCompleted: { gte: COURSE_SCORE_AFTER_CHAPTERS } },
      _count: { _all: true },
    }),
  ]);

  const distributions = new Map<string, number[]>();
  for (const row of byScore) {
    const bins = distributions.get(row.courseId) ?? Array.from({ length: 10 }, () => 0);
    bins[row.score - 1] = (bins[row.score - 1] ?? 0) + row._count._all;
    distributions.set(row.courseId, bins);
  }
  const latestAt = new Map(latest.map((row) => [row.courseId, row._max.updatedAt]));
  const enrolledBy = new Map(enrolled.map((row) => [row.courseId, row._count._all]));
  const eligibleBy = new Map(eligible.map((row) => [row.courseId, row._count._all]));

  const rows = courses.map((course) => {
    const distribution = distributions.get(course.id) ?? Array.from({ length: 10 }, () => 0);
    const scoreCount = distribution.reduce((sum, n) => sum + n, 0);
    const total = distribution.reduce((sum, n, index) => sum + n * (index + 1), 0);
    const average = scoreCount > 0 ? total / scoreCount : null;
    return {
      courseId: course.id,
      slug: course.slug,
      title: course.title,
      status: course.status,
      instructorLabel: course.mentor.name ?? course.mentor.email,
      enrolled: enrolledBy.get(course.id) ?? 0,
      eligible: eligibleBy.get(course.id) ?? 0,
      scoreCount,
      average,
      distribution,
      latestAt: latestAt.get(course.id)?.toISOString() ?? null,
      readiness: courseReadiness(scoreCount, average),
    };
  });

  return {
    thresholds: { minScores: COURSE_READY_MIN_SCORES, minAverage: COURSE_READY_MIN_AVERAGE },
    rows,
    summary: {
      courses: rows.length,
      rated: rows.filter((row) => row.scoreCount > 0).length,
      notRated: rows.filter((row) => row.scoreCount === 0).length,
      ready: rows.filter((row) => row.readiness === "READY").length,
    },
  };
}
