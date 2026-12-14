import type { CourseOverviewRow, CourseOverviewWeakChapter, CoursesOverviewView } from "../../shared/api/teach.js";
import {
  CHAPTER_ATTENTION_BELOW,
  COURSE_READY_MIN_AVERAGE,
  COURSE_READY_MIN_SCORES,
  courseReadiness,
} from "../../shared/api/course-scores.js";
import { prisma } from "../../db/prisma.js";
import type { SessionUser } from "../../types/auth.js";
import { CONFIRMED_ENROLLMENT_WHERE } from "../enrollment/lifecycle.js";
import { mentoredCoursesWhere } from "./access.js";

// One row per course the instructor teaches: learners, activity, completions, certificates and
// the private 1 to 10 scores (the same numbers as each course's Learner scores tab), with its
// weakest chapters. Every number is a grouped count or average, so it stays one round of queries
// however many learners there are.

const DAY_MS = 24 * 60 * 60 * 1000;
const WEAKEST = 3;

const round1 = (value: number | null | undefined) => (value == null ? null : Math.round(value * 10) / 10);

export async function loadCoursesOverview(user: SessionUser): Promise<CoursesOverviewView> {
  const courses = await prisma.course.findMany({
    where: mentoredCoursesWhere(user, "SUBMISSION_EVALUATOR"),
    orderBy: { title: "asc" },
    select: { id: true, slug: true, title: true, status: true },
  });
  const ids = courses.map((course) => course.id);
  const empty: CoursesOverviewView = {
    courses: [],
    totals: { enrolled: 0, active: 0, completions: 0, certificates: 0, courseScoreAverage: null, courseScoreCount: 0 },
    thresholds: { attentionBelow: CHAPTER_ATTENTION_BELOW, readyMinScores: COURSE_READY_MIN_SCORES, readyMinAverage: COURSE_READY_MIN_AVERAGE },
  };
  if (ids.length === 0) return empty;

  const enrolledWhere = { AND: [CONFIRMED_ENROLLMENT_WHERE, { courseId: { in: ids } }, { userId: { not: null } }] };
  const since = new Date(Date.now() - 7 * DAY_MS);
  const [enrolled, active, completed, certificates, courseScores, chapterAverages, anchorRows, firstRows, questions] = await Promise.all([
    prisma.enrollment.groupBy({ by: ["courseId"], where: enrolledWhere, _count: { _all: true }, _avg: { percentComplete: true }, _sum: { pendingReviews: true } }),
    prisma.enrollment.groupBy({ by: ["courseId"], where: { AND: [enrolledWhere, { lastActiveAt: { gte: since } }] }, _count: { _all: true } }),
    prisma.enrollment.groupBy({ by: ["courseId"], where: { AND: [enrolledWhere, { status: "COMPLETED" }] }, _count: { _all: true } }),
    prisma.certificate.groupBy({ by: ["courseId"], where: { courseId: { in: ids } }, _count: { _all: true } }),
    prisma.courseScore.groupBy({ by: ["courseId"], where: { courseId: { in: ids } }, _count: { _all: true }, _avg: { score: true } }),
    prisma.chapterScore.groupBy({ by: ["courseId"], where: { courseId: { in: ids } }, _count: { _all: true }, _avg: { score: true } }),
    // A pair score counts for both chapters of the pair, as on the Learner scores tab.
    prisma.chapterScore.groupBy({ by: ["courseId", "chapterId"], where: { courseId: { in: ids } }, _count: { _all: true }, _sum: { score: true } }),
    prisma.chapterScore.groupBy({ by: ["courseId", "firstChapterId"], where: { courseId: { in: ids }, firstChapterId: { not: null } }, _count: { _all: true }, _sum: { score: true } }),
    prisma.helpThread.groupBy({ by: ["courseId"], where: { courseId: { in: ids }, status: "OPEN", kind: { in: ["QUESTION", "LESSON_REPORT"] } }, _count: { _all: true } }),
  ]);

  const byCourse = <T extends { courseId: string }>(rows: T[]) => new Map(rows.map((row) => [row.courseId, row]));
  const enrolledBy = byCourse(enrolled);
  const activeBy = byCourse(active);
  const completedBy = byCourse(completed);
  const certificatesBy = byCourse(certificates);
  const courseScoreBy = byCourse(courseScores);
  const chapterScoreBy = byCourse(chapterAverages);
  const questionsBy = byCourse(questions);

  // Per chapter: summed score and count across both sides of each pair.
  const chapterTotals = new Map<string, { courseId: string; chapterId: string; sum: number; count: number }>();
  const add = (courseId: string, chapterId: string | null, sum: number | null, count: number) => {
    if (!chapterId) return;
    const key = `${courseId}:${chapterId}`;
    const current = chapterTotals.get(key) ?? { courseId, chapterId, sum: 0, count: 0 };
    current.sum += sum ?? 0;
    current.count += count;
    chapterTotals.set(key, current);
  };
  for (const row of anchorRows) add(row.courseId, row.chapterId, row._sum.score, row._count._all);
  for (const row of firstRows) add(row.courseId, row.firstChapterId, row._sum.score, row._count._all);
  const chapterIds = [...new Set([...chapterTotals.values()].map((row) => row.chapterId))];
  const titles = new Map(
    chapterIds.length
      ? (await prisma.chapter.findMany({ where: { id: { in: chapterIds } }, select: { id: true, title: true } })).map((row) => [row.id, row.title])
      : [],
  );
  const weakestBy = new Map<string, CourseOverviewWeakChapter[]>();
  for (const row of chapterTotals.values()) {
    const list = weakestBy.get(row.courseId) ?? [];
    list.push({ chapterId: row.chapterId, title: titles.get(row.chapterId) ?? "Chapter", average: round1(row.sum / row.count)!, count: row.count });
    weakestBy.set(row.courseId, list);
  }

  const rows: CourseOverviewRow[] = courses.map((course) => {
    const enrolment = enrolledBy.get(course.id);
    const courseScore = courseScoreBy.get(course.id);
    const chapterScore = chapterScoreBy.get(course.id);
    const scoreCount = courseScore?._count._all ?? 0;
    const scoreAverage = round1(courseScore?._avg.score);
    const slug = encodeURIComponent(course.slug);
    return {
      id: course.id,
      slug: course.slug,
      title: course.title,
      status: course.status,
      enrolled: enrolment?._count._all ?? 0,
      active: activeBy.get(course.id)?._count._all ?? 0,
      completions: completedBy.get(course.id)?._count._all ?? 0,
      certificates: certificatesBy.get(course.id)?._count._all ?? 0,
      averagePercent: Math.round(enrolment?._avg.percentComplete ?? 0),
      pendingReviews: enrolment?._sum.pendingReviews ?? 0,
      openQuestions: questionsBy.get(course.id)?._count._all ?? 0,
      courseScore: { average: scoreAverage, count: scoreCount },
      chapterScore: { average: round1(chapterScore?._avg.score), count: chapterScore?._count._all ?? 0 },
      readiness: courseReadiness(scoreCount, scoreAverage),
      weakestChapters: (weakestBy.get(course.id) ?? []).sort((a, b) => a.average - b.average || b.count - a.count).slice(0, WEAKEST),
      links: { learners: `/courses/${slug}/mentees`, scores: `/courses/${slug}/scores`, reports: `/courses/${slug}/reports` },
    };
  });

  const scoreSum = courseScores.reduce((sum, row) => sum + (row._avg.score ?? 0) * row._count._all, 0);
  const scoreCount = courseScores.reduce((sum, row) => sum + row._count._all, 0);
  return {
    courses: rows,
    totals: {
      enrolled: rows.reduce((sum, row) => sum + row.enrolled, 0),
      active: rows.reduce((sum, row) => sum + row.active, 0),
      completions: rows.reduce((sum, row) => sum + row.completions, 0),
      certificates: rows.reduce((sum, row) => sum + row.certificates, 0),
      courseScoreAverage: scoreCount ? round1(scoreSum / scoreCount) : null,
      courseScoreCount: scoreCount,
    },
    thresholds: empty.thresholds,
  };
}
