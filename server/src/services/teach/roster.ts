import { Prisma, type EnrollStatus } from "../../generated/prisma/index.js";
import type { MenteeAttentionKind, MenteeRosterItem } from "../../shared/api/teach.js";
import { resolveCourseFamily, summarizeLearnerTrack } from "../../shared/lib/course-tracks.js";
import { helpUiCopy } from "../../shared/lib/help-ui-copy.js";
import { prisma } from "../../db/prisma.js";
import { applyModuleVersions, readModuleVersionChoices, readReleaseContent, variantForRelease } from "../courses/releases.js";
import { CONFIRMED_ENROLLMENT_WHERE } from "../enrollment/lifecycle.js";
import { activityState, formatLastActive, progressState } from "./helpers.js";
import { WAITING_ON_MENTOR_SELECT, isWaitingOnMentor } from "./help-waiting.js";

// Roster rows for one or many courses, built from small queries: the enrollment rows, then one
// aggregate per signal (study time, current chapter, long-running chapter, revision due, open
// questions) for just those enrollments. No per-chapter rows are loaded into memory, so a course
// with hundreds of learners stays quick.

export type RosterCourse = {
  id: string;
  slug: string;
  title: string;
  familySlug: string | null;
  variantFamily: Prisma.JsonValue;
  activeReleaseId: string | null;
  liveChapterCount: number;
};

export const ROSTER_COURSE_SELECT = {
  id: true,
  slug: true,
  title: true,
  familySlug: true,
  variantFamily: true,
  activeReleaseId: true,
  _count: { select: { chapters: { where: { archivedAt: null } } } },
} as const satisfies Prisma.CourseSelect;

export function toRosterCourse(row: {
  id: string;
  slug: string;
  title: string;
  familySlug: string | null;
  variantFamily: Prisma.JsonValue;
  activeReleaseId: string | null;
  _count: { chapters: number };
}): RosterCourse {
  return { ...row, liveChapterCount: row._count.chapters };
}

const STALLED_MIN_SECONDS = 7200;

export type RosterOptions = {
  learnerId?: string | null;
  /** Add `course` to every row (the all-courses list names each row's course). */
  withCourse?: boolean;
  now?: number;
};

/** Chapter count a learner sees for a release, variant and module versions. */
export async function chapterCounter(courses: RosterCourse[], releaseIds: string[]) {
  const ids = [...new Set([...courses.map((course) => course.activeReleaseId), ...releaseIds].filter((id): id is string => Boolean(id)))];
  const releases = ids.length ? await prisma.courseRelease.findMany({ where: { id: { in: ids } }, select: { id: true, content: true } }) : [];
  const byRelease = new Map(releases.map((release) => [release.id, readReleaseContent(release.content)]));
  return (course: RosterCourse, releaseId: string | null, variantSlug: string | null, moduleVersions: unknown = null) => {
    const content = byRelease.get(releaseId ?? course.activeReleaseId ?? "");
    const family = resolveCourseFamily(course.familySlug, course.variantFamily);
    const modules = content?.variants[variantForRelease(family, variantSlug)] ?? content?.variants.default;
    return modules
      ? applyModuleVersions(modules, readModuleVersionChoices(moduleVersions)).flatMap((module) => module.chapters).length
      : course.liveChapterCount;
  };
}

