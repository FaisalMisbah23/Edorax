import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";

const app = createApp();
const tag = randomUUID().slice(0, 8);

type TestUser = { id: string; email: string; token: string };
const users: Record<
  "admin" | "mentorA" | "mentorB" | "learner1" | "learner2" | "learner3" | "companyAdmin" | "stranger",
  TestUser
> = {} as never;

let emptyEduOrgId = "";
let populatedEduOrgId = "";
let companyOrgId = "";
const courseIds: string[] = [];
const classIds: string[] = [];

const as = (who: keyof typeof users) => ({ Authorization: `Bearer ${users[who].token}` });

beforeAll(async () => {
  const specs: Array<[keyof typeof users, string]> = [
    ["admin", "Org Admin"],
    ["mentorA", "Mentor Alpha"],
    ["mentorB", "Mentor Beta"],
    ["learner1", "Learner One"],
    ["learner2", "Learner Two"],
    ["learner3", "Learner Three"],
    ["companyAdmin", "Company Admin"],
    ["stranger", "Outside User"],
  ];

  for (const [key, name] of specs) {
    const user = await prisma.user.create({
      data: {
        email: `edu-dash-${key}-${tag}@test.local`,
        name,
        role: "MENTEE",
        emailVerified: new Date(),
      },
    });
    const session = await createSession(user.id);
    users[key] = { id: user.id, email: user.email!, token: session.sessionToken };
  }

  // 1. Empty EDUCATION organization (only admin member, no classes or courses).
  const emptyOrg = await prisma.organization.create({
    data: {
      name: `Empty Academy ${tag}`,
      slug: `empty-academy-${tag}`,
      type: "EDUCATION",
      members: {
        create: [
          { userId: users.admin.id, role: "ADMIN" },
          { userId: users.learner1.id, role: "LEARNER" },
        ],
      },
    },
  });
  emptyEduOrgId = emptyOrg.id;

  // 2. COMPANY organization (must be rejected with 403 ORGANIZATION_TYPE_NOT_ALLOWED).
  const companyOrg = await prisma.organization.create({
    data: {
      name: `Acme Corp ${tag}`,
      slug: `acme-corp-${tag}`,
      type: "COMPANY",
      members: { create: { userId: users.companyAdmin.id, role: "ADMIN" } },
    },
  });
  companyOrgId = companyOrg.id;

  // 3. Populated EDUCATION organization.
  const populatedOrg = await prisma.organization.create({
    data: {
      name: `Karachi Tech Bootcamp ${tag}`,
      slug: `karachi-bootcamp-${tag}`,
      type: "EDUCATION",
      members: {
        create: [
          { userId: users.admin.id, role: "ADMIN" },
          { userId: users.mentorA.id, role: "MENTOR" },
          { userId: users.mentorB.id, role: "MENTOR" },
          { userId: users.learner1.id, role: "LEARNER" },
          { userId: users.learner2.id, role: "LEARNER" },
          { userId: users.learner3.id, role: "LEARNER" },
        ],
      },
    },
  });
  populatedEduOrgId = populatedOrg.id;

  // Two org-owned courses.
  const course1 = await prisma.course.create({
    data: {
      slug: `edu-dash-js-${tag}`,
      title: "JavaScript Foundations",
      status: "PUBLISHED",
      mentorId: users.mentorA.id,
      organizationId: populatedEduOrgId,
      publishedAt: new Date(),
    },
  });
  const course2 = await prisma.course.create({
    data: {
      slug: `edu-dash-sql-${tag}`,
      title: "SQL Practice",
      status: "PUBLISHED",
      mentorId: users.mentorB.id,
      organizationId: populatedEduOrgId,
      publishedAt: new Date(),
    },
  });
  courseIds.push(course1.id, course2.id);

  // Course 1 has two modules: mod1 (past due) and mod2 (future due).
  const mod1 = await prisma.module.create({
    data: { courseId: course1.id, title: "Week 1", order: 1 },
  });
  const mod2 = await prisma.module.create({
    data: { courseId: course1.id, title: "Week 2", order: 2 },
  });
  const ch1 = await prisma.chapter.create({
    data: {
      courseId: course1.id,
      moduleId: mod1.id,
      slug: "intro",
      title: "Intro",
      order: 1,
      source: "# Intro",
      publishedAt: new Date(),
    },
  });
  await prisma.chapter.create({
    data: {
      courseId: course1.id,
      moduleId: mod2.id,
      slug: "functions",
      title: "Functions",
      order: 2,
      source: "# Functions",
      publishedAt: new Date(),
    },
  });

  const now = new Date();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
  const fortyDaysAgo = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);
  const fiveDaysFromNow = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);

  // Active cohort A taught by mentorA (learners 1 and 2, course1).
  const classA = await prisma.teachingClass.create({
    data: {
      name: "Cohort Alpha",
      joinCode: `ALPHA-${tag}`,
      teacherId: users.mentorA.id,
      organizationId: populatedEduOrgId,
      courses: { create: { courseId: course1.id, order: 0 } },
      members: {
        create: [{ userId: users.learner1.id }, { userId: users.learner2.id }],
      },
      dueDates: {
        create: [
          { moduleId: mod1.id, dueAt: twoDaysAgo },
          { moduleId: mod2.id, dueAt: fiveDaysFromNow },
        ],
      },
    },
  });

  // Active cohort B taught by mentorB (learner 3, course2).
  const classB = await prisma.teachingClass.create({
    data: {
      name: "Cohort Beta",
      joinCode: `BETA-${tag}`,
      teacherId: users.mentorB.id,
      organizationId: populatedEduOrgId,
      courses: { create: { courseId: course2.id, order: 0 } },
      members: { create: [{ userId: users.learner3.id }] },
    },
  });

  // Archived class (must NOT count in activeCohorts or cohorts list).
  const archivedClass = await prisma.teachingClass.create({
    data: {
      name: "Old Archived Cohort",
      joinCode: `OLD-${tag}`,
      teacherId: users.mentorA.id,
      organizationId: populatedEduOrgId,
      archivedAt: tenDaysAgo,
    },
  });
  classIds.push(classA.id, classB.id, archivedClass.id);

  // Enrollments:
  // learner1 in course1: COMPLETED, 100%, active 2d ago, 0 pendingReviews, completed ch1, cert issued 2d ago (within 30d).
  const enr1 = await prisma.enrollment.create({
    data: {
      courseId: course1.id,
      userId: users.learner1.id,
      lifecycle: "COMPLETED",
      status: "COMPLETED",
      percentComplete: 100,
      pendingReviews: 0,
      lastActiveAt: twoDaysAgo,
      completedAt: twoDaysAgo,
    },
  });
  await prisma.chapterProgress.create({
    data: {
      enrollmentId: enr1.id,
      chapterId: ch1.id,
      status: "COMPLETED",
      completedAt: twoDaysAgo,
    },
  });
  await prisma.certificate.create({
    data: {
      code: `CERT-1-${tag}`,
      userId: users.learner1.id,
      courseId: course1.id,
      enrollmentId: enr1.id,
      recipientName: "Learner One",
      program: "Karachi Tech Bootcamp",
      title: "JavaScript Foundations",
      issuerName: "Karachi Tech Bootcamp",
      issuedAt: twoDaysAgo,
    },
  });

  // learner2 in course1: IN_PROGRESS, 40%, active 10d ago (outside 7d), 2 pendingReviews, did NOT complete ch1 -> overdue!
  await prisma.enrollment.create({
    data: {
      courseId: course1.id,
      userId: users.learner2.id,
      lifecycle: "ACTIVE",
      status: "IN_PROGRESS",
      percentComplete: 40,
      pendingReviews: 2,
      lastActiveAt: tenDaysAgo,
    },
  });

  // learner3 in course2: COMPLETED, 100%, active 2d ago, 1 pendingReview, cert issued 40d ago (outside 30d).
  const enr3 = await prisma.enrollment.create({
    data: {
      courseId: course2.id,
      userId: users.learner3.id,
      lifecycle: "COMPLETED",
      status: "COMPLETED",
      percentComplete: 100,
      pendingReviews: 1,
      lastActiveAt: twoDaysAgo,
      completedAt: fortyDaysAgo,
    },
  });
  await prisma.certificate.create({
    data: {
      code: `CERT-3-${tag}`,
      userId: users.learner3.id,
      courseId: course2.id,
      enrollmentId: enr3.id,
      recipientName: "Learner Three",
      program: "Karachi Tech Bootcamp",
      title: "SQL Practice",
      issuerName: "Karachi Tech Bootcamp",
      issuedAt: fortyDaysAgo,
    },
  });

  // Help threads:
  // 1. Open question from learner2 in course1 with learner2 as last message -> waiting on mentorA.
  await prisma.helpThread.create({
    data: {
      courseId: course1.id,
      menteeId: users.learner2.id,
      status: "OPEN",
      kind: "QUESTION",
      messages: {
        create: { authorId: users.learner2.id, body: "I am stuck on loops." },
      },
    },
  });

  // 2. Open question from learner1 in course1 where mentorA replied last -> NOT waiting on mentor.
  await prisma.helpThread.create({
    data: {
      courseId: course1.id,
      menteeId: users.learner1.id,
      status: "OPEN",
      kind: "QUESTION",
      messages: {
        create: [
          { authorId: users.learner1.id, body: "Quick question.", createdAt: tenDaysAgo },
          { authorId: users.mentorA.id, body: "Here is the answer.", createdAt: twoDaysAgo },
        ],
      },
    },
  });

  // 3. Open question from learner3 in course2 waiting on mentorB.
  await prisma.helpThread.create({
    data: {
      courseId: course2.id,
      menteeId: users.learner3.id,
      status: "OPEN",
      kind: "QUESTION",
      messages: {
        create: { authorId: users.learner3.id, body: "How do JOINs work?" },
      },
    },
  });
});

