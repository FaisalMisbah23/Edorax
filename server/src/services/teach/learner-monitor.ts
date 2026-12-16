import type {
  LearnerDeadlineItem,
  LearnerDeadlineStatus,
  LearnerEnrollmentHealth,
  LearnerFailedCapstone,
  LearnerMonitorView,
  LearnerTimelineEvent,
  LearnerWeakBlock,
  LearnerWeakChapter,
} from "../../shared/api/teach-learner-monitor.js";
import type { BlockType, ProgressStatus, ResponseStatus } from "../../shared/domain/enums.js";
import { resolveCourseFamily } from "../../shared/lib/course-tracks.js";
import { prisma } from "../../db/prisma.js";
import type { SessionUser } from "../../types/auth.js";
import { NotFoundError } from "../../utils/errors.js";
import { applyModuleVersions, readModuleVersionChoices, readReleaseContent, variantForRelease, type ReleaseContent } from "../courses/releases.js";
import { CONFIRMED_ENROLLMENT_WHERE } from "../enrollment/lifecycle.js";
import { utcDateOnly } from "../progress/heartbeat.js";
import { mentoredCoursesWhere } from "./access.js";
import { average } from "./helpers.js";
import { ROSTER_COURSE_SELECT, loadRosterRows, toRosterCourse } from "./roster.js";

// Cross-course diagnostic detail for one learner, strictly scoped to courses the caller teaches
// (and classes the caller is allowed to run). Returns 404 when the learner has no confirmed
// enrollment in any course taught by this instructor, leaking nothing about other courses.

const STUDY_DAYS = 14;
const NUDGE_QUIET_MS = 24 * 60 * 60 * 1000;
const DUE_SOON_MS = 3 * 24 * 60 * 60 * 1000;
const WEAK_SCORE_THRESHOLD = 75;
const MAX_WEAK_CHAPTERS = 8;
const MAX_WEAK_BLOCKS = 10;
const MAX_FAILED_CAPSTONES = 8;
const MAX_TIMELINE_EVENTS = 25;
const RESPONSE_SCAN_LIMIT = 200;
const SESSION_SCAN_LIMIT = 25;
const CAPSTONE_SCAN_LIMIT = 40;

type ModuleShape = { id: string; title: string; chapterIds: string[] };

const percent = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 100) : null);

function formatBlockTypeLabel(type: BlockType): string {
  return type
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatMinutesLabel(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, seconds)}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
}

function deadlineStatus(args: {
  dueAt: Date;
  finished: boolean;
  finishedAtMs: number | null;
  nowMs: number;
}): LearnerDeadlineStatus {
  const dueMs = args.dueAt.getTime();
  if (args.finished) {
    return args.finishedAtMs !== null && args.finishedAtMs > dueMs ? "completed_late" : "completed_on_time";
  }
  if (args.nowMs > dueMs) return "overdue";
  if (dueMs - args.nowMs <= DUE_SOON_MS) return "due_soon";
  return "upcoming";
}

function deadlineSortRank(status: LearnerDeadlineStatus): number {
  switch (status) {
    case "overdue":
      return 0;
    case "due_soon":
      return 1;
    case "upcoming":
      return 2;
    case "completed_late":
      return 3;
    case "completed_on_time":
      return 4;
  }
}

