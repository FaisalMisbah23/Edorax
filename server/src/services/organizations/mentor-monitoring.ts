import type {
  OrgMentorMonitoringView,
  OrgMonitoringAttentionReason,
  OrgMonitoringClassSummary,
  OrgMonitoringLearnerAttention,
} from "../../shared/api/org-mentor-monitoring.js";
import { prisma } from "../../db/prisma.js";
import type { SessionUser } from "../../types/auth.js";
import { ForbiddenError } from "../../utils/errors.js";
import { CONFIRMED_ENROLLMENT_WHERE } from "../enrollment/lifecycle.js";
import { average } from "../teach/helpers.js";
import { WAITING_ON_MENTOR_SELECT, countsAsOpenForMentor } from "../teach/help-waiting.js";
import { requireMembership } from "./members.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const INACTIVE_WINDOW_MS = 7 * DAY_MS;

function urgencyRank(learner: OrgMonitoringLearnerAttention): number {
  if (learner.pendingReviews + learner.openHelpThreads > 0) return 0;
  if (learner.overdueCount > 0) return 1;
  if (learner.reasons.includes("inactive_7d")) return 2;
  return 3;
}

export async function loadOrganizationMentorMonitoring(
  user: SessionUser,
  organizationId: string,
  now = new Date(),
): Promise<OrgMentorMonitoringView> {
  const membership = await requireMembership(user, organizationId);
  if (membership.role !== "ADMIN" && membership.role !== "MENTOR") {
    throw new ForbiddenError(
      "Only organization admins and mentors can view monitoring.",
      "ORGANIZATION_MONITORING_FORBIDDEN",
    );
  }

  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { id: true, name: true, type: true },
  });

  const viewerRole = membership.role;
  const nowMs = now.getTime();

  const rawClasses = await prisma.teachingClass.findMany({
    where: {
      organizationId,
      ...(viewerRole === "MENTOR" ? { teacherId: user.id } : {}),
    },
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      teacherId: true,
      archivedAt: true,
      startsAt: true,
      endsAt: true,
      teacher: { select: { name: true, email: true } },
      courses: {
        orderBy: { order: "asc" },
        select: {
          course: {
            select: {
              id: true,
              slug: true,
              title: true,
              modules: {
                where: { archivedAt: null },
                select: {
                  id: true,
                  chapters: {
                    where: { archivedAt: null, publishedAt: { not: null } },
                    select: { id: true },
                  },
                },
              },
            },
          },
        },
      },
      members: {
        orderBy: { joinedAt: "asc" },
        select: {
          userId: true,
          joinedAt: true,
          user: { select: { name: true, email: true } },
        },
      },
      dueDates: {
        select: { moduleId: true, dueAt: true },
      },
    },
  });

  if (rawClasses.length === 0) {
    return {
      organizationId: organization.id,
      organizationName: organization.name,
      organizationType: organization.type,
      viewerRole,
      summary: {
        classCount: 0,
        learnerCount: 0,
        avgProgress: 0,
        overdueCount: 0,
        inactive7dCount: 0,
        pendingReviews: 0,
        openHelpThreads: 0,
      },
      classes: [],
      learners: [],
      generatedAt: now.toISOString(),
    };
  }

  const allUserIds = [...new Set(rawClasses.flatMap((c) => c.members.map((m) => m.userId)))];
  const allCourseIds = [...new Set(rawClasses.flatMap((c) => c.courses.map((cc) => cc.course.id)))];

  const [enrollments, rawOpenThreads] =
    allUserIds.length > 0 && allCourseIds.length > 0
      ? await Promise.all([
          prisma.enrollment.findMany({
            where: {
              userId: { in: allUserIds },
              courseId: { in: allCourseIds },
              ...CONFIRMED_ENROLLMENT_WHERE,
            },
            select: {
              id: true,
              userId: true,
              courseId: true,
              status: true,
              percentComplete: true,
              pendingReviews: true,
              lastActiveAt: true,
              chapterProgress: {
                where: { status: "COMPLETED" },
                select: { chapterId: true },
              },
            },
          }),
          prisma.helpThread.findMany({
            where: {
              status: "OPEN",
              menteeId: { in: allUserIds },
              courseId: { in: allCourseIds },
            },
            select: {
              id: true,
              courseId: true,
              ...WAITING_ON_MENTOR_SELECT,
            },
          }),
        ])
      : [[], []];

  const openThreads = rawOpenThreads.filter(countsAsOpenForMentor);

  const enrollmentByKey = new Map(enrollments.map((e) => [`${e.userId}:${e.courseId}`, e]));
  const completedChaptersByEnrollment = new Map(
    enrollments.map((e) => [e.id, new Set(e.chapterProgress.map((cp) => cp.chapterId))]),
  );

  const openThreadsByKey = new Map<string, typeof openThreads>();
  for (const thread of openThreads) {
    const key = `${thread.menteeId}:${thread.courseId}`;
    openThreadsByKey.set(key, [...(openThreadsByKey.get(key) ?? []), thread]);
  }

  type LearnerAgg = {
    userId: string;
    name: string;
    email: string | null;
    classes: Array<{ id: string; name: string }>;
    primaryClassId: string;
    primaryClassName: string;
    primaryClassUrgency: number;
    enrollmentIds: Set<string>;
    threadIds: Set<string>;
    courseProgress: Map<string, number>;
    courseCompleted: Map<string, boolean>;
    overdueCount: number;
    pendingReviews: number;
    openHelpThreads: number;
    lastActiveAt: Date | null;
    earliestJoinedAt: Date;
  };

  const learnerAggs = new Map<string, LearnerAgg>();
  const classSummaries: OrgMonitoringClassSummary[] = [];

  for (const cls of rawClasses) {
    const classCourseIds = cls.courses.map((cc) => cc.course.id);
    const moduleCourseAndChapters = new Map<string, { courseId: string; chapterIds: string[] }>();
    for (const cc of cls.courses) {
      for (const mod of cc.course.modules) {
        moduleCourseAndChapters.set(mod.id, {
          courseId: cc.course.id,
          chapterIds: mod.chapters.map((ch) => ch.id),
        });
      }
    }

    const pastDueDates = cls.dueDates.filter((d) => d.dueAt.getTime() < nowMs);
    const classEndedIncompleteCheck = cls.endsAt !== null && cls.endsAt.getTime() < nowMs;

    const classLearnerProgress: number[] = [];
    let classOverdueLearners = 0;
    let classInactive7dLearners = 0;
    let classPendingReviews = 0;
    let classOpenHelpThreads = 0;

    for (const member of cls.members) {
      const memberEnrollments = classCourseIds
        .map((cid) => enrollmentByKey.get(`${member.userId}:${cid}`))
        .filter((e): e is NonNullable<typeof e> => Boolean(e));

      const progressValues =
        classCourseIds.length > 0
          ? classCourseIds.map((cid) => enrollmentByKey.get(`${member.userId}:${cid}`)?.percentComplete ?? 0)
          : [];
      if (progressValues.length > 0) {
        classLearnerProgress.push(average(progressValues));
      }

      const allCompleted =
        classCourseIds.length > 0 &&
        classCourseIds.every((cid) => {
          const enr = enrollmentByKey.get(`${member.userId}:${cid}`);
          return enr && (enr.status === "COMPLETED" || enr.percentComplete >= 100);
        });

      let memberOverdue = 0;
      for (const due of pastDueDates) {
        const modInfo = moduleCourseAndChapters.get(due.moduleId);
        if (!modInfo || modInfo.chapterIds.length === 0) continue;
        const enr = enrollmentByKey.get(`${member.userId}:${modInfo.courseId}`);
        if (!enr) {
          memberOverdue += 1;
          continue;
        }
        const completedSet = completedChaptersByEnrollment.get(enr.id) ?? new Set<string>();
        const moduleDone = modInfo.chapterIds.every((chId) => completedSet.has(chId));
        if (!moduleDone) {
          memberOverdue += 1;
        }
      }

      if (memberOverdue === 0 && classEndedIncompleteCheck && classCourseIds.length > 0 && !allCompleted) {
        memberOverdue = 1;
      }

      const memberPendingReviews = memberEnrollments.reduce((sum, e) => sum + e.pendingReviews, 0);
      const memberThreads = classCourseIds.flatMap(
        (cid) => openThreadsByKey.get(`${member.userId}:${cid}`) ?? [],
      );
      const memberOpenHelp = new Set(memberThreads.map((t) => t.id)).size;

      const latestActive = memberEnrollments.reduce<Date | null>((latest, e) => {
        if (!e.lastActiveAt) return latest;
        if (!latest || e.lastActiveAt.getTime() > latest.getTime()) return e.lastActiveAt;
        return latest;
      }, null);

      const isInactive7d =
        classCourseIds.length > 0 &&
        !allCompleted &&
        (latestActive !== null
          ? nowMs - latestActive.getTime() >= INACTIVE_WINDOW_MS
          : nowMs - member.joinedAt.getTime() >= INACTIVE_WINDOW_MS);

      if (memberOverdue > 0) classOverdueLearners += 1;
      if (isInactive7d) classInactive7dLearners += 1;
      classPendingReviews += memberPendingReviews;
      classOpenHelpThreads += memberOpenHelp;

      const memberClassUrgency =
        memberPendingReviews + memberOpenHelp > 0
          ? 3
          : memberOverdue > 0
            ? 2
            : isInactive7d
              ? 1
              : 0;

      const existing = learnerAggs.get(member.userId);
      if (!existing) {
        const courseProgress = new Map<string, number>();
        const courseCompleted = new Map<string, boolean>();
        const enrollmentIds = new Set<string>();
        for (const cid of classCourseIds) {
          const enr = enrollmentByKey.get(`${member.userId}:${cid}`);
          courseProgress.set(cid, enr?.percentComplete ?? 0);
          courseCompleted.set(
            cid,
            Boolean(enr && (enr.status === "COMPLETED" || enr.percentComplete >= 100)),
          );
          if (enr) enrollmentIds.add(enr.id);
        }
        const threadIds = new Set(memberThreads.map((t) => t.id));
        learnerAggs.set(member.userId, {
          userId: member.userId,
          name: member.user.name ?? member.user.email ?? "Unnamed learner",
          email: member.user.email,
          classes: [{ id: cls.id, name: cls.name }],
          primaryClassId: cls.id,
          primaryClassName: cls.name,
          primaryClassUrgency: memberClassUrgency,
          enrollmentIds,
          threadIds,
          courseProgress,
          courseCompleted,
          overdueCount: memberOverdue,
          pendingReviews: memberPendingReviews,
          openHelpThreads: threadIds.size,
          lastActiveAt: latestActive,
          earliestJoinedAt: member.joinedAt,
        });
      } else {
        existing.classes.push({ id: cls.id, name: cls.name });
        if (memberClassUrgency > existing.primaryClassUrgency) {
          existing.primaryClassId = cls.id;
          existing.primaryClassName = cls.name;
          existing.primaryClassUrgency = memberClassUrgency;
        }
        for (const cid of classCourseIds) {
          const enr = enrollmentByKey.get(`${member.userId}:${cid}`);
          existing.courseProgress.set(cid, enr?.percentComplete ?? 0);
          existing.courseCompleted.set(
            cid,
            Boolean(enr && (enr.status === "COMPLETED" || enr.percentComplete >= 100)),
          );
          if (enr && !existing.enrollmentIds.has(enr.id)) {
            existing.enrollmentIds.add(enr.id);
            existing.pendingReviews += enr.pendingReviews;
          }
        }
        for (const t of memberThreads) {
          if (!existing.threadIds.has(t.id)) {
            existing.threadIds.add(t.id);
            existing.openHelpThreads += 1;
          }
        }
        existing.overdueCount += memberOverdue;
        if (
          latestActive &&
          (!existing.lastActiveAt || latestActive.getTime() > existing.lastActiveAt.getTime())
        ) {
          existing.lastActiveAt = latestActive;
        }
        if (member.joinedAt.getTime() < existing.earliestJoinedAt.getTime()) {
          existing.earliestJoinedAt = member.joinedAt;
        }
      }
    }

    classSummaries.push({
      classId: cls.id,
      className: cls.name,
      teacherId: cls.teacherId,
      teacherName: cls.teacher.name ?? cls.teacher.email ?? "Mentor",
      archived: cls.archivedAt !== null,
      startsAt: cls.startsAt?.toISOString() ?? null,
      endsAt: cls.endsAt?.toISOString() ?? null,
      courses: cls.courses.map((cc) => ({
        id: cc.course.id,
        slug: cc.course.slug,
        title: cc.course.title,
      })),
      learnerCount: cls.members.length,
      avgProgress: average(classLearnerProgress),
      overdueCount: classOverdueLearners,
      inactive7dCount: classInactive7dLearners,
      pendingReviews: classPendingReviews,
      openHelpThreads: classOpenHelpThreads,
      classHref: `/classes/${encodeURIComponent(cls.id)}`,
    });
  }

  const allLearnerList = [...learnerAggs.values()];
  const attentionLearners: OrgMonitoringLearnerAttention[] = [];

  for (const agg of allLearnerList) {
    const progressValues = [...agg.courseProgress.values()];
    const avgProg = average(progressValues);
    const allCompleted =
      agg.courseCompleted.size > 0 && [...agg.courseCompleted.values()].every(Boolean);
    const inactiveDays = agg.lastActiveAt
      ? Math.floor((nowMs - agg.lastActiveAt.getTime()) / DAY_MS)
      : null;

    const reasons: OrgMonitoringAttentionReason[] = [];
    if (agg.pendingReviews > 0) reasons.push("pending_review");
    if (agg.openHelpThreads > 0) reasons.push("open_help");
    if (agg.overdueCount > 0) reasons.push("overdue");
    if (!allCompleted && inactiveDays !== null && inactiveDays >= 7) {
      reasons.push("inactive_7d");
    } else if (
      !allCompleted &&
      agg.lastActiveAt === null &&
      agg.courseProgress.size > 0
    ) {
      reasons.push("never_started");
    }

    if (reasons.length === 0) continue;

    attentionLearners.push({
      userId: agg.userId,
      name: agg.name,
      email: agg.email,
      classId: agg.primaryClassId,
      className: agg.primaryClassName,
      classes: agg.classes,
      avgProgress: avgProg,
      overdueCount: agg.overdueCount,
      pendingReviews: agg.pendingReviews,
      openHelpThreads: agg.openHelpThreads,
      inactiveDays,
      lastActiveAt: agg.lastActiveAt?.toISOString() ?? null,
      reasons,
      links: {
        learnerHref: `/learners/${encodeURIComponent(agg.userId)}`,
        classHref: `/classes/${encodeURIComponent(agg.primaryClassId)}`,
        reviewHref: "/review",
      },
    });
  }

  attentionLearners.sort((a, b) => {
    const rankDiff = urgencyRank(a) - urgencyRank(b);
    if (rankDiff !== 0) return rankDiff;
    const waitDiff = b.pendingReviews + b.openHelpThreads - (a.pendingReviews + a.openHelpThreads);
    if (waitDiff !== 0) return waitDiff;
    const overdueDiff = b.overdueCount - a.overdueCount;
    if (overdueDiff !== 0) return overdueDiff;
    const inactiveDiff = (b.inactiveDays ?? -1) - (a.inactiveDays ?? -1);
    if (inactiveDiff !== 0) return inactiveDiff;
    const progDiff = a.avgProgress - b.avgProgress;
    if (progDiff !== 0) return progDiff;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  const distinctInactive7d = allLearnerList.filter((agg) => {
    if (agg.courseProgress.size === 0) return false;
    const allCompleted = [...agg.courseCompleted.values()].every(Boolean);
    if (allCompleted) return false;
    return agg.lastActiveAt !== null
      ? nowMs - agg.lastActiveAt.getTime() >= INACTIVE_WINDOW_MS
      : nowMs - agg.earliestJoinedAt.getTime() >= INACTIVE_WINDOW_MS;
  }).length;

  const distinctOverdue = allLearnerList.filter((agg) => agg.overdueCount > 0).length;
  const distinctPendingReviews = allLearnerList.reduce((sum, agg) => sum + agg.pendingReviews, 0);
  const distinctOpenHelpThreads = allLearnerList.reduce((sum, agg) => sum + agg.openHelpThreads, 0);
  const overallAvgProgress = average(
    allLearnerList
      .filter((agg) => agg.courseProgress.size > 0)
      .map((agg) => average([...agg.courseProgress.values()])),
  );

  return {
    organizationId: organization.id,
    organizationName: organization.name,
    organizationType: organization.type,
    viewerRole,
    summary: {
      classCount: classSummaries.length,
      learnerCount: allLearnerList.length,
      avgProgress: overallAvgProgress,
      overdueCount: distinctOverdue,
      inactive7dCount: distinctInactive7d,
      pendingReviews: distinctPendingReviews,
      openHelpThreads: distinctOpenHelpThreads,
    },
    classes: classSummaries,
    learners: attentionLearners,
    generatedAt: now.toISOString(),
  };
}