afterAll(async () => {
  await prisma.helpThread.deleteMany({ where: { courseId: { in: courseIds } } });
  await prisma.certificate.deleteMany({ where: { courseId: { in: courseIds } } });
  await prisma.chapterProgress.deleteMany({ where: { enrollment: { courseId: { in: courseIds } } } });
  await prisma.enrollment.deleteMany({ where: { courseId: { in: courseIds } } });
  await prisma.teachingClass.deleteMany({ where: { id: { in: classIds } } });
  await prisma.chapter.deleteMany({ where: { courseId: { in: courseIds } } });
  await prisma.module.deleteMany({ where: { courseId: { in: courseIds } } });
  await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
  await prisma.organization.deleteMany({
    where: { id: { in: [emptyEduOrgId, populatedEduOrgId, companyOrgId].filter(Boolean) } },
  });
  const userIds = Object.values(users).map((u) => u.id);
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("GET /api/v1/organizations/:organizationId/educator-dashboard", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const res = await request(app).get(`/api/v1/organizations/${populatedEduOrgId}/educator-dashboard`);
    expect(res.status).toBe(401);
  });

  it("rejects non-admin org members with 403 and outsiders with 404", async () => {
    const mentorRes = await request(app)
      .get(`/api/v1/organizations/${populatedEduOrgId}/educator-dashboard`)
      .set(as("mentorA"));
    expect(mentorRes.status).toBe(403);
    expect(mentorRes.body.code).toBe("ORGANIZATION_ADMIN_REQUIRED");

    const learnerRes = await request(app)
      .get(`/api/v1/organizations/${emptyEduOrgId}/educator-dashboard`)
      .set(as("learner1"));
    expect(learnerRes.status).toBe(403);

    const strangerRes = await request(app)
      .get(`/api/v1/organizations/${populatedEduOrgId}/educator-dashboard`)
      .set(as("stranger"));
    expect(strangerRes.status).toBe(404);
  });

  it("rejects COMPANY organizations with 403 ORGANIZATION_TYPE_NOT_ALLOWED", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${companyOrgId}/educator-dashboard`)
      .set(as("companyAdmin"));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ORGANIZATION_TYPE_NOT_ALLOWED");
  });

  it("returns zeroed KPIs and empty arrays for an empty EDUCATION organization", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${emptyEduOrgId}/educator-dashboard`)
      .set(as("admin"));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      organizationId: emptyEduOrgId,
      organizationName: `Empty Academy ${tag}`,
      kpis: {
        activeCohorts: 0,
        totalLearners: 0,
        activeLearners7d: 0,
        completionRatePercent: 0,
        certificatesTotal: 0,
        certificates30d: 0,
        pendingReviews: 0,
        openHelpThreads: 0,
      },
      instructors: [],
      cohorts: [],
      courses: [],
    });
  });

  it("computes accurate KPIs, instructor workload, cohort health, and course snapshot", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${populatedEduOrgId}/educator-dashboard`)
      .set(as("admin"));
    expect(res.status).toBe(200);
    const data = res.body.data;

    // 2 active cohorts (archived ignored), 3 learners, 2 active in 7d, 2/3 completed (67%),
    // 2 certificates total (1 in last 30d), 3 pending reviews, 2 open help threads waiting on mentors.
    expect(data.kpis).toEqual({
      activeCohorts: 2,
      totalLearners: 3,
      activeLearners7d: 2,
      completionRatePercent: 67,
      certificatesTotal: 2,
      certificates30d: 1,
      pendingReviews: 3,
      openHelpThreads: 2,
    });

    // Instructor workload: mentorA has 1 class, 2 learners, 2 pendingReviews, 1 openHelpThread;
    // mentorB has 1 class, 1 learner, 1 pendingReview, 1 openHelpThread.
    expect(data.instructors).toHaveLength(2);
    expect(data.instructors[0]).toMatchObject({
      userId: users.mentorA.id,
      name: "Mentor Alpha",
      classCount: 1,
      learnerCount: 2,
      pendingReviews: 2,
      openHelpThreads: 1,
    });
    expect(data.instructors[1]).toMatchObject({
      userId: users.mentorB.id,
      name: "Mentor Beta",
      classCount: 1,
      learnerCount: 1,
      pendingReviews: 1,
      openHelpThreads: 1,
    });

    // Cohort health: Cohort Alpha has 2 members, 1 course, avg progress (100+40)/2=70%, 1 overdue learner, future nextDueAt.
    const alpha = data.cohorts.find((c: { name: string }) => c.name === "Cohort Alpha");
    const beta = data.cohorts.find((c: { name: string }) => c.name === "Cohort Beta");
    expect(data.cohorts).toHaveLength(2);
    expect(alpha).toMatchObject({
      name: "Cohort Alpha",
      teacherName: "Mentor Alpha",
      memberCount: 2,
      courseCount: 1,
      avgProgressPercent: 70,
      overdueCount: 1,
    });
    expect(alpha.nextDueAt).not.toBeNull();
    expect(beta).toMatchObject({
      name: "Cohort Beta",
      teacherName: "Mentor Beta",
      memberCount: 1,
      courseCount: 1,
      avgProgressPercent: 100,
      overdueCount: 0,
      nextDueAt: null,
    });

    // Courses snapshot: JavaScript Foundations (2 enrolled, 1 completed, 70% avg, 1 cert)
    // and SQL Practice (1 enrolled, 1 completed, 100% avg, 1 cert).
    expect(data.courses).toHaveLength(2);
    expect(data.courses[0]).toMatchObject({
      title: "JavaScript Foundations",
      enrolledCount: 2,
      completedCount: 1,
      avgProgressPercent: 70,
      certificatesCount: 1,
    });
    expect(data.courses[1]).toMatchObject({
      title: "SQL Practice",
      enrolledCount: 1,
      completedCount: 1,
      avgProgressPercent: 100,
      certificatesCount: 1,
    });
  });
});