export async function loadRosterRows(courses: RosterCourse[], options: RosterOptions = {}): Promise<MenteeRosterItem[]> {
  if (courses.length === 0) return [];
  const now = options.now ?? Date.now();
  const courseById = new Map(courses.map((course) => [course.id, course]));

  const enrollments = await prisma.enrollment.findMany({
    where: {
      AND: [
        CONFIRMED_ENROLLMENT_WHERE,
        { courseId: { in: courses.map((course) => course.id) } },
        options.learnerId ? { userId: options.learnerId } : { userId: { not: null } },
      ],
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      courseId: true,
      userId: true,
      status: true,
      percentComplete: true,
      chaptersCompleted: true,
      totalScore: true,
      maxScore: true,
      pendingReviews: true,
      lastActiveAt: true,
      lastNudgeSentAt: true,
      variantSlug: true,
      releaseId: true,
      moduleVersions: true,
      specialisationSlug: true,
      user: { select: { name: true, email: true, image: true } },
    },
  });
  if (enrollments.length === 0) return [];
  const ids = enrollments.map((enrollment) => enrollment.id);

  const [studyRows, currentRows, inProgress, revisionRows, openThreads, countChapters] = await Promise.all([
    prisma.chapterProgress.groupBy({
      by: ["enrollmentId"],
      where: { enrollmentId: { in: ids }, status: { not: "NOT_STARTED" } },
      _sum: { timeSpentSeconds: true },
    }),
    // The chapter each learner started most recently.
    prisma.$queryRaw<Array<{ enrollmentId: string; title: string }>>`
      SELECT DISTINCT ON (cp."enrollmentId") cp."enrollmentId", c."title"
      FROM "ChapterProgress" cp JOIN "Chapter" c ON c."id" = cp."chapterId"
      WHERE cp."enrollmentId" IN (${joinIds(ids)}) AND cp."status" <> 'NOT_STARTED'
      ORDER BY cp."enrollmentId", cp."startedAt" DESC NULLS LAST`,
    prisma.chapterProgress.findMany({
      where: { enrollmentId: { in: ids }, status: "IN_PROGRESS", timeSpentSeconds: { gt: STALLED_MIN_SECONDS } },
      select: { enrollmentId: true, timeSpentSeconds: true, chapter: { select: { estimatedMinutes: true } } },
    }),
    // The latest submitted answer per block decides whether a revision is still owed.
    prisma.$queryRaw<Array<{ enrollmentId: string }>>`
      SELECT DISTINCT latest."enrollmentId" FROM (
        SELECT DISTINCT ON (r."enrollmentId", r."blockId") r."enrollmentId", r."status"
        FROM "Response" r
        WHERE r."enrollmentId" IN (${joinIds(ids)}) AND r."status" <> 'DRAFT'
        ORDER BY r."enrollmentId", r."blockId", r."submittedAt" DESC NULLS LAST
      ) latest WHERE latest."status" = 'NEEDS_REVISION'`,
    prisma.helpThread.findMany({
      where: {
        status: "OPEN",
        courseId: { in: courses.map((course) => course.id) },
        menteeId: { in: [...new Set(enrollments.map((enrollment) => enrollment.userId!))] },
      },
      select: { courseId: true, ...WAITING_ON_MENTOR_SELECT },
    }),
    chapterCounter(courses, enrollments.map((enrollment) => enrollment.releaseId).filter((id): id is string => Boolean(id))),
  ]);

  const studyBy = new Map(studyRows.map((row) => [row.enrollmentId, row._sum.timeSpentSeconds ?? 0]));
  const currentBy = new Map(currentRows.map((row) => [row.enrollmentId, row.title]));
  const stalled = new Set(
    inProgress
      .filter((row) => {
        const expected = (row.chapter.estimatedMinutes ?? 0) * 60;
        return expected > 0 && row.timeSpentSeconds > Math.max(STALLED_MIN_SECONDS, expected * 3);
      })
      .map((row) => row.enrollmentId),
  );
  const revisionDue = new Set(revisionRows.map((row) => row.enrollmentId));
  const openHelpBy = new Map<string, number>();
  for (const thread of openThreads.filter(isWaitingOnMentor)) {
    const key = `${thread.courseId}:${thread.menteeId}`;
    openHelpBy.set(key, (openHelpBy.get(key) ?? 0) + 1);
  }

  return enrollments.map((enrollment) => {
    const course = courseById.get(enrollment.courseId)!;
    const userId = enrollment.userId!;
    const user = enrollment.user!;
    const activity = activityState(enrollment.lastActiveAt, now);
    const openHelpRequests = openHelpBy.get(`${enrollment.courseId}:${userId}`) ?? 0;

    const attention: Array<{ kind: MenteeAttentionKind; label: string }> = [];
    if (enrollment.pendingReviews > 0) attention.push({ kind: "review", label: `${enrollment.pendingReviews} waiting` });
    if (openHelpRequests > 0) attention.push({ kind: "help", label: helpUiCopy.menteeAttentionLabel(openHelpRequests) });
    if (revisionDue.has(enrollment.id)) attention.push({ kind: "revision", label: "Revision due" });
    if (activity === "inactive" && enrollment.status === "IN_PROGRESS") attention.push({ kind: "inactive", label: "Inactive 7+ days" });
    if (stalled.has(enrollment.id)) attention.push({ kind: "stalled", label: "Long-running chapter" });

    const row: MenteeRosterItem = {
      id: enrollment.id,
      userId,
      name: user.name ?? user.email ?? "Unnamed learner",
      email: user.email,
      image: user.image,
      status: enrollment.status as EnrollStatus,
      progressState: progressState(enrollment.status, enrollment.percentComplete),
      percentComplete: enrollment.percentComplete,
      chaptersCompleted: enrollment.chaptersCompleted,
      chapterCount: countChapters(course, enrollment.releaseId, enrollment.variantSlug, enrollment.moduleVersions),
      score: enrollment.totalScore,
      maxScore: enrollment.maxScore,
      pendingReviews: enrollment.pendingReviews,
      openHelpRequests,
      currentChapter: currentBy.get(enrollment.id) ?? null,
      studySeconds: studyBy.get(enrollment.id) ?? 0,
      lastActiveAt: enrollment.lastActiveAt?.toISOString() ?? null,
      lastActiveLabel: formatLastActive(enrollment.lastActiveAt, now),
      lastNudgedAt: enrollment.lastNudgeSentAt?.toISOString() ?? null,
      activityState: activity,
      attention,
      evaluationHref: `/courses/${course.slug}/mentees/${enrollment.id}`,
      track: summarizeLearnerTrack(resolveCourseFamily(course.familySlug, course.variantFamily), enrollment),
    };
    if (options.withCourse) row.course = { id: course.id, slug: course.slug, title: course.title };
    return row;
  });
}

/** Bind every id as its own parameter in a raw IN (...) list. */
function joinIds(ids: string[]) {
  return Prisma.join(ids);
}
