import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { completeChapter, createCourseFixture } from "../helpers/fixtures.js";

const app = createApp();
let fx: Awaited<ReturnType<typeof createCourseFixture>>;

const users: Record<
  "admin" | "member" | "stranger" | "empOnTime" | "empOverdue" | "empNotStarted",
  { id: string; email: string; token: string }
> = {} as never;

let companyOrgId = "";
let emptyCompanyOrgId = "";
let educationOrgId = "";
let secondModuleId = "";
let secondModuleChapterId = "";
let teamAlphaId = "";
let teamBetaId = "";

const as = (who: keyof typeof users) => ({ Authorization: `Bearer ${users[who].token}` });

beforeAll(async () => {
  fx = await createCourseFixture();

  for (const who of ["admin", "member", "stranger", "empOnTime", "empOverdue", "empNotStarted"] as const) {
    const user = await prisma.user.create({
      data: {
        email: `corp-${who}-${fx.tag}@test.local`,
        name: `Corp ${who}`,
        role: "MENTEE",
        emailVerified: new Date(),
      },
    });
    users[who] = {
      id: user.id,
      email: user.email!,
      token: (await createSession(user.id)).sessionToken,
    };
  }

  // Add a second module with one published chapter so we can test both past-due and upcoming due dates.
  const mod2 = await prisma.module.create({
    data: { courseId: fx.course.id, title: "Module 2", order: 2 },
  });
  secondModuleId = mod2.id;
  const chC = await prisma.chapter.create({
    data: {
      courseId: fx.course.id,
      moduleId: mod2.id,
      slug: "chapter-c",
      title: "Chapter C",
      order: 3,
      source: "# C",
      publishedAt: new Date(),
    },
  });
  secondModuleChapterId = chC.id;

  const emptyOrg = await prisma.organization.create({
    data: {
      name: "Empty Corp",
      slug: `empty-corp-${fx.tag}`,
      type: "COMPANY",
      members: { create: [{ userId: users.admin.id, role: "ADMIN" }] },
    },
  });
  emptyCompanyOrgId = emptyOrg.id;

  const eduOrg = await prisma.organization.create({
    data: {
      name: "Edu Academy",
      slug: `edu-acad-${fx.tag}`,
      type: "EDUCATION",
      members: { create: [{ userId: users.admin.id, role: "ADMIN" }] },
    },
  });
  educationOrgId = eduOrg.id;

  const companyOrg = await prisma.organization.create({
    data: {
      name: "Acme Engineering",
      slug: `acme-eng-${fx.tag}`,
      type: "COMPANY",
      members: {
        create: [
          { userId: users.admin.id, role: "ADMIN" },
          { userId: users.member.id, role: "LEARNER" },
          { userId: users.empOnTime.id, role: "LEARNER" },
          { userId: users.empOverdue.id, role: "LEARNER" },
          { userId: users.empNotStarted.id, role: "LEARNER" },
        ],
      },
    },
  });
  companyOrgId = companyOrg.id;

  // Create two active teams in Acme Engineering.
  const pastDue = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const futureDue = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const firstModule = await prisma.module.findFirstOrThrow({
    where: { courseId: fx.course.id, order: 1 },
    select: { id: true },
  });

  const teamAlpha = await prisma.teachingClass.create({
    data: {
      name: "Platform Team",
      joinCode: `PLAT${fx.tag.slice(0, 6)}`,
      teacherId: users.admin.id,
      organizationId: companyOrgId,
      courses: { create: [{ courseId: fx.course.id, order: 0 }] },
      members: {
        create: [{ userId: users.empOnTime.id }, { userId: users.empOverdue.id }],
      },
      dueDates: {
        create: [
          { moduleId: firstModule.id, dueAt: pastDue },
          { moduleId: secondModuleId, dueAt: futureDue },
        ],
      },
    },
  });
  teamAlphaId = teamAlpha.id;

  const teamBeta = await prisma.teachingClass.create({
    data: {
      name: "Security Team",
      joinCode: `SEC${fx.tag.slice(0, 6)}`,
      teacherId: users.admin.id,
      organizationId: companyOrgId,
      courses: { create: [{ courseId: fx.course.id, order: 0 }] },
      members: {
        create: [{ userId: users.empNotStarted.id }],
      },
      dueDates: {
        create: [{ moduleId: firstModule.id, dueAt: pastDue }],
      },
    },
  });
  teamBetaId = teamBeta.id;

  // Seat pool: 10 seats for fx.course.id.
  // Assign class seat for Platform Team (2 users) + direct seat for empNotStarted (1 user) + duplicate direct seat for empOnTime -> 3 distinct assigned seats.
  await prisma.organizationSeatPool.create({
    data: { organizationId: companyOrgId, courseId: fx.course.id, seats: 10 },
  });
  await prisma.organizationSeatAssignment.createMany({
    data: [
      { organizationId: companyOrgId, courseId: fx.course.id, classId: teamAlphaId, assignedById: users.admin.id },
      { organizationId: companyOrgId, courseId: fx.course.id, userId: users.empNotStarted.id, assignedById: users.admin.id },
      { organizationId: companyOrgId, courseId: fx.course.id, userId: users.empOnTime.id, assignedById: users.admin.id },
    ],
  });

  const now = new Date();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const twentyDaysAgo = new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000);
  const fortyFiveDaysAgo = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);

  // empOnTime: 80% complete, completed both chapters of Module 1 (so NOT overdue), active 2d ago, score 90/100.
  const enrOnTime = await prisma.enrollment.create({
    data: {
      courseId: fx.course.id,
      userId: users.empOnTime.id,
      organizationId: companyOrgId,
      lifecycle: "ACTIVE",
      status: "IN_PROGRESS",
      percentComplete: 80,
      totalScore: 90,
      maxScore: 100,
      lastActiveAt: twoDaysAgo,
      startedAt: twentyDaysAgo,
    },
  });
  await completeChapter(enrOnTime.id, fx.chapterA.id);
  await completeChapter(enrOnTime.id, fx.chapterB.id);

  // empOverdue: 40% complete, completed only chapterA (so Module 1 is overdue), inactive (20d ago), score 70/100.
  const enrOverdue = await prisma.enrollment.create({
    data: {
      courseId: fx.course.id,
      userId: users.empOverdue.id,
      organizationId: companyOrgId,
      lifecycle: "ACTIVE",
      status: "IN_PROGRESS",
      percentComplete: 40,
      totalScore: 70,
      maxScore: 100,
      lastActiveAt: twentyDaysAgo,
      startedAt: twentyDaysAgo,
    },
  });
  await completeChapter(enrOverdue.id, fx.chapterA.id);

  // empNotStarted has no enrollment yet -> 0% complete, overdue on Module 1, not active.

  // DailyActivity: 5400s (1.5h) within 30d for empOnTime, 1800s (0.5h) within 30d for empOverdue, 7200s (2.0h) 45d ago (excluded).
  const toUtcDate = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  await prisma.dailyActivity.createMany({
    data: [
      { enrollmentId: enrOnTime.id, date: toUtcDate(twoDaysAgo), activeSeconds: 5400 },
      { enrollmentId: enrOverdue.id, date: toUtcDate(twentyDaysAgo), activeSeconds: 1800 },
      { enrollmentId: enrOverdue.id, date: toUtcDate(fortyFiveDaysAgo), activeSeconds: 7200 },
    ],
  });
});

