import type {
  ChapterDiagnosticsRow,
  CourseDiagnosticsView,
  DiagnosticsDailyPoint,
  DiagnosticsSuggestion,
  HardestBlockRow,
} from "../../shared/api/teach-diagnostics.js";
import type { BlockType } from "../../shared/domain/enums.js";
import { resolveCourseFamily } from "../../shared/lib/course-tracks.js";
import { prisma } from "../../db/prisma.js";
import type { SessionUser } from "../../types/auth.js";
import { NotFoundError } from "../../utils/errors.js";
import { readReleaseContent, variantForRelease } from "../courses/releases.js";
import { CONFIRMED_ENROLLMENT_WHERE } from "../enrollment/lifecycle.js";
import { requireCourseBySlug } from "./access.js";

const HARDEST_BLOCKS_LIMIT = 20;
const STRUGGLING_THRESHOLD = 40;
const SUGGESTIONS_LIMIT = 5;
const TREND_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

function buildEmptyTrend(nowMs: number): DiagnosticsDailyPoint[] {
  const days: DiagnosticsDailyPoint[] = [];
  for (let i = TREND_DAYS - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * DAY_MS);
    days.push({
      date: d.toISOString().slice(0, 10),
      studyMinutes: 0,
      activeLearners: 0,
      submissions: 0,
      failedSubmissions: 0,
    });
  }
  return days;
}

function computeChapterStruggleScore(input: {
  startedCount: number;
  dropOffCount: number;
  attemptsCount: number;
  failedCount: number;
  retryCount: number;
  openHelpThreads: number;
  lessonReports: number;
  avgLearnerRating: number | null;
}): number {
  const {
    startedCount,
    dropOffCount,
    attemptsCount,
    failedCount,
    retryCount,
    openHelpThreads,
    lessonReports,
    avgLearnerRating,
  } = input;
  if (
    startedCount === 0 &&
    attemptsCount === 0 &&
    openHelpThreads === 0 &&
    lessonReports === 0 &&
    avgLearnerRating === null
  ) {
    return 0;
  }

  const dropOffRate = startedCount > 0 ? (dropOffCount / startedCount) * 100 : 0;
  const failRate = attemptsCount > 0 ? (failedCount / attemptsCount) * 100 : 0;
  const retryRate = attemptsCount > 0 ? (retryCount / attemptsCount) * 100 : 0;
  const helpPenalty = Math.min(20, openHelpThreads * 8 + lessonReports * 6);
  const ratingPenalty = avgLearnerRating !== null && avgLearnerRating < 7 ? (7 - avgLearnerRating) * 5 : 0;

  return Math.min(
    100,
    Math.round(dropOffRate * 0.35 + failRate * 0.3 + retryRate * 0.15 + helpPenalty + ratingPenalty),
  );
}

function computeBlockStruggleScore(input: {
  attempts: number;
  failRate: number;
  retryRate: number;
  openHelpThreads: number;
}): number {
  const { attempts, failRate, retryRate, openHelpThreads } = input;
  if (attempts === 0 && openHelpThreads === 0) return 0;

  const helpPenalty = Math.min(20, openHelpThreads * 10);
  return Math.min(100, Math.round(failRate * 0.55 + retryRate * 0.3 + helpPenalty));
}

