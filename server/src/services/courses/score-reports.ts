import { prisma } from "../../db/prisma.js";
import { NotFoundError } from "../../utils/errors.js";
import type { SessionUser } from "../../types/auth.js";
import {
  CHAPTER_ATTENTION_BELOW,
  COURSE_READY_MIN_AVERAGE,
  COURSE_READY_MIN_SCORES,
  COURSE_SCORE_AFTER_CHAPTERS,
  chapterScoreTagLabel,
  courseReadiness,
  type CourseScoreReport,
  type CourseScoreReportChapter,
  type CourseScoreReportComment,
} from "../../shared/api/course-scores.js";
import { resolveCourseFamily } from "../../shared/lib/course-tracks.js";
import { readReleaseContent, variantForRelease } from "./releases.js";
import { requireCourseBySlug } from "../teach/access.js";

// What learners privately said about one course: the course score, the average per chapter (each
// pair score counts for both of its chapters) and the written reasons. Read by admins for any
// course and by instructors for their own courses.

const pad = (n: number) => String(n).padStart(2, "0");
const COMMENT_LIMIT = 150;

const emptyBins = () => Array.from({ length: 10 }, () => 0);
const averageOf = (bins: number[]) => {
  const count = bins.reduce((sum, n) => sum + n, 0);
  return count ? bins.reduce((sum, n, index) => sum + n * (index + 1), 0) / count : null;
};
const learnerLabel = (user: { name: string | null; email: string }) => user.name ?? user.email;

