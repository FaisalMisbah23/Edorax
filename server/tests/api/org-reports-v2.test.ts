import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { createCourseFixture } from "../helpers/fixtures.js";

const app = createApp();

let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let tag = "";
let orgId = "";
let classAId = "";
let classBId = "";
let course2Id = "";

const users: Record<
  "admin" | "mentorA" | "mentorB" | "learner1" | "learner2" | "learner3" | "stranger",
  { id: string; email: string; token: string }
> = {} as never;

const as = (who: keyof typeof users) => ({ Authorization: `Bearer ${users[who].token}` });

beforeAll(async () => {
  fx = await createCourseFixture();
  tag = randomUUID().slice(0, 8);

  const specs = [
    ["admin", "Org Admin"],
    ["mentorA", "Mentor Alpha"],
    ["mentorB", "Mentor Beta"],
    ["learner1", "Alice Completed"],
    ["learner2", "Bob Overdue"],
    ["learner3", "Charlie Fresh"],
    ["stranger", "Outside User"],
  ] as const;

  for (const [key, name] of specs) {
    const user = await prisma.user.create({
      data: {
        email: `${key}-${tag}@test.local`,
        name,
        role: "MENTEE",
        emailVerified: new Date(),
      },
    });
    const session = await createSession(user.id);
    users[key] = { id: user.id, email: user.email!, token: session.sessionToken };
  }

  const course2 = await prisma.course.create({
    data: {
      slug: `org-report-c2-${tag}`,
      title: `Second Course ${tag}`,
      status: "PUBLISHED",
      mentorId: users.mentorB.id,
      publishedAt: new Date(),
    },
  });
  course2Id = course2.id;

  const org = await prisma.organization.create({
    data: {
      name: `Reports Org ${tag}`,
      slug: `reports-org-${tag}`,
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
  orgId = org.id;

  const pastDue = new Date(Date.now() - 48 * 60 * 60 * 1000);

  const classA = await prisma.teachingClass.create({
    data: {
      name: "Class Alpha",
      joinCode: `ALPHA${tag.slice(0, 4).toUpperCase()}`,
      teacherId: users.mentorA.id,
      organizationId: orgId,
      courses: { create: [{ courseId: fx.course.id, order: 1 }] },
      members: { create: [{ userId: users.learner1.id }, { userId: users.learner2.id }] },
      dueDates: { create: [{ moduleId: fx.chapterA.moduleId!, dueAt: pastDue }] },
    },
  });
  classAId = classA.id;

  const classB = await prisma.teachingClass.create({
    data: {
      name: "Class Beta",
      joinCode: `BETA${tag.slice(0, 4).toUpperCase()}`,
      teacherId: users.mentorB.id,
      organizationId: orgId,
      courses: { create: [{ courseId: course2Id, order: 1 }] },
      members: { create: [{ userId: users.learner3.id }] },
    },
  });
  classBId = classB.id;

  const activeAt1 = new Date("2026-11-01T10:00:00.000Z");
  const completedAt1 = new Date("2026-11-02T12:00:00.000Z");
  const enrollment1 = await prisma.enrollment.create({
    data: {
      courseId: fx.course.id,
      userId: users.learner1.id,
      lifecycle: "COMPLETED",
      status: "COMPLETED",
      percentComplete: 100,
      totalScore: 80,
      maxScore: 100,
      startedAt: activeAt1,
      lastActiveAt: activeAt1,
      completedAt: completedAt1,
    },
  });

  await prisma.chapterProgress.createMany({
    data: [
      { enrollmentId: enrollment1.id, chapterId: fx.chapterA.id, status: "COMPLETED", completedAt: completedAt1 },
      { enrollmentId: enrollment1.id, chapterId: fx.chapterB.id, status: "COMPLETED", completedAt: completedAt1 },
    ],
  });

  await prisma.certificate.create({
    data: {
      code: `CERT-${tag}`,
      enrollmentId: enrollment1.id,
      userId: users.learner1.id,
      courseId: fx.course.id,
      recipientName: "Alice Completed",
      program: "Core",
      title: fx.course.title,
      issuerName: "Edorax",
    },
  });

  await prisma.dailyActivity.create({
    data: {
      enrollmentId: enrollment1.id,
      date: new Date("2026-11-01T00:00:00.000Z"),
      activeSeconds: 600,
    },
  });

  const activeAt2 = new Date("2026-11-03T09:00:00.000Z");
  const enrollment2 = await prisma.enrollment.create({
    data: {
      courseId: fx.course.id,
      userId: users.learner2.id,
      lifecycle: "ACTIVE",
      status: "IN_PROGRESS",
      percentComplete: 50,
      totalScore: 30,
      maxScore: 50,
      startedAt: activeAt2,
      lastActiveAt: activeAt2,
    },
  });

  // Only chapterA is completed; chapterB is still incomplete so module is overdue.
  await prisma.chapterProgress.create({
    data: {
      enrollmentId: enrollment2.id,
      chapterId: fx.chapterA.id,
      status: "COMPLETED",
      completedAt: activeAt2,
    },
  });
});

afterAll(async () => {
  const userIds = Object.values(users).map((u) => u.id);
  await prisma.certificate.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.dailyActivity.deleteMany({ where: { enrollment: { userId: { in: userIds } } } });
  await prisma.chapterProgress.deleteMany({ where: { enrollment: { userId: { in: userIds } } } });
  await prisma.enrollment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.teachingClass.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
  if (course2Id) await prisma.course.deleteMany({ where: { id: course2Id } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await fx.cleanup();
});

describe("organization reports v2", () => {
  it("returns enriched columns for admin", async () => {
    const res = await request(app).get(`/api/v1/organizations/${orgId}/reports`).set(as("admin"));
    expect(res.status).toBe(200);
    const rows = res.body.data as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(3);

    const alice = rows.find((r) => r.memberId === users.learner1.id);
    expect(alice).toMatchObject({
      memberName: "Alice Completed",
      team: "Class Alpha",
      courseId: fx.course.id,
      progressPercent: 100,
      scorePercent: 80,
      overdueModules: 0,
      timeSpentSeconds: 600,
      certificateIssued: true,
    });
    expect(alice?.lastActiveAt).toBeTruthy();

    const bob = rows.find((r) => r.memberId === users.learner2.id);
    expect(bob).toMatchObject({
      memberName: "Bob Overdue",
      progressPercent: 50,
      scorePercent: 60,
      overdueModules: 1,
      certificateIssued: false,
    });

    const charlie = rows.find((r) => r.memberId === users.learner3.id);
    expect(charlie).toMatchObject({
      memberName: "Charlie Fresh",
      team: "Class Beta",
      courseId: course2Id,
      enrollment: "NOT_ENROLLED",
      progressPercent: 0,
      scorePercent: null,
      overdueModules: 0,
      lastActiveAt: null,
      certificateIssued: false,
    });
  });

  it("supports teamId, courseId, status, search, and combined filters", async () => {
    const byTeam = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?teamId=${classBId}`)
      .set(as("admin"));
    expect(byTeam.status).toBe(200);
    expect(byTeam.body.data).toHaveLength(1);
    expect(byTeam.body.data[0].memberId).toBe(users.learner3.id);

    const byCourse = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?courseId=${fx.course.id}`)
      .set(as("admin"));
    expect(byCourse.status).toBe(200);
    expect(byCourse.body.data).toHaveLength(2);

    const byCompleted = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?status=completed`)
      .set(as("admin"));
    expect(byCompleted.body.data.map((r: { memberId: string }) => r.memberId)).toEqual([users.learner1.id]);

    const byOverdue = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?status=overdue`)
      .set(as("admin"));
    expect(byOverdue.body.data.map((r: { memberId: string }) => r.memberId)).toEqual([users.learner2.id]);

    const byInProgress = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?status=in_progress`)
      .set(as("admin"));
    expect(byInProgress.body.data.map((r: { memberId: string }) => r.memberId)).toEqual([users.learner2.id]);

    const byNotStarted = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?status=not_started`)
      .set(as("admin"));
    expect(byNotStarted.body.data.map((r: { memberId: string }) => r.memberId)).toEqual([users.learner3.id]);

    const bySearch = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?search=learner2-${tag}`)
      .set(as("admin"));
    expect(bySearch.status).toBe(200);
    expect(bySearch.body.data.map((r: { memberId: string }) => r.memberId)).toEqual([users.learner2.id]);

    const combined = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?teamId=${classAId}&status=completed&search=alice`)
      .set(as("admin"));
    expect(combined.status).toBe(200);
    expect(combined.body.data).toHaveLength(1);
    expect(combined.body.data[0].memberId).toBe(users.learner1.id);
  });

  it("exports CSV matching the filtered rows", async () => {
    const csv = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports.csv?status=overdue`)
      .set(as("admin"));
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");

    const lines = csv.text.trim().split(/\r?\n/);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(
      "memberName,email,team,course,enrollment,progressPercent,scorePercent,overdueModules,lastActiveAt,completedAt,timeSpentSeconds,certificateIssued",
    );
    expect(lines[1]).toContain("Bob Overdue");
    expect(lines[1]).not.toContain("Alice Completed");
    expect(lines[1]).not.toContain("Charlie Fresh");
  });

  it("scopes mentors only to classes they teach", async () => {
    const mentorRes = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports`)
      .set(as("mentorA"));
    expect(mentorRes.status).toBe(200);
    const memberIds = mentorRes.body.data.map((r: { memberId: string }) => r.memberId);
    expect(memberIds).toContain(users.learner1.id);
    expect(memberIds).toContain(users.learner2.id);
    expect(memberIds).not.toContain(users.learner3.id);

    // Mentor A cannot bypass scoping by requesting mentor B's classId.
    const crossClassRes = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?teamId=${classBId}`)
      .set(as("mentorA"));
    expect(crossClassRes.status).toBe(200);
    expect(crossClassRes.body.data).toEqual([]);

    const mentorCsv = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports.csv`)
      .set(as("mentorA"));
    expect(mentorCsv.status).toBe(200);
    expect(mentorCsv.text).toContain("Alice Completed");
    expect(mentorCsv.text).not.toContain("Charlie Fresh");

    // Mentor A cannot bypass scoping on CSV export by passing mentor B's classId.
    const crossClassCsv = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports.csv?teamId=${classBId}`)
      .set(as("mentorA"));
    expect(crossClassCsv.status).toBe(200);
    expect(crossClassCsv.text.trim().split(/\r?\n/)).toHaveLength(1);
    expect(crossClassCsv.text).not.toContain("Charlie Fresh");
  });

  it("neutralizes CSV formula injection and escapes commas and quotes", async () => {
    const formulaUser = await prisma.user.create({
      data: {
        email: `formula-${tag}@test.local`,
        name: `=CMD|'calc', "evil"`,
        role: "MENTEE",
        emailVerified: new Date(),
      },
    });
    try {
      await prisma.organizationMember.create({
        data: { organizationId: orgId, userId: formulaUser.id, role: "LEARNER" },
      });
      await prisma.teachingClassMember.create({
        data: { classId: classBId, userId: formulaUser.id },
      });

      const csv = await request(app)
        .get(`/api/v1/organizations/${orgId}/reports.csv?teamId=${classBId}&search=formula-${tag}`)
        .set(as("admin"));
      expect(csv.status).toBe(200);
      const lines = csv.text.trim().split(/\r?\n/);
      expect(lines).toHaveLength(2);
      expect(lines[1]).toContain(`"'=CMD|'calc', ""evil"""`);
    } finally {
      await prisma.teachingClassMember.deleteMany({ where: { userId: formulaUser.id } });
      await prisma.organizationMember.deleteMany({ where: { organizationId: orgId, userId: formulaUser.id } });
      await prisma.user.deleteMany({ where: { id: formulaUser.id } });
    }
  });

  it("forbids learners and hides from non-members, and validates query params", async () => {
    const learnerJson = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports`)
      .set(as("learner1"));
    expect(learnerJson.status).toBe(403);

    const learnerCsv = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports.csv`)
      .set(as("learner1"));
    expect(learnerCsv.status).toBe(403);

    const strangerRes = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports`)
      .set(as("stranger"));
    expect(strangerRes.status).toBe(404);

    const badStatus = await request(app)
      .get(`/api/v1/organizations/${orgId}/reports?status=bogus`)
      .set(as("admin"));
    expect(badStatus.status).toBe(400);
  });
});