afterAll(async () => {
  const orgIds = [companyOrgId, emptyCompanyOrgId, educationOrgId].filter(Boolean);
  await prisma.teachingClass.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  const userIds = Object.values(users).map((u) => u.id);
  await prisma.enrollment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  if (secondModuleChapterId) await prisma.chapter.deleteMany({ where: { id: secondModuleChapterId } });
  if (secondModuleId) await prisma.module.deleteMany({ where: { id: secondModuleId } });
  await fx.cleanup();
});

describe("GET /api/v1/organizations/:organizationId/company-dashboard", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const res = await request(app).get(`/api/v1/organizations/${companyOrgId}/company-dashboard`);
    expect(res.status).toBe(401);
  });

  it("rejects non-admin org members with 403 and outsiders with 404", async () => {
    const memberRes = await request(app)
      .get(`/api/v1/organizations/${companyOrgId}/company-dashboard`)
      .set(as("member"));
    expect(memberRes.status).toBe(403);
    expect(memberRes.body.code).toBe("ORGANIZATION_ADMIN_REQUIRED");

    const strangerRes = await request(app)
      .get(`/api/v1/organizations/${companyOrgId}/company-dashboard`)
      .set(as("stranger"));
    expect(strangerRes.status).toBe(404);
  });

  it("rejects EDUCATION organizations with 403 ORGANIZATION_TYPE_NOT_ALLOWED", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${educationOrgId}/company-dashboard`)
      .set(as("admin"));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ORGANIZATION_TYPE_NOT_ALLOWED");
  });

  it("returns zeroed KPIs and empty lists for an empty COMPANY organization", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${emptyCompanyOrgId}/company-dashboard`)
      .set(as("admin"));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      organizationId: emptyCompanyOrgId,
      kpis: {
        overallCompletionPercent: 0,
        onTimeEmployeeCount: 0,
        overdueEmployeeCount: 0,
        totalEmployees: 0,
        activeEmployees7d: 0,
        learningHours30d: 0,
        averageAssessmentScorePercent: null,
      },
      seats: {
        totalSeats: 0,
        assignedSeats: 0,
        remainingSeats: 0,
        utilizationPercent: 0,
        pools: [],
      },
      teams: [],
      overdueEmployees: [],
    });
  });

  it("computes accurate KPIs, seat utilization, team health, and overdue employees for a populated COMPANY org", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${companyOrgId}/company-dashboard`)
      .set(as("admin"));
    expect(res.status).toBe(200);

    const data = res.body.data;
    expect(data.organizationId).toBe(companyOrgId);

    // 3 employee-course pairs: 80%, 40%, 0% -> avg 40%
    // 1 on-time (empOnTime), 2 overdue (empOverdue, empNotStarted)
    // 1 active in last 7d (empOnTime)
    // 30d study hours: (5400 + 1800) / 3600 = 2.0h
    // avg assessment score: (90 + 70) / (100 + 100) = 80%
    expect(data.kpis).toEqual({
      overallCompletionPercent: 40,
      onTimeEmployeeCount: 1,
      overdueEmployeeCount: 2,
      totalEmployees: 3,
      activeEmployees7d: 1,
      learningHours30d: 2,
      averageAssessmentScorePercent: 80,
    });

    // Seats: 10 total, 3 distinct assigned (empOnTime + empOverdue via class, empNotStarted direct), 7 remaining, 30%
    expect(data.seats).toMatchObject({
      totalSeats: 10,
      assignedSeats: 3,
      remainingSeats: 7,
      utilizationPercent: 30,
    });
    expect(data.seats.pools).toHaveLength(1);
    expect(data.seats.pools[0]).toMatchObject({
      courseId: fx.course.id,
      totalSeats: 10,
      assignedSeats: 3,
      remainingSeats: 7,
      utilizationPercent: 30,
    });

    // Teams: Security Team (1 overdue, 0% avg) comes before Platform Team (1 overdue, 60% avg)
    expect(data.teams).toHaveLength(2);
    expect(data.teams[0]).toMatchObject({
      id: teamBetaId,
      name: "Security Team",
      memberCount: 1,
      courseCount: 1,
      avgProgressPercent: 0,
      overdueCount: 1,
      nextDueAt: null,
    });
    expect(data.teams[1]).toMatchObject({
      id: teamAlphaId,
      name: "Platform Team",
      memberCount: 2,
      courseCount: 1,
      avgProgressPercent: 60,
      overdueCount: 1,
    });
    expect(data.teams[1].nextDueAt).toBeTruthy();

    // Overdue employees: empNotStarted (0%, 1 overdue module) and empOverdue (40%, 1 overdue module); empOnTime excluded
    expect(data.overdueEmployees).toHaveLength(2);
    expect(data.overdueEmployees[0]).toMatchObject({
      userId: users.empNotStarted.id,
      teamId: teamBetaId,
      teamName: "Security Team",
      courseId: fx.course.id,
      overdueModules: 1,
      percentComplete: 0,
      lastActiveAt: null,
    });
    expect(data.overdueEmployees[1]).toMatchObject({
      userId: users.empOverdue.id,
      teamId: teamAlphaId,
      teamName: "Platform Team",
      courseId: fx.course.id,
      overdueModules: 1,
      percentComplete: 40,
    });
    expect(data.overdueEmployees[1].lastActiveAt).toBeTruthy();
  });
});
