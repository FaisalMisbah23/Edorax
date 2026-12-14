import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { createCourseFixture } from "../helpers/fixtures.js";

const app = createApp();
let fx: Awaited<ReturnType<typeof createCourseFixture>>;

const users: Record<
  "admin" | "mentorA" | "mentorB" | "mentorEmpty" | "learnerOne" | "learnerTwo" | "stranger",
  { id: string; token: string }
> = {} as never;

let orgId = "";
let otherOrgId = "";
let classAId = "";
let classBId = "";
let archivedClassId = "";

const as = (who: keyof typeof users) => ({ Authorization: `Bearer ${users[who].token}` });

beforeAll(async () => {
  fx = await createCourseFixture();

  for (const who of [
    "admin",
    "mentorA",
    "mentorB",
    "mentorEmpty",
    "learnerOne",
    "learnerTwo",
    "stranger",
  ] as const) {
    const user = await prisma.user.create({
      data: {
        email: `${who}-${fx.tag}@test.local`,
        name: `User ${who}`,
        role: "MENTEE",
        emailVerified: new Date(),
      },
    });
    users[who] = { id: user.id, token: (await createSession(user.id)).sessionToken };
  }

  const org = await prisma.organization.create({
    data: {
      name: `Monitoring Org ${fx.tag}`,
      slug: `monitoring-org-${fx.tag}`,
      type: "EDUCATION",
      members: {
        create: [
          { userId: users.admin.id, role: "ADMIN" },
          { userId: users.mentorA.id, role: "MENTOR" },
          { userId: users.mentorB.id, role: "MENTOR" },
          { userId: users.mentorEmpty.id, role: "MENTOR" },
          { userId: users.learnerOne.id, role: "LEARNER" },
          { userId: users.learnerTwo.id, role: "LEARNER" },
        ],
      },
    },
  });
  orgId = org.id;

  const otherOrg = await prisma.organization.create({
    data: {
      name: `Other Org ${fx.tag}`,
      slug: `other-org-${fx.tag}`,
      type: "COMPANY",
      members: {
        create: [{ userId: users.mentorA.id, role: "MENTOR" }],
      },
    },
  });
  otherOrgId = otherOrg.id;

  const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const archivedClass = await prisma.teachingClass.create({
    data: {
      name: "Archived Cohort",
      joinCode: `ARCH-${fx.tag}`,
      teacherId: users.mentorB.id,
      organizationId: orgId,
      archivedAt: tenDaysAgo,
    },
  });
  archivedClassId = archivedClass.id;

  await prisma.teachingClass.create({
    data: {
      name: "External Org Team",
      joinCode: `EXT-${fx.tag}`,
      teacherId: users.mentorA.id,
      organizationId: otherOrgId,
      courses: { create: { courseId: fx.course.id, order: 0 } },
      members: { create: { userId: users.learnerTwo.id } },
    },
  });

  const classA = await prisma.teachingClass.create({
    data: {
      name: "Cohort Alpha",
      joinCode: `ALPHA-${fx.tag}`,
      teacherId: users.mentorA.id,
      organizationId: orgId,
      courses: { create: { courseId: fx.course.id, order: 0 } },
      members: { create: { userId: users.learnerOne.id, joinedAt: tenDaysAgo } },
      dueDates: { create: { moduleId: fx.chapterA.moduleId!, dueAt: yesterday } },
    },
  });
  classAId = classA.id;

  const classB = await prisma.teachingClass.create({
    data: {
      name: "Cohort Beta",
      joinCode: `BETA-${fx.tag}`,
      teacherId: users.mentorB.id,
      organizationId: orgId,
      courses: { create: { courseId: fx.course.id, order: 0 } },
      members: { create: { userId: users.learnerTwo.id } },
    },
  });
  classBId = classB.id;

  await prisma.enrollment.create({
    data: {
      userId: users.learnerOne.id,
      courseId: fx.course.id,
      lifecycle: "ACTIVE",
      status: "IN_PROGRESS",
      percentComplete: 40,
      pendingReviews: 2,
      lastActiveAt: tenDaysAgo,
    },
  });

  await prisma.enrollment.create({
    data: {
      userId: users.learnerTwo.id,
      courseId: fx.course.id,
      lifecycle: "ACTIVE",
      status: "IN_PROGRESS",
      percentComplete: 80,
      pendingReviews: 0,
      lastActiveAt: new Date(),
    },
  });

  await prisma.helpThread.create({
    data: {
      courseId: fx.course.id,
      menteeId: users.learnerOne.id,
      status: "OPEN",
      kind: "QUESTION",
      messages: {
        create: {
          authorId: users.learnerOne.id,
          body: "Stuck on chapter A",
        },
      },
    },
  });
});