function buildSuggestions(input: {
  courseId: string;
  courseSlug: string;
  chapters: ChapterDiagnosticsRow[];
  totalOpenHelpThreads: number;
}): DiagnosticsSuggestion[] {
  const { courseId, courseSlug, chapters, totalOpenHelpThreads } = input;
  const suggestions: DiagnosticsSuggestion[] = [];

  const struggling = [...chapters]
    .filter((c) => c.struggleScore >= STRUGGLING_THRESHOLD)
    .sort((a, b) => b.struggleScore - a.struggleScore);

  for (const ch of struggling.slice(0, 3)) {
    const reasons: string[] = [];
    if (ch.dropOffCount > 0 && ch.startedCount > 0) {
      const dropPct = Math.round((ch.dropOffCount / ch.startedCount) * 100);
      reasons.push(`${dropPct}% dropped off`);
    }
    if (ch.failedCount > 0 && ch.attemptsCount > 0) {
      const failPct = Math.round((ch.failedCount / ch.attemptsCount) * 100);
      reasons.push(`${failPct}% failed attempts`);
    }
    if (ch.lessonReports > 0) {
      reasons.push(`${ch.lessonReports} lesson ${ch.lessonReports === 1 ? "report" : "reports"}`);
    } else if (ch.openHelpThreads > 0) {
      reasons.push(`${ch.openHelpThreads} open help ${ch.openHelpThreads === 1 ? "thread" : "threads"}`);
    }
    if (ch.avgLearnerRating !== null && ch.avgLearnerRating < 7) {
      reasons.push(`rated ${ch.avgLearnerRating}/10`);
    }

    suggestions.push({
      id: `fix-${ch.chapterId}`,
      priority: ch.struggleScore >= 60 ? "high" : "medium",
      title: `Review and clarify "${ch.chapterTitle}"`,
      reason: reasons.length > 0 ? reasons.join(", ") : `High struggle score (${ch.struggleScore}/100)`,
      actionLabel: "Edit chapter",
      actionHref: `/courses/${courseSlug}/edit`,
    });
  }

  const totalPendingReviews = chapters.reduce((sum, c) => sum + c.pendingReviews, 0);
  if (totalPendingReviews > 0) {
    suggestions.push({
      id: "grade-pending-reviews",
      priority: totalPendingReviews >= 5 ? "high" : "medium",
      title: `Grade ${totalPendingReviews} waiting ${totalPendingReviews === 1 ? "submission" : "submissions"}`,
      reason: "Learners are waiting for instructor feedback on open questions",
      actionLabel: "Open review queue",
      actionHref: `/review?courseId=${courseId}`,
    });
  }

  if (totalOpenHelpThreads > 0) {
    suggestions.push({
      id: "answer-help-threads",
      priority: totalOpenHelpThreads >= 3 ? "high" : "medium",
      title: `Reply to ${totalOpenHelpThreads} open help ${totalOpenHelpThreads === 1 ? "request" : "requests"}`,
      reason: "Unanswered questions or lesson reports are blocking learner progress",
      actionLabel: "Open help inbox",
      actionHref: "/help",
    });
  }

  return suggestions.slice(0, SUGGESTIONS_LIMIT);
}

