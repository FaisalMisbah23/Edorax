import { prisma } from "../../db/prisma.js";
import { NotFoundError } from "../../utils/errors.js";
import type { AuthenticatedOrganization } from "../../types/auth.js";
import { releaseForEnrollment } from "../courses/releases.js";

type ChapterProgressRow = {
  chapterId: string;
  status: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
  blocksCompleted: number;
  blocksTotal: number;
  score: number;
  maxScore: number;
  timeSpentSeconds: number;
  startedAt: Date | null;
  completedAt: Date | null;
};

function iso(value: Date | null) {
  return value?.toISOString() ?? null;
}

/**
 * The author's stable name for a module or chapter. A pinned release carries it as `key`, the
 * live course as `contentKey`. An organisation stores this, not the id or position, so adding a
 * module later does not move what it points at.
 */
export function contentKeyOf(item: { key?: string | null; contentKey?: string | null }): string | null {
  return item.key ?? item.contentKey ?? null;
}

function chapterStatus(progress: ChapterProgressRow | undefined) {
  return progress?.status ?? "NOT_STARTED";
}

function chapterProgressPercent(progress: ChapterProgressRow | undefined) {
  if (!progress) return 0;
  if (progress.status === "COMPLETED") return 100;
  return progress.blocksTotal > 0
    ? Math.round((100 * progress.blocksCompleted) / progress.blocksTotal)
    : 0;
}

/** Course and chapter progress for one organization learner, in the organization API shape. */
export async function getLearnerProgress(
  org: AuthenticatedOrganization,
  input: { courseId: string; learnerEmail: string }
) {
  const { courseId } = input;
  const learnerEmail = input.learnerEmail.trim().toLowerCase();

  const enrollment = await prisma.enrollment.findFirst({
    where: {
      organizationId: org.id,
      courseId,
      OR: [{ learnerProfile: { email: learnerEmail } }, { user: { email: learnerEmail } }],
    },
    select: {
      id: true,
      lifecycle: true,
      status: true,
      percentComplete: true,
      totalScore: true,
      maxScore: true,
      pendingReviews: true,
      startedAt: true,
      lastActiveAt: true,
      completedAt: true,
      releaseId: true,
      variantSlug: true,
      moduleVersions: true,
      course: {
        select: {
          id: true,
          slug: true,
          title: true,
          familySlug: true,
          modules: {
            where: { archivedAt: null },
            orderBy: { order: "asc" },
            select: {
              id: true,
              contentKey: true,
              title: true,
              order: true,
              chapters: {
                where: { archivedAt: null, publishedAt: { not: null } },
                orderBy: { order: "asc" },
                select: { id: true, contentKey: true, title: true, order: true },
              },
            },
          },
          chapters: {
            where: { moduleId: null, archivedAt: null, publishedAt: { not: null } },
            orderBy: { order: "asc" },
            select: { id: true, contentKey: true, title: true, order: true },
          },
        },
      },
      chapterProgress: {
        select: {
          chapterId: true,
          status: true,
          blocksCompleted: true,
          blocksTotal: true,
          score: true,
          maxScore: true,
          timeSpentSeconds: true,
          startedAt: true,
          completedAt: true,
        },
      },
    },
  });
  if (!enrollment) throw new NotFoundError("Enrollment not found");

  const pinnedRelease = await releaseForEnrollment(
    enrollment.course.id,
    { releaseId: enrollment.releaseId, variantSlug: enrollment.variantSlug, moduleVersions: enrollment.moduleVersions },
    enrollment.course.familySlug
  );
  const moduleSource = pinnedRelease?.modules ?? enrollment.course.modules;
  const progressByChapter = new Map<string, ChapterProgressRow>(
    enrollment.chapterProgress.map((progress) => [progress.chapterId, progress])
  );

  const makeChapterReport = (
    chapter: { id: string; title: string; order: number; key?: string | null; contentKey?: string | null },
    module: { id: string; title: string; key?: string | null; contentKey?: string | null } | null
  ) => {
    const progress = progressByChapter.get(chapter.id);
    const status = chapterStatus(progress);
    return {
      id: chapter.id,
      key: contentKeyOf(chapter),
      title: chapter.title,
      order: chapter.order,
      module_id: module?.id ?? null,
      module_key: module ? contentKeyOf(module) : null,
      module_title: module?.title ?? null,
      status,
      completed: status === "COMPLETED",
      progress_percent: chapterProgressPercent(progress),
      blocks_completed: progress?.blocksCompleted ?? 0,
      blocks_total: progress?.blocksTotal ?? 0,
      score: progress?.score ?? 0,
      max_score: progress?.maxScore ?? 0,
      time_spent_seconds: progress?.timeSpentSeconds ?? 0,
      started_at: iso(progress?.startedAt ?? null),
      completed_at: iso(progress?.completedAt ?? null),
    };
  };

  const modules = moduleSource.map((module) => {
    const moduleChapters = module.chapters.map((chapter) => makeChapterReport(chapter, module));
    const completedChapters = moduleChapters.filter((chapter) => chapter.completed).length;
    const progressPercent = moduleChapters.length
      ? Math.round(moduleChapters.reduce((sum, chapter) => sum + chapter.progress_percent, 0) / moduleChapters.length)
      : 0;
    const status = moduleChapters.length > 0 && completedChapters === moduleChapters.length
      ? "COMPLETED"
      : moduleChapters.some((chapter) => chapter.status !== "NOT_STARTED")
        ? "IN_PROGRESS"
        : "NOT_STARTED";
    return {
      id: module.id,
      key: contentKeyOf(module),
      title: module.title,
      order: module.order,
      status,
      progress_percent: progressPercent,
      completed_chapters: completedChapters,
      total_chapters: moduleChapters.length,
      time_spent_seconds: moduleChapters.reduce((sum, chapter) => sum + chapter.time_spent_seconds, 0),
      chapters: moduleChapters,
    };
  });
  const unassignedChapters = pinnedRelease
    ? []
    : enrollment.course.chapters.map((chapter) => makeChapterReport(chapter, null));
  const flatChapters = [...modules.flatMap((module) => module.chapters), ...unassignedChapters];
  const inProgressChapter = flatChapters.find((chapter) => chapter.status === "IN_PROGRESS");
  const currentChapter = inProgressChapter ?? flatChapters.find((chapter) => !chapter.completed);
  const completedChapters = flatChapters.filter((chapter) => chapter.completed).length;
  const totalStudySeconds = flatChapters.reduce((sum, chapter) => sum + chapter.time_spent_seconds, 0);
  const completed = enrollment.lifecycle === "COMPLETED" || enrollment.status === "COMPLETED";
  const overallProgress = enrollment.percentComplete;

  return {
    enrollment_id: enrollment.id,
    course_id: courseId,
    course_slug: enrollment.course.slug,
    course_title: enrollment.course.title,
    learner_email: learnerEmail,
    lifecycle: enrollment.lifecycle,
    enrollment_status: enrollment.status,
    status: completed ? "COMPLETED" : overallProgress > 0 ? "IN_PROGRESS" : "NOT_STARTED",
    overall_progress: overallProgress,
    completed_lessons: completedChapters,
    total_lessons: flatChapters.length,
    completed_chapters: completedChapters,
    total_chapters: flatChapters.length,
    total_modules: modules.length,
    total_score: enrollment.totalScore,
    max_score: enrollment.maxScore,
    pending_reviews: enrollment.pendingReviews,
    time_spent_seconds: totalStudySeconds,
    started_at: iso(enrollment.startedAt),
    last_active_at: iso(enrollment.lastActiveAt),
    completed_at: iso(enrollment.completedAt),
    current_chapter: currentChapter
      ? {
          id: currentChapter.id,
          title: currentChapter.title,
          module_id: currentChapter.module_id,
          module_title: currentChapter.module_title,
          status: currentChapter.status,
          progress: currentChapter.progress_percent,
        }
      : null,
    modules,
    unassigned_chapters: unassignedChapters,
    completed,
    report_generated_at: new Date().toISOString(),
  };
}