export async function loadCourseScoreReport(courseId: string): Promise<CourseScoreReport> {
  const exists = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
  if (!exists) throw new NotFoundError("Course not found");
  const [course, courseScores, chapterScores, enrolled, eligible] = await Promise.all([
    prisma.course.findUniqueOrThrow({
      where: { id: courseId },
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        activeReleaseId: true,
        familySlug: true,
        variantFamily: true,
        modules: {
          where: { archivedAt: null },
          orderBy: { order: "asc" },
          select: {
            title: true,
            order: true,
            chapters: {
              where: { archivedAt: null, publishedAt: { not: null } },
              orderBy: { order: "asc" },
              select: { id: true, title: true, order: true },
            },
          },
        },
      },
    }),
    prisma.courseScore.findMany({
      where: { courseId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        score: true,
        comment: true,
        createdAt: true,
        updatedAt: true,
        user: { select: { name: true, email: true } },
        helpThread: { select: { status: true } },
      },
    }),
    prisma.chapterScore.findMany({
      where: { courseId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        chapterId: true,
        firstChapterId: true,
        score: true,
        comment: true,
        tags: true,
        fromCourseScore: true,
        updatedAt: true,
        user: { select: { name: true, email: true } },
        helpThread: { select: { status: true } },
      },
    }),
    prisma.enrollment.count({ where: { courseId } }),
    prisma.enrollment.count({ where: { courseId, chaptersCompleted: { gte: COURSE_SCORE_AFTER_CHAPTERS } } }),
  ]);

  const distribution = emptyBins();
  for (const row of courseScores) distribution[row.score - 1] = (distribution[row.score - 1] ?? 0) + 1;
  const count = courseScores.length;
  const average = averageOf(distribution);

  // Each pair score counts for both chapters of the pair.
  const bins = new Map<string, number[]>();
  const tagCounts = new Map<string, Map<string, number>>();
  const titleById = new Map<string, string>();
  // List the chapters learners actually read: the active release's default lessons, as the teach
  // reports do. The live module rows can hold several stale copies of a lesson after updates.
  const release = course.activeReleaseId ? await prisma.courseRelease.findUnique({ where: { id: course.activeReleaseId } }) : null;
  const releaseModules = release
    ? readReleaseContent(release.content).variants[variantForRelease(resolveCourseFamily(course.familySlug, course.variantFamily), null)]
    : null;
  const listed: Array<{ title: string; order: number; chapters: Array<{ id: string; title: string; order: number }> }> =
    releaseModules?.map((mod) => ({
      title: mod.title,
      order: mod.order,
      chapters: mod.chapters.map((chapter) => ({ id: chapter.id, title: chapter.title, order: chapter.order })),
    })) ?? course.modules;
  for (const mod of listed) for (const chapter of mod.chapters) titleById.set(chapter.id, chapter.title);
  for (const row of chapterScores) {
    for (const id of [row.chapterId, row.firstChapterId]) {
      if (!id) continue;
      const chapterBins = bins.get(id) ?? emptyBins();
      chapterBins[row.score - 1] = (chapterBins[row.score - 1] ?? 0) + 1;
      bins.set(id, chapterBins);
      const tags = tagCounts.get(id) ?? new Map<string, number>();
      for (const tag of row.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
      tagCounts.set(id, tags);
    }
  }
  const toRow = (chapterId: string, title: string, label: string, moduleTitle: string | null): CourseScoreReportChapter => {
    const chapterBins = bins.get(chapterId) ?? emptyBins();
    return {
      chapterId,
      moduleTitle,
      title,
      label,
      count: chapterBins.reduce((sum, n) => sum + n, 0),
      average: averageOf(chapterBins),
      distribution: chapterBins,
      tags: [...(tagCounts.get(chapterId) ?? new Map<string, number>())]
        .map(([key, tagCount]) => ({ key, label: chapterScoreTagLabel(key), count: tagCount }))
        .sort((a, b) => b.count - a.count),
    };
  };
  const seen = new Set<string>();
  const chapters: CourseScoreReportChapter[] = listed.flatMap((mod) =>
    mod.chapters
      .filter((chapter) => !seen.has(chapter.id) && seen.add(chapter.id))
      .map((chapter) => toRow(chapter.id, chapter.title, `${pad(mod.order)}.${pad(chapter.order)}`, mod.title)),
  );

  // Lessons that were scored but are not in the default lessons now (another version or an old
  // release) are listed last so no score is hidden.
  const missing = [...bins.keys()].filter((id) => !titleById.has(id));
  if (missing.length) {
    for (const row of await prisma.chapter.findMany({ where: { id: { in: missing } }, select: { id: true, title: true } })) {
      titleById.set(row.id, row.title);
    }
  }
  for (const id of bins.keys()) {
    if (!seen.has(id)) chapters.push(toRow(id, titleById.get(id) ?? "Removed lesson", "–", "Other version"));
  }

  const comments: Array<CourseScoreReportComment & { sort: number }> = [
    ...courseScores
      .filter((row) => row.comment.trim())
      .map((row) => ({
        id: row.id,
        scope: "course" as const,
        score: row.score,
        comment: row.comment,
        tags: [],
        chapterTitles: [],
        learnerLabel: learnerLabel(row.user),
        createdAt: row.updatedAt.toISOString(),
        status: row.helpThread?.status ?? null,
        sort: row.updatedAt.getTime(),
      })),
    ...chapterScores
      // The first pair repeats the course score's words, which are already listed above.
      .filter((row) => !row.fromCourseScore && (row.comment.trim() || row.tags.length))
      .map((row) => ({
        id: row.id,
        scope: "chapters" as const,
        score: row.score,
        comment: row.comment,
        tags: row.tags.map(chapterScoreTagLabel),
        chapterTitles: [row.firstChapterId, row.chapterId]
          .filter((id): id is string => Boolean(id))
          .map((id) => titleById.get(id) ?? "Removed chapter"),
        learnerLabel: learnerLabel(row.user),
        createdAt: row.updatedAt.toISOString(),
        status: row.helpThread?.status ?? null,
        sort: row.updatedAt.getTime(),
      })),
  ]
    .sort((a, b) => b.sort - a.sort)
    .slice(0, COMMENT_LIMIT);

  return {
    course: { id: course.id, slug: course.slug, title: course.title, status: course.status },
    thresholds: { minScores: COURSE_READY_MIN_SCORES, minAverage: COURSE_READY_MIN_AVERAGE, attentionBelow: CHAPTER_ATTENTION_BELOW },
    summary: { count, average, distribution, readiness: courseReadiness(count, average), enrolled, eligible },
    chapters,
    comments: comments.map((item) => ({
      id: item.id,
      scope: item.scope,
      score: item.score,
      comment: item.comment,
      tags: item.tags,
      chapterTitles: item.chapterTitles,
      learnerLabel: item.learnerLabel,
      createdAt: item.createdAt,
      status: item.status,
    })),
  };
}

/** For an instructor: the same report, for a course they teach. */
export async function loadTeachCourseScoreReport(user: SessionUser, courseSlug: string): Promise<CourseScoreReport> {
  const course = await requireCourseBySlug(user, courseSlug, "SUBMISSION_EVALUATOR");
  return loadCourseScoreReport(course.id);
}