export async function loadLearnerMonitor(
  user: SessionUser,
  learnerId: string,
  nowDate = new Date(),
): Promise<LearnerMonitorView> {
  const nowMs = nowDate.getTime();

  const courses = await prisma.course.findMany({
    where: {
      AND: [
        mentoredCoursesWhere(user),
        { enrollments: { some: { AND: [CONFIRMED_ENROLLMENT_WHERE, { userId: learnerId }] } } },
      ],
    },
    orderBy: { title: "asc" },
    select: {
      ...ROSTER_COURSE_SELECT,
      modules: {
        where: { archivedAt: null },
        orderBy: { order: "asc" },
        select: {
          id: true,
          title: true,
          chapters: {
            where: { archivedAt: null, publishedAt: { not: null } },
            orderBy: { order: "asc" },
            select: { id: true },
          },
        },
      },
    },
  });

  if (courses.length === 0) throw new NotFoundError("Learner not found");

  const rosterCourses = courses.map(toRosterCourse);
  const rosterRows = await loadRosterRows(rosterCourses, { learnerId, withCourse: true, now: nowMs });
  if (rosterRows.length === 0) throw new NotFoundError("Learner not found");

  rosterRows.sort((a, b) => (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? ""));

  const courseIds = courses.map((course) => course.id);
  const courseById = new Map(courses.map((course) => [course.id, course]));
  const enrollmentIds = rosterRows.map((row) => row.id);
  const rosterByEnrollmentId = new Map(rosterRows.map((row) => [row.id, row]));

  const today = utcDateOnly(nowDate);
  const since = new Date(today);
  since.setUTCDate(since.getUTCDate() - (STUDY_DAYS - 1));

  const [
    enrollmentMetaRows,
    dailyRows,
    chapterProgressRows,
    responseRows,
    capstoneRows,
    studySessionRows,
    classRows,
  ] = await Promise.all([
    prisma.enrollment.findMany({
      where: { id: { in: enrollmentIds } },
      select: { id: true, courseId: true, releaseId: true, variantSlug: true, moduleVersions: true },
    }),
    prisma.dailyActivity.findMany({
      where: { enrollmentId: { in: enrollmentIds }, date: { gte: since, lte: today } },
      select: { date: true, activeSeconds: true },
    }),
    prisma.chapterProgress.findMany({
      where: { enrollmentId: { in: enrollmentIds } },
      select: {
        id: true,
        enrollmentId: true,
        chapterId: true,
        status: true,
        score: true,
        maxScore: true,
        timeSpentSeconds: true,
        startedAt: true,
        completedAt: true,
        chapter: { select: { id: true, title: true, courseId: true } },
      },
    }),
    prisma.response.findMany({
      where: { enrollmentId: { in: enrollmentIds }, status: { not: "DRAFT" } },
      orderBy: { submittedAt: "desc" },
      take: RESPONSE_SCAN_LIMIT,
      select: {
        id: true,
        enrollmentId: true,
        blockId: true,
        attempt: true,
        status: true,
        score: true,
        maxScore: true,
        isCorrect: true,
        submittedAt: true,
        block: {
          select: {
            id: true,
            type: true,
            chapter: { select: { id: true, title: true, courseId: true } },
          },
        },
      },
    }),
    prisma.capstoneCheck.findMany({
      where: { enrollmentId: { in: enrollmentIds }, userId: learnerId },
      orderBy: { createdAt: "desc" },
      take: CAPSTONE_SCAN_LIMIT,
      select: {
        id: true,
        enrollmentId: true,
        blockId: true,
        attempt: true,
        status: true,
        percent: true,
        completed: true,
        error: true,
        createdAt: true,
        finishedAt: true,
        block: {
          select: {
            id: true,
            chapter: { select: { id: true, title: true, courseId: true } },
          },
        },
      },
    }),
    prisma.studySession.findMany({
      where: { enrollmentId: { in: enrollmentIds } },
      orderBy: { startedAt: "desc" },
      take: SESSION_SCAN_LIMIT,
      select: {
        id: true,
        enrollmentId: true,
        status: true,
        startedAt: true,
        endedAt: true,
        activeSeconds: true,
        chapter: { select: { id: true, title: true, courseId: true } },
      },
    }),
    prisma.teachingClass.findMany({
      where: {
        archivedAt: null,
        members: { some: { userId: learnerId } },
        courses: { some: { courseId: { in: courseIds } } },
        // Same class visibility boundary as classes/classes.ts (`requireOwnClass`).
        OR: [
          { organizationId: null, teacherId: user.id },
          { organization: { members: { some: { userId: user.id, role: "ADMIN" } } } },
          { teacherId: user.id, organization: { members: { some: { userId: user.id } } } },
        ],
      },
      select: {
        id: true,
        name: true,
        dueDates: {
          where: { module: { courseId: { in: courseIds }, archivedAt: null } },
          orderBy: { dueAt: "asc" },
          select: {
            id: true,
            moduleId: true,
            dueAt: true,
            module: { select: { id: true, title: true, courseId: true } },
          },
        },
      },
    }),
  ]);

  // 1. 14-day study series (UTC days)
  const dayKeys = Array.from({ length: STUDY_DAYS }, (_, index) => {
    const day = new Date(since);
    day.setUTCDate(since.getUTCDate() + index);
    return day.toISOString().slice(0, 10);
  });
  const secondsByDay = new Map<string, number>();
  for (const row of dailyRows) {
    const key = row.date.toISOString().slice(0, 10);
    secondsByDay.set(key, (secondsByDay.get(key) ?? 0) + row.activeSeconds);
  }
  const studyDays = dayKeys.map((day) => ({ day, activeSeconds: secondsByDay.get(day) ?? 0 }));
  const totalStudy14d = studyDays.reduce((sum, item) => sum + item.activeSeconds, 0);
  const activeDays14d = studyDays.filter((item) => item.activeSeconds > 0).length;
  const maxDaySeconds = Math.max(1, ...studyDays.map((item) => item.activeSeconds));

  // 2. Weak chapters (lowest-scoring chapters with graded points)
  const weakChapters: LearnerWeakChapter[] = chapterProgressRows
    .flatMap((row) => {
      if (row.maxScore <= 0) return [];
      const scorePercent = percent(row.score, row.maxScore);
      if (scorePercent === null || scorePercent >= WEAK_SCORE_THRESHOLD) return [];
      const roster = rosterByEnrollmentId.get(row.enrollmentId);
      const course = courseById.get(row.chapter.courseId);
      if (!roster || !course) return [];
      return [{
        kind: "chapter" as const,
        enrollmentId: row.enrollmentId,
        courseId: course.id,
        courseSlug: course.slug,
        courseTitle: course.title,
        chapterId: row.chapter.id,
        chapterTitle: row.chapter.title,
        status: row.status as ProgressStatus,
        score: row.score,
        maxScore: row.maxScore,
        scorePercent,
        timeSpentSeconds: row.timeSpentSeconds,
        evaluationHref: roster.evaluationHref,
      }];
    })
    .sort((a, b) => (a.scorePercent ?? 100) - (b.scorePercent ?? 100) || b.timeSpentSeconds - a.timeSpentSeconds)
    .slice(0, MAX_WEAK_CHAPTERS);

  // 3. Weak blocks (needs revision, wrong latest answer, low score, or repeated unresolved retries)
  const responsesByBlock = new Map<string, typeof responseRows>();
  for (const row of responseRows) {
    const key = `${row.enrollmentId}:${row.blockId}`;
    const existing = responsesByBlock.get(key);
    if (existing) existing.push(row);
    else responsesByBlock.set(key, [row]);
  }

  const weakBlocks: LearnerWeakBlock[] = [];
  for (const rows of responsesByBlock.values()) {
    const latest = rows[0]!; // responseRows are ordered by submittedAt desc
    const attempts = Math.max(rows.length, ...rows.map((item) => item.attempt));
    const latestPercent =
      latest.score !== null && latest.maxScore !== null && latest.maxScore > 0
        ? percent(latest.score, latest.maxScore)
        : null;

    const isWeak =
      latest.status === "NEEDS_REVISION" ||
      latest.isCorrect === false ||
      (latestPercent !== null && latestPercent < WEAK_SCORE_THRESHOLD) ||
      (attempts >= 2 && latest.isCorrect !== true);

    if (!isWeak) continue;

    const roster = rosterByEnrollmentId.get(latest.enrollmentId);
    const course = courseById.get(latest.block.chapter.courseId);
    if (!roster || !course) continue;

    weakBlocks.push({
      kind: "block",
      enrollmentId: latest.enrollmentId,
      courseId: course.id,
      courseSlug: course.slug,
      courseTitle: course.title,
      chapterId: latest.block.chapter.id,
      chapterTitle: latest.block.chapter.title,
      blockId: latest.block.id,
      blockType: latest.block.type as BlockType,
      attempts,
      latestStatus: latest.status as ResponseStatus,
      isCorrect: latest.isCorrect,
      score: latest.score,
      maxScore: latest.maxScore,
      lastSubmittedAt: latest.submittedAt.toISOString(),
      evaluationHref: roster.evaluationHref,
    });
  }

  const blockSeverity = (item: LearnerWeakBlock): number => {
    if (item.latestStatus === "NEEDS_REVISION") return 0;
    if (item.isCorrect === false) return 1;
    if (item.score !== null && item.maxScore !== null && item.maxScore > 0 && item.score / item.maxScore < 0.75) return 2;
    return 3;
  };
  weakBlocks.sort(
    (a, b) =>
      blockSeverity(a) - blockSeverity(b) ||
      b.attempts - a.attempts ||
      b.lastSubmittedAt.localeCompare(a.lastSubmittedAt),
  );
  const topWeakBlocks = weakBlocks.slice(0, MAX_WEAK_BLOCKS);

  // 4. Failed / incomplete capstone checks (latest per capstone block unless already passed)
  const capstonesByBlock = new Map<string, typeof capstoneRows>();
  for (const row of capstoneRows) {
    const key = `${row.enrollmentId}:${row.blockId}`;
    const existing = capstonesByBlock.get(key);
    if (existing) existing.push(row);
    else capstonesByBlock.set(key, [row]);
  }

  const failedCapstones: LearnerFailedCapstone[] = [];
  for (const rows of capstonesByBlock.values()) {
    const hasPassed = rows.some((row) => row.completed === true);
    if (hasPassed) continue;
    const latestFailure = rows.find(
      (row) =>
        row.status === "FAILED" ||
        row.completed === false ||
        (row.status === "DONE" && row.percent !== null && row.percent < WEAK_SCORE_THRESHOLD),
    );
    if (!latestFailure) continue;
    const roster = rosterByEnrollmentId.get(latestFailure.enrollmentId);
    const course = courseById.get(latestFailure.block.chapter.courseId);
    if (!roster || !course) continue;

    failedCapstones.push({
      kind: "capstone",
      checkId: latestFailure.id,
      enrollmentId: latestFailure.enrollmentId,
      courseId: course.id,
      courseSlug: course.slug,
      courseTitle: course.title,
      chapterId: latestFailure.block.chapter.id,
      chapterTitle: latestFailure.block.chapter.title,
      blockId: latestFailure.block.id,
      attempt: latestFailure.attempt,
      status: latestFailure.status,
      percent: latestFailure.percent,
      completed: latestFailure.completed,
      error: latestFailure.error,
      createdAt: latestFailure.createdAt.toISOString(),
      evaluationHref: roster.evaluationHref,
    });
  }
  failedCapstones.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const topFailedCapstones = failedCapstones.slice(0, MAX_FAILED_CAPSTONES);

  // 5. Class module deadlines (release-aware, matching classes/gradebook.ts)
  const hasDueDates = classRows.some((cls) => cls.dueDates.length > 0);
  const deadlines: LearnerDeadlineItem[] = [];
  if (hasDueDates) {
    const enrollmentByCourseId = new Map(enrollmentMetaRows.map((row) => [row.courseId, row]));
    const releaseIds = [
      ...new Set(
        [
          ...courses.map((course) => course.activeReleaseId),
          ...enrollmentMetaRows.map((row) => row.releaseId),
        ].filter((id): id is string => Boolean(id)),
      ),
    ];
    const releases = releaseIds.length
      ? await prisma.courseRelease.findMany({ where: { id: { in: releaseIds } }, select: { id: true, content: true } })
      : [];
    const releaseContentById = new Map<string, ReleaseContent>(
      releases.map((release) => [release.id, readReleaseContent(release.content)]),
    );

    const progressByEnrollmentAndChapter = new Map<string, (typeof chapterProgressRows)[number]>();
    for (const progress of chapterProgressRows) {
      progressByEnrollmentAndChapter.set(`${progress.enrollmentId}:${progress.chapterId}`, progress);
    }

    const moduleShapesByCourseId = new Map<string, Map<string, ModuleShape>>();
    for (const course of courses) {
      const enrollmentMeta = enrollmentByCourseId.get(course.id);
      const live: ModuleShape[] = course.modules.map((mod) => ({
        id: mod.id,
        title: mod.title,
        chapterIds: mod.chapters.map((chapter) => chapter.id),
      }));
      const content = releaseContentById.get(enrollmentMeta?.releaseId ?? course.activeReleaseId ?? "");
      const family = resolveCourseFamily(course.familySlug, course.variantFamily);
      const variantModules = content?.variants?.[variantForRelease(family, enrollmentMeta?.variantSlug ?? null)] ?? content?.variants?.default;
      const effective = variantModules
        ? applyModuleVersions(variantModules, readModuleVersionChoices(enrollmentMeta?.moduleVersions ?? null)).map((mod) => ({
            id: mod.id,
            title: mod.title,
            chapterIds: mod.chapters.map((chapter) => chapter.id),
          }))
        : live;
      const shapeMap = new Map<string, ModuleShape>();
      for (const mod of live) shapeMap.set(mod.id, mod);
      for (const mod of effective) shapeMap.set(mod.id, mod);
      moduleShapesByCourseId.set(course.id, shapeMap);
    }

    for (const cls of classRows) {
      for (const due of cls.dueDates) {
        const course = courseById.get(due.module.courseId);
        const enrollmentMeta = enrollmentByCourseId.get(due.module.courseId);
        if (!course || !enrollmentMeta) continue;
        const shape = moduleShapesByCourseId.get(course.id)?.get(due.moduleId);
        const chapterIds = shape?.chapterIds ?? [];
        const progressRows = chapterIds.flatMap((chapterId) => {
          const hit = progressByEnrollmentAndChapter.get(`${enrollmentMeta.id}:${chapterId}`);
          return hit ? [hit] : [];
        });
        const completed = progressRows.filter((item) => item.status === "COMPLETED");
        const finished = chapterIds.length > 0 && completed.length === chapterIds.length;
        const completedTimes = completed
          .map((item) => item.completedAt?.getTime() ?? null)
          .filter((value): value is number => value !== null);
        const finishedAtMs = finished && completedTimes.length > 0 ? Math.max(...completedTimes) : null;

        deadlines.push({
          id: due.id,
          classId: cls.id,
          className: cls.name,
          courseId: course.id,
          courseSlug: course.slug,
          courseTitle: course.title,
          moduleId: due.moduleId,
          moduleTitle: shape?.title ?? due.module.title,
          dueAt: due.dueAt.toISOString(),
          status: deadlineStatus({ dueAt: due.dueAt, finished, finishedAtMs, nowMs }),
          completedChapters: completed.length,
          totalChapters: chapterIds.length,
          completedAt: finishedAtMs !== null ? new Date(finishedAtMs).toISOString() : null,
        });
      }
    }

    deadlines.sort(
      (a, b) =>
        deadlineSortRank(a.status) - deadlineSortRank(b.status) ||
        a.dueAt.localeCompare(b.dueAt),
    );
  }

  // 6. Recent activity timeline
  const timelineEvents: LearnerTimelineEvent[] = [];

  for (const session of studySessionRows) {
    const roster = rosterByEnrollmentId.get(session.enrollmentId);
    const course = courseById.get(session.chapter.courseId);
    if (!roster || !course) continue;
    const occurredAt = (session.endedAt ?? session.startedAt).toISOString();
    timelineEvents.push({
      id: `session:${session.id}`,
      kind: "study_session",
      occurredAt,
      courseId: course.id,
      courseSlug: course.slug,
      courseTitle: course.title,
      chapterTitle: session.chapter.title,
      title: `Studied ${session.chapter.title}`,
      detail: `${formatMinutesLabel(session.activeSeconds)} active${session.status === "RUNNING" ? " (in progress)" : ""}`,
      tone: "default",
      evaluationHref: roster.evaluationHref,
    });
  }

  for (const progress of chapterProgressRows) {
    const roster = rosterByEnrollmentId.get(progress.enrollmentId);
    const course = courseById.get(progress.chapter.courseId);
    if (!roster || !course) continue;
    if (progress.completedAt) {
      const scorePct = percent(progress.score, progress.maxScore);
      timelineEvents.push({
        id: `chapter-done:${progress.id}`,
        kind: "chapter_completed",
        occurredAt: progress.completedAt.toISOString(),
        courseId: course.id,
        courseSlug: course.slug,
        courseTitle: course.title,
        chapterTitle: progress.chapter.title,
        title: `Completed ${progress.chapter.title}`,
        detail: scorePct !== null ? `Score ${progress.score}/${progress.maxScore} (${scorePct}%)` : null,
        tone: scorePct !== null && scorePct < WEAK_SCORE_THRESHOLD ? "warning" : "positive",
        evaluationHref: roster.evaluationHref,
      });
    } else if (progress.startedAt) {
      timelineEvents.push({
        id: `chapter-start:${progress.id}`,
        kind: "chapter_started",
        occurredAt: progress.startedAt.toISOString(),
        courseId: course.id,
        courseSlug: course.slug,
        courseTitle: course.title,
        chapterTitle: progress.chapter.title,
        title: `Started ${progress.chapter.title}`,
        detail: progress.timeSpentSeconds > 0 ? `${formatMinutesLabel(progress.timeSpentSeconds)} spent` : null,
        tone: "default",
        evaluationHref: roster.evaluationHref,
      });
    }
  }

  for (const response of responseRows.slice(0, 15)) {
    const roster = rosterByEnrollmentId.get(response.enrollmentId);
    const course = courseById.get(response.block.chapter.courseId);
    if (!roster || !course) continue;
    const blockLabel = formatBlockTypeLabel(response.block.type as BlockType);
    let detail: string | null = `Attempt ${response.attempt}`;
    let tone: LearnerTimelineEvent["tone"] = "default";
    if (response.status === "NEEDS_REVISION") {
      detail = `Attempt ${response.attempt} · Needs revision`;
      tone = "warning";
    } else if (response.isCorrect === false) {
      detail = `Attempt ${response.attempt} · Incorrect`;
      tone = "danger";
    } else if (response.isCorrect === true) {
      detail = `Attempt ${response.attempt} · Correct`;
      tone = "positive";
    } else if (response.status === "PENDING_REVIEW") {
      detail = `Attempt ${response.attempt} · Pending review`;
      tone = "warning";
    }
    timelineEvents.push({
      id: `response:${response.id}`,
      kind: "response_submitted",
      occurredAt: response.submittedAt.toISOString(),
      courseId: course.id,
      courseSlug: course.slug,
      courseTitle: course.title,
      chapterTitle: response.block.chapter.title,
      title: `Submitted ${blockLabel} in ${response.block.chapter.title}`,
      detail,
      tone,
      evaluationHref: roster.evaluationHref,
    });
  }

  for (const check of capstoneRows.slice(0, 10)) {
    const roster = rosterByEnrollmentId.get(check.enrollmentId);
    const course = courseById.get(check.block.chapter.courseId);
    if (!roster || !course) continue;
    const occurredAt = (check.finishedAt ?? check.createdAt).toISOString();
    const passed = check.completed === true;
    const failed = check.status === "FAILED" || check.completed === false;
    timelineEvents.push({
      id: `capstone:${check.id}`,
      kind: "capstone_check",
      occurredAt,
      courseId: course.id,
      courseSlug: course.slug,
      courseTitle: course.title,
      chapterTitle: check.block.chapter.title,
      title: `Capstone check #${check.attempt} (${check.block.chapter.title})`,
      detail: check.percent !== null ? `${check.percent}% · ${check.status}` : check.error ?? check.status,
      tone: passed ? "positive" : failed ? "danger" : "default",
      evaluationHref: roster.evaluationHref,
    });
  }

  timelineEvents.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const recentTimeline = timelineEvents.slice(0, MAX_TIMELINE_EVENTS);

  // 7. Enrollment health list
  const enrollments: LearnerEnrollmentHealth[] = rosterRows.map((row) => {
    const course = row.course ?? courseById.get(row.id);
    const nudgedRecently = row.lastNudgedAt !== null && nowMs - new Date(row.lastNudgedAt).getTime() < NUDGE_QUIET_MS;
    const canNudge = Boolean(row.email) && row.status !== "COMPLETED" && !nudgedRecently;
    return {
      enrollmentId: row.id,
      courseId: course?.id ?? "",
      courseSlug: course?.slug ?? "",
      courseTitle: course?.title ?? "Course",
      status: row.status,
      progressState: row.progressState,
      percentComplete: row.percentComplete,
      chaptersCompleted: row.chaptersCompleted,
      chapterCount: row.chapterCount,
      score: row.score,
      maxScore: row.maxScore,
      scorePercent: percent(row.score, row.maxScore),
      studySeconds: row.studySeconds,
      pendingReviews: row.pendingReviews,
      openHelpRequests: row.openHelpRequests,
      currentChapter: row.currentChapter,
      lastActiveAt: row.lastActiveAt,
      lastActiveLabel: row.lastActiveLabel,
      lastNudgedAt: row.lastNudgedAt,
      nudgedRecently,
      canNudge,
      activityState: row.activityState,
      attention: row.attention,
      evaluationHref: row.evaluationHref,
    };
  });

  const scoredEnrollments = enrollments
    .map((item) => item.scorePercent)
    .filter((value): value is number => value !== null);

  const primary = rosterRows[0]!;
  const overdueDeadlines = deadlines.filter((item) => item.status === "overdue").length;
  const upcomingDeadlines = deadlines.filter((item) => item.status === "due_soon" || item.status === "upcoming").length;

  return {
    learner: {
      id: primary.userId,
      name: primary.name,
      email: primary.email,
      image: primary.image,
    },
    summary: {
      courseCount: enrollments.length,
      averageProgress: average(enrollments.map((item) => item.percentComplete)),
      averageScorePercent: scoredEnrollments.length > 0 ? average(scoredEnrollments) : null,
      studySeconds14d: totalStudy14d,
      activeDays14d,
      overdueDeadlines,
      upcomingDeadlines,
      weakAreasCount: weakChapters.length + topWeakBlocks.length + topFailedCapstones.length,
    },
    studySeries: {
      days: studyDays,
      totalSeconds: totalStudy14d,
      maxDaySeconds,
    },
    enrollments,
    weakAreas: {
      chapters: weakChapters,
      blocks: topWeakBlocks,
      capstones: topFailedCapstones,
    },
    deadlines,
    timeline: recentTimeline,
  };
}