/*
 * ── Day by day ───────────────────────────────────────────────────────────────
 *
 * `getLearnerProgress` answers "where are they now". A partner showing a
 * mentor what somebody did this week needs "what happened on each day", which
 * is a different question and cannot be derived from a snapshot: a chapter
 * finished on Tuesday and one finished on Friday look identical in a total.
 *
 * Three tables already hold it, so nothing new is recorded for this:
 *   DailyActivity    how long they were active, per enrollment per UTC day
 *   ChapterProgress  completedAt, score and time per chapter
 *   StudySession     which chapter each sitting was spent on
 *
 * Days with nothing are left OUT rather than returned as zeroes. A missing day
 * is a day they did not show up, and that is the signal a mentor is reading.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** The UTC day, as DailyActivity stores it. Every other date here is bucketed to match. */
const dayKey = (date: Date) => date.toISOString().slice(0, 10);

export type DailyProgressDay = {
  date: string;
  active_seconds: number;
  chapters_completed: {
    id: string;
    title: string;
    module_title: string | null;
    score: number;
    max_score: number;
    time_spent_seconds: number;
    completed_at: string | null;
  }[];
  chapters_worked_on: { id: string; title: string; module_title: string | null; active_seconds: number }[];
};

type ChapterRef = { id: string; title: string; module: { title: string } | null };

/**
 * Three lists of rows into one list of days.
 *
 * Pure on purpose: the bucketing is the part worth testing — which day a
 * completion lands on, that repeat sittings at one chapter add up instead of
 * repeating, and that a day nobody showed up is absent rather than a row of
 * zeroes — and none of that needs a database to be sure of.
 */
