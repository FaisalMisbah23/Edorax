import type {
  EducatorCohortHealthRow,
  EducatorCourseSnapshotRow,
  EducatorInstructorWorkloadRow,
  EducatorOrgDashboardView,
} from "../../shared/api/org-educator-dashboard.js";
import { prisma } from "../../db/prisma.js";
import type { SessionUser } from "../../types/auth.js";
import { ForbiddenError, NotFoundError } from "../../utils/errors.js";
import { CONFIRMED_ENROLLMENT_WHERE } from "../enrollment/lifecycle.js";
import { WAITING_ON_MENTOR_SELECT, isWaitingOnMentor } from "../teach/help-waiting.js";
import { requireOrganizationAdmin } from "./members.js";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function isCompletedEnrollment(enrollment: {
  status: string;
  lifecycle: string;
  completedAt: Date | null;
}): boolean {
  return enrollment.status === "COMPLETED" || enrollment.lifecycle === "COMPLETED" || enrollment.completedAt !== null;
}

function roundAverage(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/**
 * Academic and cohort overview for an EDUCATION organization admin.
 * Rejects non-admins and COMPANY workspaces.
 */
export async function loadEducatorOrgDashboard(
  user: SessionUser,
  organizationId: string,
  now = new Date()
): Promise<EducatorOrgDashboardView> {
  await requireOrganizationAdmin(user, organizationId);

  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true, name: true, type: true },
  });
  if (!organization) throw new NotFoundError("Organization not found.");
  if (organization.type !== "EDUCATION") {
    throw new ForbiddenError(
      "Educator dashboard is only available for education organizations.",
      "ORGANIZATION_TYPE_NOT_ALLOWED"
    );
  }

  const sevenDaysAgo = new Date(now.getTime() - SEVEN_DAYS_MS);
  const thirtyDaysAgo = new Date(now.getTime() - THIRTY_DAYS_MS);

  const [classes, orgCourses, staffMembers] = await Promise.all([
    prisma.teachingClass.findMany({
      where: { organizationId, archivedAt: null },
      orderBy: [{ createdAt: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        teacherId: true,
        teacher: { select: { id: true, name: true, email: true } },
        members: { select: { userId: true } },
        courses: {
          orderBy: { order: "asc" },
          select: {
            courseId: true,
            course: { select: { id: true, slug: true, title: true, mentorId: true } },
          },
        },
        dueDates: {
          orderBy: { dueAt: "asc" },
          select: {
            moduleId: true,
            dueAt: true,
            module: {
              select: {
                courseId: true,
                chapters: {
                  where: { archivedAt: null, publishedAt: { not: null } },
                  select: { id: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.course.findMany({
      where: { organizationId },
      orderBy: { title: "asc" },
      select: { id: true, slug: true, title: true, mentorId: true },
    }),
    prisma.organizationMember.findMany({
      where: { organizationId, role: { in: ["ADMIN", "MENTOR"] } },
      orderBy: { createdAt: "asc" },
      select: {
        userId: true,
        role: true,
        user: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);

  const orgOwnedCourseIds = new Set(orgCourses.map((course) => course.id));
  const courseMap = new Map<string, { id: string; slug: string; title: string; mentorId: string }>();
  for (const course of orgCourses) courseMap.set(course.id, course);
  for (const cls of classes) {
    for (const entry of cls.courses) {
      if (!courseMap.has(entry.course.id)) courseMap.set(entry.course.id, entry.course);
    }
  }

  const allCourseIds = [...courseMap.keys()];
  const classMemberIds = new Set<string>();
  const classCourseIds = new Set<string>();
  const classMemberCoursePairs = new Set<string>();

  for (const cls of classes) {
    for (const member of cls.members) classMemberIds.add(member.userId);
    for (const entry of cls.courses) {
      classCourseIds.add(entry.courseId);
      for (const member of cls.members) {
        classMemberCoursePairs.add(`${member.userId}:${entry.courseId}`);
      }
    }
  }

  // Only query enrollments relevant to org-owned courses or active class member-course pairs.
  const enrollmentOrClauses = [
    ...(orgOwnedCourseIds.size ? [{ courseId: { in: [...orgOwnedCourseIds] } }] : []),
    ...(classMemberIds.size && classCourseIds.size
      ? [{ userId: { in: [...classMemberIds] }, courseId: { in: [...classCourseIds] } }]
      : []),
  ];

  const [rawEnrollments, rawOpenThreads] = await Promise.all([
    enrollmentOrClauses.length
      ? prisma.enrollment.findMany({
          where: { ...CONFIRMED_ENROLLMENT_WHERE, OR: enrollmentOrClauses },
          select: {
            id: true,
            courseId: true,
            userId: true,
            status: true,
            lifecycle: true,
            percentComplete: true,
            pendingReviews: true,
            lastActiveAt: true,
            completedAt: true,
          },
        })
      : [],
    allCourseIds.length
      ? prisma.helpThread.findMany({
          where: { courseId: { in: allCourseIds }, status: "OPEN" },
          select: {
            id: true,
            courseId: true,
            ...WAITING_ON_MENTOR_SELECT,
          },
        })
      : [],
  ]);

  const enrollments = rawEnrollments.filter(
    (enrollment) =>
      orgOwnedCourseIds.has(enrollment.courseId) ||
      (enrollment.userId !== null && classMemberCoursePairs.has(`${enrollment.userId}:${enrollment.courseId}`))
  );

  const openThreadsWaiting = rawOpenThreads.filter(
    (thread) =>
      (orgOwnedCourseIds.has(thread.courseId) ||
        classMemberCoursePairs.has(`${thread.menteeId}:${thread.courseId}`)) &&
      isWaitingOnMentor(thread)
  );

  const enrollmentIds = enrollments.map((enrollment) => enrollment.id);

  // Collect all chapter IDs needed for past-due module checks across active cohorts.
  const pastDueChapterIds = new Set<string>();
  for (const cls of classes) {
    for (const due of cls.dueDates) {
      if (due.dueAt < now) {
        for (const chapter of due.module.chapters) pastDueChapterIds.add(chapter.id);
      }
    }
  }

  const [certificates, completedChapterRows] = await Promise.all([
    enrollmentIds.length
      ? prisma.certificate.findMany({
          where: { revokedAt: null, enrollmentId: { in: enrollmentIds } },
          select: { id: true, courseId: true, issuedAt: true },
        })
      : [],
    enrollmentIds.length && pastDueChapterIds.size
      ? prisma.chapterProgress.findMany({
          where: {
            enrollmentId: { in: enrollmentIds },
            chapterId: { in: [...pastDueChapterIds] },
            status: "COMPLETED",
          },
          select: { enrollmentId: true, chapterId: true },
        })
      : [],
  ]);

  // Fast lookup indexes.
  const enrollmentByUserCourse = new Map<string, (typeof enrollments)[number]>();
  for (const enrollment of enrollments) {
    if (enrollment.userId) {
      enrollmentByUserCourse.set(`${enrollment.userId}:${enrollment.courseId}`, enrollment);
    }
  }

  const completedChaptersByEnrollment = new Map<string, Set<string>>();
  for (const row of completedChapterRows) {
    let set = completedChaptersByEnrollment.get(row.enrollmentId);
    if (!set) {
      set = new Set<string>();
      completedChaptersByEnrollment.set(row.enrollmentId, set);
    }
    set.add(row.chapterId);
  }

  // KPIs.
  const allLearnerIds = new Set<string>(classMemberIds);
  const activeLearnerIds = new Set<string>();
  let completedEnrollmentCount = 0;
  let totalPendingReviews = 0;

  for (const enrollment of enrollments) {
    if (enrollment.userId) {
      allLearnerIds.add(enrollment.userId);
      if (enrollment.lastActiveAt && enrollment.lastActiveAt >= sevenDaysAgo) {
        activeLearnerIds.add(enrollment.userId);
      }
    }
    if (isCompletedEnrollment(enrollment)) completedEnrollmentCount += 1;
    totalPendingReviews += enrollment.pendingReviews;
  }

  const certificatesTotal = certificates.length;
  const certificates30d = certificates.filter((cert) => cert.issuedAt >= thirtyDaysAgo).length;
  const completionRatePercent =
    enrollments.length > 0 ? Math.round((completedEnrollmentCount / enrollments.length) * 100) : 0;

  // Cohort / class health cards.
  const cohorts: EducatorCohortHealthRow[] = classes.map((cls) => {
    const classEnrollments: Array<(typeof enrollments)[number]> = [];
    for (const member of cls.members) {
      for (const entry of cls.courses) {
        const enrollment = enrollmentByUserCourse.get(`${member.userId}:${entry.courseId}`);
        if (enrollment) classEnrollments.push(enrollment);
      }
    }

    const pastDueModules = cls.dueDates.filter(
      (due) => due.dueAt < now && due.module.chapters.length > 0
    );
    const overdueLearners = new Set<string>();
    if (pastDueModules.length > 0) {
      for (const member of cls.members) {
        for (const due of pastDueModules) {
          const enrollment = enrollmentByUserCourse.get(`${member.userId}:${due.module.courseId}`);
          const completedSet = enrollment ? completedChaptersByEnrollment.get(enrollment.id) : undefined;
          const finishedModule =
            completedSet !== undefined &&
            due.module.chapters.every((chapter) => completedSet.has(chapter.id));
          if (!finishedModule) {
            overdueLearners.add(member.userId);
            break;
          }
        }
      }
    }

    const upcoming = cls.dueDates.find((due) => due.dueAt >= now);

    return {
      id: cls.id,
      name: cls.name,
      teacherName: cls.teacher.name ?? cls.teacher.email,
      memberCount: cls.members.length,
      courseCount: cls.courses.length,
      avgProgressPercent: roundAverage(classEnrollments.map((item) => item.percentComplete)),
      overdueCount: overdueLearners.size,
      nextDueAt: upcoming ? upcoming.dueAt.toISOString() : null,
    };
  });

  // Instructor workload table.
  type InstructorAccumulator = {
    userId: string;
    name: string;
    email: string;
    isMentor: boolean;
    classCount: number;
    learnerIds: Set<string>;
    enrollmentIds: Set<string>;
    threadIds: Set<string>;
  };

  const instructorMap = new Map<string, InstructorAccumulator>();
  const ensureInstructor = (
    person: { id: string; name: string | null; email: string },
    isMentor: boolean
  ): InstructorAccumulator => {
    const existing = instructorMap.get(person.id);
    if (existing) {
      if (isMentor) existing.isMentor = true;
      return existing;
    }
    const created: InstructorAccumulator = {
      userId: person.id,
      name: person.name ?? person.email,
      email: person.email,
      isMentor,
      classCount: 0,
      learnerIds: new Set<string>(),
      enrollmentIds: new Set<string>(),
      threadIds: new Set<string>(),
    };
    instructorMap.set(person.id, created);
    return created;
  };

  for (const staff of staffMembers) {
    ensureInstructor(staff.user, staff.role === "MENTOR");
  }

  for (const cls of classes) {
    const acc = ensureInstructor(cls.teacher, false);
    acc.classCount += 1;
    const classCourseIdSet = new Set(cls.courses.map((entry) => entry.courseId));
    const classMemberIdSet = new Set(cls.members.map((member) => member.userId));

    for (const memberId of classMemberIdSet) acc.learnerIds.add(memberId);

    for (const memberId of classMemberIdSet) {
      for (const courseId of classCourseIdSet) {
        const enrollment = enrollmentByUserCourse.get(`${memberId}:${courseId}`);
        if (enrollment) acc.enrollmentIds.add(enrollment.id);
      }
    }

    for (const thread of openThreadsWaiting) {
      if (classCourseIdSet.has(thread.courseId) && classMemberIdSet.has(thread.menteeId)) {
        acc.threadIds.add(thread.id);
      }
    }
  }

  // Also attribute org-owned course enrollments and open help threads to the course's mentor.
  const enrollmentById = new Map(enrollments.map((item) => [item.id, item]));
  for (const course of orgCourses) {
    const acc = instructorMap.get(course.mentorId);
    if (!acc) continue;
    for (const enrollment of enrollments) {
      if (enrollment.courseId === course.id) {
        acc.enrollmentIds.add(enrollment.id);
        if (enrollment.userId) acc.learnerIds.add(enrollment.userId);
      }
    }
    for (const thread of openThreadsWaiting) {
      if (thread.courseId === course.id) {
        acc.threadIds.add(thread.id);
      }
    }
  }

  const instructors: EducatorInstructorWorkloadRow[] = [...instructorMap.values()]
    .map((acc) => {
      let pendingReviews = 0;
      for (const enrollmentId of acc.enrollmentIds) {
        pendingReviews += enrollmentById.get(enrollmentId)?.pendingReviews ?? 0;
      }
      return {
        userId: acc.userId,
        name: acc.name,
        email: acc.email,
        classCount: acc.classCount,
        learnerCount: acc.learnerIds.size,
        pendingReviews,
        openHelpThreads: acc.threadIds.size,
        include: acc.isMentor || acc.classCount > 0 || pendingReviews > 0 || acc.threadIds.size > 0,
      };
    })
    .filter((row) => row.include)
    .map(({ include: _include, ...row }) => row)
    .sort(
      (a, b) =>
        b.pendingReviews + b.openHelpThreads - (a.pendingReviews + a.openHelpThreads) ||
        b.classCount - a.classCount ||
        a.name.localeCompare(b.name)
    );

  // Top courses snapshot.
  const certificatesByCourse = new Map<string, number>();
  for (const cert of certificates) {
    certificatesByCourse.set(cert.courseId, (certificatesByCourse.get(cert.courseId) ?? 0) + 1);
  }

  const enrollmentsByCourse = new Map<string, Array<(typeof enrollments)[number]>>();
  for (const enrollment of enrollments) {
    const list = enrollmentsByCourse.get(enrollment.courseId);
    if (list) list.push(enrollment);
    else enrollmentsByCourse.set(enrollment.courseId, [enrollment]);
  }

  const courses: EducatorCourseSnapshotRow[] = [...courseMap.values()]
    .map((course) => {
      const courseEnrollments = enrollmentsByCourse.get(course.id) ?? [];
      const completedCount = courseEnrollments.filter(isCompletedEnrollment).length;
      return {
        id: course.id,
        slug: course.slug,
        title: course.title,
        enrolledCount: courseEnrollments.length,
        completedCount,
        avgProgressPercent: roundAverage(courseEnrollments.map((item) => item.percentComplete)),
        certificatesCount: certificatesByCourse.get(course.id) ?? 0,
      };
    })
    .sort((a, b) => b.enrolledCount - a.enrolledCount || a.title.localeCompare(b.title))
    .slice(0, 10);

  return {
    organizationId: organization.id,
    organizationName: organization.name,
    generatedAt: now.toISOString(),
    kpis: {
      activeCohorts: classes.length,
      totalLearners: allLearnerIds.size,
      activeLearners7d: activeLearnerIds.size,
      completionRatePercent,
      certificatesTotal,
      certificates30d,
      pendingReviews: totalPendingReviews,
      openHelpThreads: openThreadsWaiting.length,
    },
    instructors,
    cohorts,
    courses,
  };
}
