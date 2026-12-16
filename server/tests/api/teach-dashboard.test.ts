import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { createCourseFixture } from "../helpers/fixtures.js";

const app = createApp();
const DAY = 24 * 60 * 60 * 1000;

let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let mentorToken = "";
let outsiderToken = "";
let classId = "";
const extraUserIds: string[] = [];

beforeAll(async () => {
  fx = await createCourseFixture();
  mentorToken = (await createSession(fx.mentor.id)).sessionToken;

  const outsider = await prisma.user.create({
    data: { email: `outsider-dash-${fx.tag}@test.local`, name: "Outsider Mentor", role: "MENTOR", emailVerified: new Date() },
  });
  extraUserIds.push(outsider.id);
  outsiderToken = (await createSession(outsider.id)).sessionToken;

  const inactiveLearner = await prisma.user.create({
    data: { email: `inactive-dash-${fx.tag}@test.local`, name: "Inactive Learner", role: "MENTEE", emailVerified: new Date() },
  });
  extraUserIds.push(inactiveLearner.id);

  // Active learner with pending reviews, help question, and a completed chapter.
  await prisma.enrollment.update({
    where: { id: fx.enrollment.id },
    data: { lastActiveAt: new Date(), percentComplete: 50, pendingReviews: 2, status: "IN_PROGRESS" },
  });

  // Inactive learner (12 days ago).
  await prisma.enrollment.create({
    data: {
      courseId: fx.course.id,
      userId: inactiveLearner.id,
      lifecycle: "ACTIVE",
      source: "DIRECT",
      status: "IN_PROGRESS",
      percentComplete: 10,
      lastActiveAt: new Date(Date.now() - 12 * DAY),
    },
  });

  // Completed chapter activity for fx.learner.
  await prisma.chapterProgress.create({
    data: {
      enrollmentId: fx.enrollment.id,
      chapterId: fx.chapterA.id,
      status: "COMPLETED",
      blocksCompleted: 1,
      blocksTotal: 1,
      completedAt: new Date(Date.now() - 60 * 1000),
    },
  });

  // Open help thread waiting on mentor.
  const thread = await prisma.helpThread.create({
    data: { courseId: fx.course.id, chapterId: fx.chapterB.id, menteeId: fx.learner.id, status: "OPEN", kind: "QUESTION" },
  });
  await prisma.helpMessage.create({
    data: { threadId: thread.id, authorId: fx.learner.id, body: "Stuck on chapter B" },
  });

  // Active class with a past due date on the module (chapterB is not completed -> overdue).
  const cls = await prisma.teachingClass.create({
    data: {
      name: `Cohort ${fx.tag}`,
      joinCode: `D${fx.tag}`.replace(/[^A-Z2-9]/gi, "A").toUpperCase().slice(0, 8),
      teacherId: fx.mentor.id,
      courses: { create: [{ courseId: fx.course.id, order: 0 }] },
      members: { create: [{ userId: fx.learner.id }] },
      dueDates: { create: [{ moduleId: fx.chapterA.moduleId!, dueAt: new Date(Date.now() - 2 * DAY) }] },
    },
  });
  classId = cls.id;
});

afterAll(async () => {
  if (classId) await prisma.teachingClass.deleteMany({ where: { id: classId } });
  await prisma.helpThread.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.chapterProgress.deleteMany({ where: { enrollmentId: fx.enrollment.id } });
  await prisma.enrollment.deleteMany({ where: { userId: { in: extraUserIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: extraUserIds } } });
  await prisma.user.deleteMany({ where: { id: { in: extraUserIds } } });
  await fx.cleanup();
});

describe("GET /api/v1/teach/dashboard", () => {
  it("rejects unauthenticated requests with 401 and learners with 403", async () => {
    const anon = await request(app).get("/api/v1/teach/dashboard");
    expect(anon.status).toBe(401);

    const learner = await request(app)
      .get("/api/v1/teach/dashboard")
      .set({ Authorization: `Bearer ${fx.learnerToken}` });
    expect(learner.status).toBe(403);
  });

  it("returns empty dashboard for a mentor with no courses or classes", async () => {
    const res = await request(app)
      .get("/api/v1/teach/dashboard")
      .set({ Authorization: `Bearer ${outsiderToken}` });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      kpis: {
        totalCourses: 0,
        publishedCourses: 0,
        activeClasses: 0,
        totalLearners: 0,
        activeLearners7d: 0,
        averageCompletionPercent: 0,
        pendingReviews: 0,
        openHelpThreads: 0,
        overdueLearners: 0,
      },
      attentionQueue: [],
      classes: [],
      recentActivity: [],
    });
  });

  it("returns KPIs, prioritized attention queue, class snapshots, and recent activity", async () => {
    const res = await request(app)
      .get("/api/v1/teach/dashboard")
      .set({ Authorization: `Bearer ${mentorToken}` });
    expect(res.status).toBe(200);
    const data = res.body.data;

    expect(data.kpis).toMatchObject({
      totalCourses: 1,
      publishedCourses: 1,
      activeClasses: 1,
      totalLearners: 2,
      activeLearners7d: 1,
      averageCompletionPercent: 30,
      pendingReviews: 2,
      openHelpThreads: 1,
      overdueLearners: 1,
    });

    // fx.learner (overdue + waiting-help + waiting-review) must rank above inactiveLearner.
    expect(data.attentionQueue.length).toBe(2);
    expect(data.attentionQueue[0]).toMatchObject({
      userId: fx.learner.id,
      courseSlug: fx.course.slug,
      overdueCount: 1,
      pendingReviews: 2,
      openHelpCount: 1,
      href: `/learners/${fx.learner.id}`,
    });
    expect(data.attentionQueue[0].reasons).toEqual(
      expect.arrayContaining(["overdue", "waiting-help", "waiting-review"]),
    );
    expect(data.attentionQueue[1].reasons).toContain("inactive");

    expect(data.classes).toHaveLength(1);
    expect(data.classes[0]).toMatchObject({
      id: classId,
      memberCount: 1,
      courseCount: 1,
      overdueCount: 1,
      href: `/classes/${classId}`,
    });

    // Activity feed includes both the help request and completed chapter, sorted newest first.
    const kinds = data.recentActivity.map((item: { kind: string }) => item.kind);
    expect(kinds).toEqual(expect.arrayContaining(["help_request", "chapter_completed"]));
    const times = data.recentActivity.map((item: { occurredAt: string }) => new Date(item.occurredAt).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });
});