export function assembleDailyProgress(input: {
  activity: { date: Date; activeSeconds: number }[];
  completed: {
    score: number;
    maxScore: number;
    timeSpentSeconds: number;
    completedAt: Date | null;
    chapter: ChapterRef;
  }[];
  sessions: { chapterId: string; startedAt: Date; activeSeconds: number; chapter: ChapterRef }[];
}): DailyProgressDay[] {
  const byDay = new Map<string, DailyProgressDay>();
  const dayFor = (key: string): DailyProgressDay => {
    const existing = byDay.get(key);
    if (existing) return existing;
    const fresh: DailyProgressDay = {
      date: key,
      active_seconds: 0,
      chapters_completed: [],
      chapters_worked_on: [],
    };
    byDay.set(key, fresh);
    return fresh;
  };

  for (const row of input.activity) {
    dayFor(dayKey(row.date)).active_seconds = row.activeSeconds;
  }

  for (const row of input.completed) {
    if (!row.completedAt) continue;
    dayFor(dayKey(row.completedAt)).chapters_completed.push({
      id: row.chapter.id,
      title: row.chapter.title,
      module_title: row.chapter.module?.title ?? null,
      score: row.score,
      max_score: row.maxScore,
      time_spent_seconds: row.timeSpentSeconds,
      completed_at: iso(row.completedAt),
    });
  }

  // Sittings add up per chapter within a day: four ten-minute goes at one
  // chapter is one line saying forty minutes, not four lines saying ten.
  for (const row of input.sessions) {
    const day = dayFor(dayKey(row.startedAt));
    const already = day.chapters_worked_on.find((c) => c.id === row.chapterId);
    if (already) already.active_seconds += row.activeSeconds;
    else {
      day.chapters_worked_on.push({
        id: row.chapter.id,
        title: row.chapter.title,
        module_title: row.chapter.module?.title ?? null,
        active_seconds: row.activeSeconds,
      });
    }
  }

  return [...byDay.values()]
    .filter(
      (d) => d.active_seconds > 0 || d.chapters_completed.length > 0 || d.chapters_worked_on.length > 0
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * What one organization learner did on this course, day by day.
 *
 * Scoped to the calling organization's own enrollment, exactly as the snapshot
 * is: a partner can only ever read the learners it enrolled.
 */
export async function getLearnerDailyProgress(
  org: AuthenticatedOrganization,
  input: { courseId: string; learnerEmail: string; from?: string; to?: string }
) {
  const { courseId } = input;
  const learnerEmail = input.learnerEmail.trim().toLowerCase();

  const enrollment = await prisma.enrollment.findFirst({
    where: {
      organizationId: org.id,
      courseId,
      OR: [{ learnerProfile: { email: learnerEmail } }, { user: { email: learnerEmail } }],
    },
    select: {
      id: true,
      startedAt: true,
      course: { select: { id: true, title: true, slug: true } },
    },
  });
  if (!enrollment) throw new NotFoundError("Enrollment not found");

  // The window. Defaults to everything since they started, because a partner
  // syncing for the first time wants the whole history, not the last week.
  const to = input.to ? new Date(`${input.to}T23:59:59.999Z`) : new Date();
  const from = input.from
    ? new Date(`${input.from}T00:00:00.000Z`)
    : new Date((enrollment.startedAt ?? new Date(Date.now() - 90 * DAY_MS)).getTime());
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new NotFoundError("Invalid date range");
  }

  const [activity, completed, sessions] = await Promise.all([
    prisma.dailyActivity.findMany({
      where: { enrollmentId: enrollment.id, date: { gte: from, lte: to } },
      select: { date: true, activeSeconds: true },
      orderBy: { date: "asc" },
    }),
    prisma.chapterProgress.findMany({
      where: { enrollmentId: enrollment.id, completedAt: { gte: from, lte: to } },
      select: {
        chapterId: true,
        score: true,
        maxScore: true,
        timeSpentSeconds: true,
        completedAt: true,
        chapter: { select: { id: true, title: true, module: { select: { title: true } } } },
      },
    }),
    prisma.studySession.findMany({
      where: { enrollmentId: enrollment.id, startedAt: { gte: from, lte: to } },
      select: {
        chapterId: true,
        startedAt: true,
        activeSeconds: true,
        chapter: { select: { id: true, title: true, module: { select: { title: true } } } },
      },
    }),
  ]);

  const days = assembleDailyProgress({ activity, completed, sessions });

  return {
    enrollment_id: enrollment.id,
    course_id: enrollment.course.id,
    course_slug: enrollment.course.slug,
    course_title: enrollment.course.title,
    learner_email: learnerEmail,
    from: dayKey(from),
    to: dayKey(to),
    days,
  };
}