afterAll(async () => {
  await prisma.helpThread.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.teachingClass.deleteMany({ where: { organizationId: { in: [orgId, otherOrgId] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
  const userIds = Object.values(users).map((u) => u.id);
  await prisma.enrollment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await fx.cleanup();
});

describe("GET /api/v1/organizations/:organizationId/monitoring", () => {
  it("returns 401 without authentication", async () => {
    const res = await request(app).get(`/api/v1/organizations/${orgId}/monitoring`);
    expect(res.status).toBe(401);
  });

  it("returns 403 for a LEARNER in the organization", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/monitoring`)
      .set(as("learnerOne"));
    expect(res.status).toBe(403);
  });

  it("returns 404 for a non-member or unknown organization", async () => {
    const nonMember = await request(app)
      .get(`/api/v1/organizations/${orgId}/monitoring`)
      .set(as("stranger"));
    expect(nonMember.status).toBe(404);

    const missing = await request(app)
      .get("/api/v1/organizations/nonexistent-org-id/monitoring")
      .set(as("admin"));
    expect(missing.status).toBe(404);
  });

  it("returns empty monitoring state for a MENTOR with no classes in the organization", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/monitoring`)
      .set(as("mentorEmpty"));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      organizationId: orgId,
      viewerRole: "MENTOR",
      classes: [],
      learners: [],
      summary: {
        classCount: 0,
        learnerCount: 0,
        avgProgress: 0,
        overdueCount: 0,
        inactive7dCount: 0,
        pendingReviews: 0,
        openHelpThreads: 0,
      },
    });
  });

  it("returns only the mentor's own classes in this organization for MENTOR", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/monitoring`)
      .set(as("mentorA"));
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.viewerRole).toBe("MENTOR");
    expect(data.classes).toHaveLength(1);
    expect(data.classes[0]).toMatchObject({
      classId: classAId,
      className: "Cohort Alpha",
      learnerCount: 1,
      avgProgress: 40,
      overdueCount: 1,
      inactive7dCount: 1,
      pendingReviews: 2,
      openHelpThreads: 1,
      classHref: `/classes/${classAId}`,
    });
    expect(data.summary).toMatchObject({
      classCount: 1,
      learnerCount: 1,
      avgProgress: 40,
      overdueCount: 1,
      inactive7dCount: 1,
      pendingReviews: 2,
      openHelpThreads: 1,
    });
    expect(data.learners).toHaveLength(1);
    expect(data.learners[0]).toMatchObject({
      userId: users.learnerOne.id,
      classId: classAId,
      overdueCount: 1,
      pendingReviews: 2,
      openHelpThreads: 1,
      links: {
        learnerHref: `/learners/${users.learnerOne.id}`,
        classHref: `/classes/${classAId}`,
        reviewHref: "/review",
      },
    });
    expect(data.learners[0].reasons).toEqual(
      expect.arrayContaining(["pending_review", "open_help", "overdue", "inactive_7d"]),
    );
  });

  it("returns all org classes for ADMIN with active classes ordered before archived", async () => {
    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/monitoring`)
      .set(as("admin"));
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.viewerRole).toBe("ADMIN");
    expect(data.classes).toHaveLength(3);
    expect(data.classes.map((c: { classId: string }) => c.classId)).toEqual(
      expect.arrayContaining([classAId, classBId, archivedClassId]),
    );
    expect(data.classes[data.classes.length - 1]).toMatchObject({
      classId: archivedClassId,
      archived: true,
    });
    expect(data.summary).toMatchObject({
      classCount: 3,
      learnerCount: 2,
      avgProgress: 60,
      overdueCount: 1,
      inactive7dCount: 1,
      pendingReviews: 2,
      openHelpThreads: 1,
    });
    expect(data.learners).toHaveLength(1);
    expect(data.learners[0].userId).toBe(users.learnerOne.id);
  });
});
