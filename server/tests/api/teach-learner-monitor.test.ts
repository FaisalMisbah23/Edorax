import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { utcDateOnly } from "../../src/services/progress/heartbeat.js";
import { createCourseFixture } from "../helpers/fixtures.js";

// Tests for GET /api/v1/teach/learners/:userId/monitor:
// - Auth & role checks (401 unauthenticated, 403 non-instructor)
// - Strict instructor course/class scoping (never leaks another mentor's course, study time, weak areas, or class due dates)
// - 404 for unrelated or unknown learners
// - 14-day study series, weak chapters/blocks, failed capstones, deadlines, timeline, and nudge readiness

const app = createApp();
let fxA: Awaited<ReturnType<typeof createCourseFixture>>;
let fxB: Awaited<ReturnType<typeof createCourseFixture>>;
let mentorAToken = "";
let mentorBToken = "";
let unrelatedMentorId = "";
let unrelatedMentorToken = "";

const createdClassIds: string[] = [];
const createdCapstoneBlockIds: string[] = [];
const extraEnrollmentIds: string[] = [];

beforeAll(async () => {
  fxA = await createCourseFixture();
  fxB = await createCourseFixture();
  mentorAToken = (await createSession(fxA.mentor.id, randomBytes(32).toString("hex"))).sessionToken;
  mentorBToken = (await createSession(fxB.mentor.id, randomBytes(32).toString("hex"))).sessionToken;

  const unrelatedMentor = await prisma.user.create({
    data: { email: `mentor-unrelated-${fxA.tag}@test.local`, name: "Unrelated Mentor", role: "MENTOR", emailVerified: new Date() },
  });
  unrelatedMentorId = unrelatedMentor.id;
  unrelatedMentorToken = (await createSession(unrelatedMentor.id, randomBytes(32).toString("hex"))).sessionToken;

  // Enroll fxA.learner in Mentor B's course too, so we can verify Mentor A never sees Mentor B's data.
  const otherEnrollment = await prisma.enrollment.create({
    data: {
      courseId: fxB.course.id,
      userId: fxA.learner.id,
      lifecycle: "ACTIVE",
      status: "IN_PROGRESS",
      source: "DIRECT",
      percentComplete: 80,
      chaptersCompleted: 1,
      totalScore: 90,
      maxScore: 100,
      startedAt: new Date(),
      lastActiveAt: new Date(),
    },
  });
  extraEnrollmentIds.push(otherEnrollment.id);

  // Add a capstone block to Mentor A's chapter B and Mentor B's chapter A.
  const capstoneBlockA = await prisma.block.create({
    data: { id: `blk-cap-a-${fxA.tag}`, chapterId: fxA.chapterB.id, type: "CAPSTONE_CHECK", order: 10, config: { title: "Capstone A" } },
  });
  const capstoneBlockB = await prisma.block.create({
    data: { id: `blk-cap-b-${fxB.tag}`, chapterId: fxB.chapterA.id, type: "CAPSTONE_CHECK", order: 10, config: { title: "Capstone B" } },
  });
  createdCapstoneBlockIds.push(capstoneBlockA.id, capstoneBlockB.id);

  const now = new Date();
  const today = utcDateOnly(now);
  const twoDaysAgo = new Date(today);
  twoDaysAgo.setUTCDate(twoDaysAgo.getUTCDate() - 2);
  const twentyDaysAgo = new Date(today);
  twentyDaysAgo.setUTCDate(twentyDaysAgo.getUTCDate() - 20);

  // DailyActivity: Mentor A has 1200s today and 600s 2 days ago (plus an out-of-window entry 20d ago).
  // Mentor B has 9999s today, which Mentor A must NOT see.
  await prisma.dailyActivity.createMany({
    data: [
      { enrollmentId: fxA.enrollment.id, date: today, activeSeconds: 1200 },
      { enrollmentId: fxA.enrollment.id, date: twoDaysAgo, activeSeconds: 600 },
      { enrollmentId: fxA.enrollment.id, date: twentyDaysAgo, activeSeconds: 3600 },
      { enrollmentId: otherEnrollment.id, date: today, activeSeconds: 9999 },
    ],
  });

  // ChapterProgress:
  // Mentor A chapterA: completed with high score (90/100 -> NOT weak)
  // Mentor A chapterB: in progress with low score (40/100 -> weak)
  // Mentor B chapterA: low score (10/100 -> must NOT appear for Mentor A)
  await prisma.chapterProgress.createMany({
    data: [
      {
        enrollmentId: fxA.enrollment.id,
        chapterId: fxA.chapterA.id,
        status: "COMPLETED",
        score: 90,
        maxScore: 100,
        timeSpentSeconds: 900,
        startedAt: new Date(now.getTime() - 4 * 60 * 60 * 1000),
        completedAt: new Date(now.getTime() - 3 * 60 * 60 * 1000),
      },
      {
        enrollmentId: fxA.enrollment.id,
        chapterId: fxA.chapterB.id,
        status: "IN_PROGRESS",
        score: 40,
        maxScore: 100,
        timeSpentSeconds: 1500,
        startedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      },
      {
        enrollmentId: otherEnrollment.id,
        chapterId: fxB.chapterA.id,
        status: "IN_PROGRESS",
        score: 10,
        maxScore: 100,
        timeSpentSeconds: 500,
        startedAt: new Date(now.getTime() - 60 * 60 * 1000),
      },
    ],
  });

  // Responses:
  // Mentor A quizBlock: 2 attempts, latest is wrong -> weak block
  // Mentor B quizBlock: wrong -> must NOT appear for Mentor A
  await prisma.response.createMany({
    data: [
      {
        blockId: fxA.quizBlock.id,
        userId: fxA.learner.id,
        enrollmentId: fxA.enrollment.id,
        attempt: 1,
        status: "AUTO_GRADED",
        payload: { selectedOptionIds: ["b"] },
        score: 0,
        maxScore: 1,
        isCorrect: false,
        submittedAt: new Date(now.getTime() - 90 * 60 * 1000),
      },
      {
        blockId: fxA.quizBlock.id,
        userId: fxA.learner.id,
        enrollmentId: fxA.enrollment.id,
        attempt: 2,
        status: "NEEDS_REVISION",
        payload: { selectedOptionIds: ["b"] },
        score: 0,
        maxScore: 1,
        isCorrect: false,
        submittedAt: new Date(now.getTime() - 45 * 60 * 1000),
      },
      {
        blockId: fxB.quizBlock.id,
        userId: fxA.learner.id,
        enrollmentId: otherEnrollment.id,
        attempt: 1,
        status: "AUTO_GRADED",
        payload: { selectedOptionIds: ["b"] },
        score: 0,
        maxScore: 1,
        isCorrect: false,
        submittedAt: new Date(now.getTime() - 30 * 60 * 1000),
      },
    ],
  });

  // Capstone checks:
  // Mentor A capstoneBlockA: FAILED check -> weak capstone
  // Mentor B capstoneBlockB: FAILED check -> must NOT appear for Mentor A
  await prisma.capstoneCheck.createMany({
    data: [
      {
        blockId: capstoneBlockA.id,
        userId: fxA.learner.id,
        enrollmentId: fxA.enrollment.id,
        attempt: 1,
        status: "FAILED",
        repoUrl: "https://github.com/example/repo-a",
        packId: "pack-a",
        packVersion: 1,
        percent: 35,
        completed: false,
        error: "Build failed on test suite",
        createdAt: new Date(now.getTime() - 20 * 60 * 1000),
      },
      {
        blockId: capstoneBlockB.id,
        userId: fxA.learner.id,
        enrollmentId: otherEnrollment.id,
        attempt: 1,
        status: "FAILED",
        repoUrl: "https://github.com/example/repo-b",
        packId: "pack-b",
        packVersion: 1,
        percent: 20,
        completed: false,
        error: "Secret other course failure",
        createdAt: new Date(now.getTime() - 10 * 60 * 1000),
      },
    ],
  });

  // Study sessions in Mentor A and Mentor B
  await prisma.studySession.createMany({
    data: [
      {
        enrollmentId: fxA.enrollment.id,
        chapterId: fxA.chapterB.id,
        status: "ENDED",
        startedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
        endedAt: new Date(now.getTime() - 70 * 60 * 1000),
        activeSeconds: 1200,
      },
      {
        enrollmentId: otherEnrollment.id,
        chapterId: fxB.chapterA.id,
        status: "ENDED",
        startedAt: new Date(now.getTime() - 15 * 60 * 1000),
        endedAt: new Date(now.getTime() - 5 * 60 * 1000),
        activeSeconds: 600,
      },
    ],
  });

  // Classes & due dates:
  // Mentor A class with overdue module 1 (chapterA done, chapterB not done)
  // Mentor B class with overdue module 1 -> must NOT appear for Mentor A
  const moduleA = await prisma.module.findFirstOrThrow({ where: { courseId: fxA.course.id } });
  const moduleB = await prisma.module.findFirstOrThrow({ where: { courseId: fxB.course.id } });

  const classA = await prisma.teachingClass.create({
    data: {
      name: `Cohort A ${fxA.tag}`,
      joinCode: `CA${fxA.tag.slice(0, 6).toUpperCase()}`,
      teacherId: fxA.mentor.id,
      courses: { create: { courseId: fxA.course.id } },
      members: { create: { userId: fxA.learner.id } },
      dueDates: { create: { moduleId: moduleA.id, dueAt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    },
  });
  const classB = await prisma.teachingClass.create({
    data: {
      name: `Cohort B ${fxB.tag}`,
      joinCode: `CB${fxB.tag.slice(0, 6).toUpperCase()}`,
      teacherId: fxB.mentor.id,
      courses: { create: { courseId: fxB.course.id } },
      members: { create: { userId: fxA.learner.id } },
      dueDates: { create: { moduleId: moduleB.id, dueAt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    },
  });
  createdClassIds.push(classA.id, classB.id);

  await prisma.enrollment.update({
    where: { id: fxA.enrollment.id },
    data: { percentComplete: 50, chaptersCompleted: 1, totalScore: 130, maxScore: 200, lastActiveAt: now },
  });
});

afterAll(async () => {
  await prisma.teachingClass.deleteMany({ where: { id: { in: createdClassIds } } });
  await prisma.capstoneCheck.deleteMany({ where: { blockId: { in: createdCapstoneBlockIds } } });
  await prisma.block.deleteMany({ where: { id: { in: createdCapstoneBlockIds } } });
  await prisma.dailyActivity.deleteMany({ where: { enrollmentId: { in: extraEnrollmentIds } } });
  await prisma.studySession.deleteMany({ where: { enrollmentId: { in: extraEnrollmentIds } } });
  await prisma.chapterProgress.deleteMany({ where: { enrollmentId: { in: extraEnrollmentIds } } });
  await prisma.response.deleteMany({ where: { enrollmentId: { in: extraEnrollmentIds } } });
  await prisma.enrollment.deleteMany({ where: { id: { in: extraEnrollmentIds } } });
  await prisma.session.deleteMany({ where: { userId: unrelatedMentorId } });
  await prisma.user.deleteMany({ where: { id: unrelatedMentorId } });
  await fxB.cleanup();
  await fxA.cleanup();
});

const asMentorA = () => ({ Authorization: `Bearer ${mentorAToken}` });
const asMentorB = () => ({ Authorization: `Bearer ${mentorBToken}` });
const asUnrelatedMentor = () => ({ Authorization: `Bearer ${unrelatedMentorToken}` });
const asLearner = () => ({ Authorization: `Bearer ${fxA.learnerToken}` });

describe("GET /api/v1/teach/learners/:userId/monitor", () => {
  it("enforces authentication and instructor role", async () => {
    const unauth = await request(app).get(`/api/v1/teach/learners/${fxA.learner.id}/monitor`);
    expect(unauth.status).toBe(401);

    const forbidden = await request(app).get(`/api/v1/teach/learners/${fxA.learner.id}/monitor`).set(asLearner());
    expect(forbidden.status).toBe(403);
  });

  it("returns 404 for an unrelated instructor or unknown learner", async () => {
    const unrelated = await request(app)
      .get(`/api/v1/teach/learners/${fxA.learner.id}/monitor`)
      .set(asUnrelatedMentor());
    expect(unrelated.status).toBe(404);

    const missing = await request(app)
      .get("/api/v1/teach/learners/non-existent-learner-id/monitor")
      .set(asMentorA());
    expect(missing.status).toBe(404);
  });

  it("returns deep monitor diagnostics strictly scoped to courses taught by the caller", async () => {
    const res = await request(app)
      .get(`/api/v1/teach/learners/${fxA.learner.id}/monitor`)
      .set(asMentorA());

    expect(res.status).toBe(200);
    const data = res.body.data;

    // Learner identity and enrollment scoping: ONLY Mentor A's course, never Mentor B's
    expect(data.learner).toMatchObject({ id: fxA.learner.id, email: fxA.learner.email });
    expect(data.enrollments).toHaveLength(1);
    expect(data.enrollments[0]).toMatchObject({
      enrollmentId: fxA.enrollment.id,
      courseId: fxA.course.id,
      courseSlug: fxA.course.slug,
      percentComplete: 50,
      canNudge: true,
      nudgedRecently: false,
    });

    // 14-day study series: 1200 + 600 = 1800s (excludes 20d-old 3600s and excludes Mentor B's 9999s)
    expect(data.studySeries.days).toHaveLength(14);
    expect(data.studySeries.totalSeconds).toBe(1800);
    expect(data.summary.studySeconds14d).toBe(1800);
    expect(data.summary.activeDays14d).toBe(2);

    // Weak chapters: only Mentor A's chapterB (40/100), NOT chapterA (90/100), NOT Mentor B's chapter
    expect(data.weakAreas.chapters).toHaveLength(1);
    expect(data.weakAreas.chapters[0]).toMatchObject({
      courseId: fxA.course.id,
      chapterId: fxA.chapterB.id,
      scorePercent: 40,
    });

    // Weak blocks: only Mentor A's quizBlock with 2 attempts
    expect(data.weakAreas.blocks).toHaveLength(1);
    expect(data.weakAreas.blocks[0]).toMatchObject({
      courseId: fxA.course.id,
      blockId: fxA.quizBlock.id,
      attempts: 2,
      latestStatus: "NEEDS_REVISION",
    });

    // Failed capstones: only Mentor A's capstone, never Mentor B's
    expect(data.weakAreas.capstones).toHaveLength(1);
    expect(data.weakAreas.capstones[0]).toMatchObject({
      courseId: fxA.course.id,
      status: "FAILED",
      error: "Build failed on test suite",
    });

    // Deadlines: only Mentor A's overdue class module deadline, never Mentor B's cohort
    expect(data.deadlines).toHaveLength(1);
    expect(data.deadlines[0]).toMatchObject({
      courseId: fxA.course.id,
      status: "overdue",
      completedChapters: 1,
      totalChapters: 2,
    });
    expect(data.summary.overdueDeadlines).toBe(1);

    // Timeline: strictly Mentor A's course events, sorted newest-first
    expect(data.timeline.length).toBeGreaterThanOrEqual(4);
    expect(data.timeline.every((ev: { courseId: string }) => ev.courseId === fxA.course.id)).toBe(true);
    for (let i = 1; i < data.timeline.length; i += 1) {
      expect(data.timeline[i - 1].occurredAt >= data.timeline[i].occurredAt).toBe(true);
    }

    // Conversely, Mentor B sees ONLY Mentor B's course and 9999s study time
    const resB = await request(app)
      .get(`/api/v1/teach/learners/${fxA.learner.id}/monitor`)
      .set(asMentorB());
    expect(resB.status).toBe(200);
    expect(resB.body.data.enrollments).toHaveLength(1);
    expect(resB.body.data.enrollments[0].courseId).toBe(fxB.course.id);
    expect(resB.body.data.studySeries.totalSeconds).toBe(9999);
    expect(resB.body.data.deadlines).toHaveLength(1);
    expect(resB.body.data.deadlines[0].courseId).toBe(fxB.course.id);
  });

  it("reflects nudge cooldown when lastNudgeSentAt is within 24 hours", async () => {
    await prisma.enrollment.update({
      where: { id: fxA.enrollment.id },
      data: { lastNudgeSentAt: new Date() },
    });
    try {
      const res = await request(app)
        .get(`/api/v1/teach/learners/${fxA.learner.id}/monitor`)
        .set(asMentorA());
      expect(res.status).toBe(200);
      expect(res.body.data.enrollments[0]).toMatchObject({
        nudgedRecently: true,
        canNudge: false,
      });
    } finally {
      await prisma.enrollment.update({
        where: { id: fxA.enrollment.id },
        data: { lastNudgeSentAt: null },
      });
    }
  });
});