export async function loadCourseDiagnostics(
  user: SessionUser,
  courseSlug: string,
  classId?: string,
): Promise<CourseDiagnosticsView> {
  const owned = await requireCourseBySlug(user, courseSlug);

  const [course, classLinks] = await Promise.all([
    prisma.course.findUniqueOrThrow({
      where: { id: owned.id },
      select: {
        activeReleaseId: true,
        familySlug: true,
        variantFamily: true,
        modules: {
          where: { archivedAt: null },
          orderBy: { order: "asc" },
          select: {
            id: true,
            title: true,
            chapters: {
              where: { archivedAt: null },
              orderBy: { order: "asc" },
              select: { id: true, title: true },
            },
          },
        },
      },
    }),
    prisma.teachingClassCourse.findMany({
      where: { courseId: owned.id, class: { archivedAt: null } },
      select: {
        class: {
          select: {
            id: true,
            name: true,
            _count: { select: { members: true } },
          },
        },
      },
      orderBy: { class: { name: "asc" } },
    }),
  ]);

  const classes = classLinks.map((link) => ({
    id: link.class.id,
    name: link.class.name,
    memberCount: link.class._count.members,
  }));

  let classMemberUserIds: string[] | null = null;
  if (classId) {
    const classExists = classes.some((c) => c.id === classId);
    if (!classExists) {
      throw new NotFoundError("Class not found for this course.");
    }
    const members = await prisma.teachingClassMember.findMany({
      where: { classId },
      select: { userId: true },
    });
    classMemberUserIds = members.map((m) => m.userId);
  }

  const release = course.activeReleaseId
    ? await prisma.courseRelease.findUnique({ where: { id: course.activeReleaseId } })
    : null;
  const releaseModules = release
    ? readReleaseContent(release.content).variants[
        variantForRelease(resolveCourseFamily(course.familySlug, course.variantFamily), null)
      ]
    : null;
  const modules =
    releaseModules?.map((m) => ({
      id: m.id,
      title: m.title,
      chapters: m.chapters.map((c) => ({ id: c.id, title: c.title })),
    })) ?? course.modules;

  const flatChapters = modules.flatMap((m) =>
    m.chapters.map((c) => ({
      chapterId: c.id,
      chapterTitle: c.title,
      moduleId: m.id,
      moduleTitle: m.title,
    })),
  );
  const courseChapterIds = flatChapters.map((c) => c.chapterId);
  const chapterMetaMap = new Map(flatChapters.map((c) => [c.chapterId, c]));

  const enrollments = await prisma.enrollment.findMany({
    where: {
      courseId: owned.id,
      ...CONFIRMED_ENROLLMENT_WHERE,
      ...(classMemberUserIds !== null ? { userId: { in: classMemberUserIds } } : {}),
    },
    select: { id: true },
  });
  const enrollmentIds = enrollments.map((e) => e.id);

  if (courseChapterIds.length === 0 || enrollmentIds.length === 0) {
    return {
      course: { id: owned.id, slug: owned.slug, title: owned.title },
      classes,
      selectedClassId: classId ?? null,
      enrolledCount: enrollmentIds.length,
      summary: {
        totalChapters: flatChapters.length,
        avgCompletionRate: 0,
        avgStudySeconds: 0,
        totalStudySeconds: 0,
        totalOpenHelpThreads: 0,
        strugglingChaptersCount: 0,
      },
      dailyTrend: buildEmptyTrend(Date.now()),
      chapters: flatChapters.map((c, index) => ({
        ...c,
        order: index + 1,
        startedCount: 0,
        completedCount: 0,
        dropOffCount: 0,
        completionRate: 0,
        avgStudySeconds: 0,
        avgScorePercent: null,
        attemptsCount: 0,
        failedCount: 0,
        retryCount: 0,
        openHelpThreads: 0,
        totalHelpThreads: 0,
        lessonReports: 0,
        pendingReviews: 0,
        avgLearnerRating: null,
        struggleScore: 0,
      })),
      hardestBlocks: [],
      suggestions: [],
    };
  }

  const nowMs = Date.now();
  const trendStart = new Date(nowMs - (TREND_DAYS - 1) * DAY_MS);
  trendStart.setUTCHours(0, 0, 0, 0);

  const [progressRows, blocks, responses, helpThreads, chapterScores, dailyActivities] = await Promise.all([
    prisma.chapterProgress.findMany({
      where: {
        enrollmentId: { in: enrollmentIds },
        chapterId: { in: courseChapterIds },
      },
      select: {
        chapterId: true,
        status: true,
        score: true,
        maxScore: true,
        timeSpentSeconds: true,
        startedAt: true,
      },
    }),
    prisma.block.findMany({
      where: {
        chapterId: { in: courseChapterIds },
        archivedAt: null,
      },
      select: { id: true, chapterId: true, type: true },
    }),
    prisma.response.findMany({
      where: {
        enrollmentId: { in: enrollmentIds },
        status: { not: "DRAFT" },
        block: { chapterId: { in: courseChapterIds }, archivedAt: null },
      },
      select: {
        blockId: true,
        userId: true,
        attempt: true,
        status: true,
        isCorrect: true,
        score: true,
        maxScore: true,
        submittedAt: true,
        block: { select: { chapterId: true } },
      },
    }),
    prisma.helpThread.findMany({
      where: {
        courseId: owned.id,
        ...(classMemberUserIds !== null ? { menteeId: { in: classMemberUserIds } } : {}),
      },
      select: { chapterId: true, blockId: true, status: true, kind: true },
    }),
    prisma.chapterScore.findMany({
      where: {
        courseId: owned.id,
        chapterId: { in: courseChapterIds },
        ...(classMemberUserIds !== null ? { userId: { in: classMemberUserIds } } : {}),
      },
      select: { chapterId: true, score: true },
    }),
    prisma.dailyActivity.findMany({
      where: {
        enrollmentId: { in: enrollmentIds },
        date: { gte: trendStart },
      },
      select: { enrollmentId: true, date: true, activeSeconds: true },
    }),
  ]);

  const progressAgg = new Map<
    string,
    {
      started: number;
      completed: number;
      studySecondsSum: number;
      studySamples: number;
      scorePercentSum: number;
      scoreSamples: number;
    }
  >();

  for (const row of progressRows) {
    let agg = progressAgg.get(row.chapterId);
    if (!agg) {
      agg = { started: 0, completed: 0, studySecondsSum: 0, studySamples: 0, scorePercentSum: 0, scoreSamples: 0 };
      progressAgg.set(row.chapterId, agg);
    }
    const hasStarted = row.status !== "NOT_STARTED" || row.startedAt !== null;
    if (hasStarted) agg.started += 1;
    if (row.status === "COMPLETED") agg.completed += 1;
    if (hasStarted || row.timeSpentSeconds > 0) {
      agg.studySecondsSum += row.timeSpentSeconds;
      agg.studySamples += 1;
    }
    if (row.maxScore > 0) {
      agg.scorePercentSum += (row.score / row.maxScore) * 100;
      agg.scoreSamples += 1;
    }
  }

  const chapterHelpAgg = new Map<string, { open: number; total: number; lessonReports: number }>();
  const blockHelpOpen = new Map<string, number>();

  for (const thread of helpThreads) {
    if (thread.chapterId) {
      const curr = chapterHelpAgg.get(thread.chapterId) ?? { open: 0, total: 0, lessonReports: 0 };
      curr.total += 1;
      if (thread.status === "OPEN") curr.open += 1;
      if (thread.kind === "LESSON_REPORT") curr.lessonReports += 1;
      chapterHelpAgg.set(thread.chapterId, curr);
    }
    if (thread.blockId && thread.status === "OPEN") {
      blockHelpOpen.set(thread.blockId, (blockHelpOpen.get(thread.blockId) ?? 0) + 1);
    }
  }

  const chapterScoreAgg = new Map<string, { sum: number; count: number }>();
  for (const cs of chapterScores) {
    const curr = chapterScoreAgg.get(cs.chapterId) ?? { sum: 0, count: 0 };
    curr.sum += cs.score;
    curr.count += 1;
    chapterScoreAgg.set(cs.chapterId, curr);
  }

  const chapterResponseAgg = new Map<
    string,
    { attempts: number; failed: number; retries: number; pendingReviews: number }
  >();
  const blockResponseAgg = new Map<
    string,
    {
      learners: Set<string>;
      attempts: number;
      failed: number;
      retries: number;
      pendingReviews: number;
      scorePercentSum: number;
      scoreSamples: number;
    }
  >();

  for (const r of responses) {
    const isFailed = r.isCorrect === false || r.status === "NEEDS_REVISION";
    const isRetry = r.attempt > 1;
    const isPending = r.status === "PENDING_REVIEW";

    const cAgg = chapterResponseAgg.get(r.block.chapterId) ?? {
      attempts: 0,
      failed: 0,
      retries: 0,
      pendingReviews: 0,
    };
    cAgg.attempts += 1;
    if (isFailed) cAgg.failed += 1;
    if (isRetry) cAgg.retries += 1;
    if (isPending) cAgg.pendingReviews += 1;
    chapterResponseAgg.set(r.block.chapterId, cAgg);

    let bAgg = blockResponseAgg.get(r.blockId);
    if (!bAgg) {
      bAgg = {
        learners: new Set<string>(),
        attempts: 0,
        failed: 0,
        retries: 0,
        pendingReviews: 0,
        scorePercentSum: 0,
        scoreSamples: 0,
      };
      blockResponseAgg.set(r.blockId, bAgg);
    }
    bAgg.learners.add(r.userId);
    bAgg.attempts += 1;
    if (isFailed) bAgg.failed += 1;
    if (isRetry) bAgg.retries += 1;
    if (isPending) bAgg.pendingReviews += 1;
    if (r.maxScore !== null && r.maxScore > 0 && r.score !== null) {
      bAgg.scorePercentSum += (r.score / r.maxScore) * 100;
      bAgg.scoreSamples += 1;
    }
  }

  const chapters: ChapterDiagnosticsRow[] = flatChapters.map((c, index) => {
    const p = progressAgg.get(c.chapterId);
    const resp = chapterResponseAgg.get(c.chapterId);
    const help = chapterHelpAgg.get(c.chapterId);
    const rating = chapterScoreAgg.get(c.chapterId);

    const startedCount = p?.started ?? 0;
    const completedCount = p?.completed ?? 0;
    const dropOffCount = Math.max(0, startedCount - completedCount);
    const completionRate = startedCount > 0 ? Math.round((completedCount / startedCount) * 100) : 0;
    const avgStudySeconds = p && p.studySamples > 0 ? Math.round(p.studySecondsSum / p.studySamples) : 0;
    const avgScorePercent = p && p.scoreSamples > 0 ? Math.round(p.scorePercentSum / p.scoreSamples) : null;

    const attemptsCount = resp?.attempts ?? 0;
    const failedCount = resp?.failed ?? 0;
    const retryCount = resp?.retries ?? 0;
    const pendingReviews = resp?.pendingReviews ?? 0;
    const openHelpThreads = help?.open ?? 0;
    const totalHelpThreads = help?.total ?? 0;
    const lessonReports = help?.lessonReports ?? 0;
    const avgLearnerRating = rating && rating.count > 0 ? Math.round((rating.sum / rating.count) * 10) / 10 : null;

    const struggleScore = computeChapterStruggleScore({
      startedCount,
      dropOffCount,
      attemptsCount,
      failedCount,
      retryCount,
      openHelpThreads,
      lessonReports,
      avgLearnerRating,
    });

    return {
      ...c,
      order: index + 1,
      startedCount,
      completedCount,
      dropOffCount,
      completionRate,
      avgStudySeconds,
      avgScorePercent,
      attemptsCount,
      failedCount,
      retryCount,
      openHelpThreads,
      totalHelpThreads,
      lessonReports,
      pendingReviews,
      avgLearnerRating,
      struggleScore,
    };
  });

  const hardestBlocks: HardestBlockRow[] = blocks
    .map((block) => {
      const bAgg = blockResponseAgg.get(block.id);
      const openHelpThreads = blockHelpOpen.get(block.id) ?? 0;
      const attempts = bAgg?.attempts ?? 0;
      if (attempts === 0 && openHelpThreads === 0) return null;

      const failedAttempts = bAgg?.failed ?? 0;
      const retryAttempts = bAgg?.retries ?? 0;
      const failRate = attempts > 0 ? Math.round((failedAttempts / attempts) * 100) : 0;
      const retryRate = attempts > 0 ? Math.round((retryAttempts / attempts) * 100) : 0;
      const avgScorePercent =
        bAgg && bAgg.scoreSamples > 0 ? Math.round(bAgg.scorePercentSum / bAgg.scoreSamples) : null;
      const chapterMeta = chapterMetaMap.get(block.chapterId);

      return {
        blockId: block.id,
        chapterId: block.chapterId,
        chapterTitle: chapterMeta?.chapterTitle ?? "Unknown chapter",
        moduleTitle: chapterMeta?.moduleTitle ?? "Unknown module",
        type: block.type as BlockType,
        attempts,
        uniqueLearners: bAgg?.learners.size ?? 0,
        failedAttempts,
        retryAttempts,
        failRate,
        retryRate,
        avgScorePercent,
        pendingReviews: bAgg?.pendingReviews ?? 0,
        openHelpThreads,
        struggleScore: computeBlockStruggleScore({ attempts, failRate, retryRate, openHelpThreads }),
      } satisfies HardestBlockRow;
    })
    .filter((row): row is HardestBlockRow => row !== null)
    .sort((a, b) => {
      if (b.struggleScore !== a.struggleScore) return b.struggleScore - a.struggleScore;
      if (b.failedAttempts !== a.failedAttempts) return b.failedAttempts - a.failedAttempts;
      return b.attempts - a.attempts;
    })
    .slice(0, HARDEST_BLOCKS_LIMIT);

  const dailyTrend = buildEmptyTrend(nowMs);
  const trendMap = new Map(dailyTrend.map((d) => [d.date, d]));
  const trendActiveEnrollments = new Map<string, Set<string>>();
  const trendSeconds = new Map<string, number>();

  for (const act of dailyActivities) {
    const key = act.date.toISOString().slice(0, 10);
    if (!trendMap.has(key)) continue;
    trendSeconds.set(key, (trendSeconds.get(key) ?? 0) + act.activeSeconds);
    if (act.activeSeconds > 0) {
      let set = trendActiveEnrollments.get(key);
      if (!set) {
        set = new Set<string>();
        trendActiveEnrollments.set(key, set);
      }
      set.add(act.enrollmentId);
    }
  }

  for (const r of responses) {
    const key = r.submittedAt.toISOString().slice(0, 10);
    const point = trendMap.get(key);
    if (point) {
      point.submissions += 1;
      if (r.isCorrect === false || r.status === "NEEDS_REVISION") {
        point.failedSubmissions += 1;
      }
    }
  }

  for (const point of dailyTrend) {
    point.studyMinutes = Math.round((trendSeconds.get(point.date) ?? 0) / 60);
    point.activeLearners = trendActiveEnrollments.get(point.date)?.size ?? 0;
  }

  const totalStudySeconds = progressRows.reduce((sum, row) => sum + row.timeSpentSeconds, 0);

  const activeChapters = chapters.filter((c) => c.startedCount > 0);
  const avgCompletionRate =
    activeChapters.length > 0
      ? Math.round(activeChapters.reduce((sum, c) => sum + c.completionRate, 0) / activeChapters.length)
      : 0;
  const avgStudySeconds =
    activeChapters.length > 0
      ? Math.round(activeChapters.reduce((sum, c) => sum + c.avgStudySeconds, 0) / activeChapters.length)
      : 0;
  const totalOpenHelpThreads = helpThreads.filter((t) => t.status === "OPEN").length;

  return {
    course: { id: owned.id, slug: owned.slug, title: owned.title },
    classes,
    selectedClassId: classId ?? null,
    enrolledCount: enrollmentIds.length,
    summary: {
      totalChapters: chapters.length,
      avgCompletionRate,
      avgStudySeconds,
      totalStudySeconds,
      totalOpenHelpThreads,
      strugglingChaptersCount: chapters.filter((c) => c.struggleScore >= STRUGGLING_THRESHOLD).length,
    },
    dailyTrend,
    chapters,
    hardestBlocks,
    suggestions: buildSuggestions({
      courseId: owned.id,
      courseSlug: owned.slug,
      chapters,
      totalOpenHelpThreads,
    }),
  };
}
