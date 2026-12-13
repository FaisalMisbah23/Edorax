import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { createCourseFixture } from "../helpers/fixtures.js";

const app = createApp();

let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let mentorToken = "";
let otherMentorToken = "";
let otherMentorId = "";
let secondLearnerId = "";
let secondEnrollmentId = "";
let classId = "";
let otherClassId = "";
let emptyCourseSlug = "";
let emptyCourseId = "";

beforeAll(async () => {
  fx = await createCourseFixture();
  mentorToken = (await createSession(fx.mentor.id)).sessionToken;

  const otherMentor = await prisma.user.create({
    data: {
      email: `other-mentor-${fx.tag}@test.local`,
      name: "Other Mentor",
      role: "MENTOR",
      emailVerified: new Date(),
    },
  });
  otherMentorId = otherMentor.id;
  otherMentorToken = (await createSession(otherMentor.id)).sessionToken;

  const secondLearner = await prisma.user.create({
    data: {
      email: `learner2-${fx.tag}@test.local`,
      name: "Second Learner",
      role: "MENTEE",
      emailVerified: new Date(),
    },
  });
  secondLearnerId = secondLearner.id;

  const secondEnrollment = await prisma.enrollment.create({
    data: {
      courseId: fx.course.id,
      userId: secondLearner.id,
      lifecycle: "ACTIVE",
      status: "IN_PROGRESS",
      source: "DIRECT",
      startedAt: new Date(),
    },
  });
  secondEnrollmentId = secondEnrollment.id;

  const teachingClass = await prisma.teachingClass.create({
    data: {
      name: `Cohort Alpha ${fx.tag}`,
      joinCode: `ALPHA-${fx.tag}`,
      teacherId: fx.mentor.id,
      courses: { create: { courseId: fx.course.id, order: 1 } },
      members: { create: { userId: fx.learner.id } },
    },
  });
  classId = teachingClass.id;

  const unrelatedClass = await prisma.teachingClass.create({
    data: {
      name: `Unrelated ${fx.tag}`,
      joinCode: `UNREL-${fx.tag}`,
      teacherId: fx.mentor.id,
    },
  });
  otherClassId = unrelatedClass.id;

  emptyCourseSlug = `empty-diag-${fx.tag}`;
  const emptyCourse = await prisma.course.create({
    data: {
      slug: emptyCourseSlug,
      title: `Empty Diag ${fx.tag}`,
      status: "PUBLISHED",
      mentorId: fx.mentor.id,
      publishedAt: new Date(),
    },
  });
  emptyCourseId = emptyCourse.id;

  // Chapter A progress: fx.learner completed (600s, 8/10), secondLearner dropped off in-progress (1200s, 2/10)
  await prisma.chapterProgress.createMany({
    data: [
      {
        enrollmentId: fx.enrollment.id,
        chapterId: fx.chapterA.id,
        status: "COMPLETED",
        score: 8,
        maxScore: 10,
        timeSpentSeconds: 600,
        startedAt: new Date(),
        completedAt: new Date(),
      },
      {
        enrollmentId: secondEnrollmentId,
        chapterId: fx.chapterA.id,
        status: "IN_PROGRESS",
        score: 2,
        maxScore: 10,
        timeSpentSeconds: 1200,
        startedAt: new Date(),
      },
    ],
  });

  // Chapter B progress: fx.learner in progress (300s), secondLearner not started
  await prisma.chapterProgress.create({
    data: {
      enrollmentId: fx.enrollment.id,
      chapterId: fx.chapterB.id,
      status: "IN_PROGRESS",
      score: 0,
      maxScore: 10,
      timeSpentSeconds: 300,
      startedAt: new Date(),
    },
  });

  // Responses on quizBlock (Chapter A): fx.learner fails once then passes; secondLearner fails twice
  await prisma.response.createMany({
    data: [
      {
        blockId: fx.quizBlock.id,
        userId: fx.learner.id,
        enrollmentId: fx.enrollment.id,
        attempt: 1,
        status: "AUTO_GRADED",
        payload: { selectedOptionIds: ["b"] },
        score: 0,
        maxScore: 10,
        isCorrect: false,
      },
      {
        blockId: fx.quizBlock.id,
        userId: fx.learner.id,
        enrollmentId: fx.enrollment.id,
        attempt: 2,
        status: "AUTO_GRADED",
        payload: { selectedOptionIds: ["a"] },
        score: 10,
        maxScore: 10,
        isCorrect: true,
      },
      {
        blockId: fx.quizBlock.id,
        userId: secondLearnerId,
        enrollmentId: secondEnrollmentId,
        attempt: 1,
        status: "AUTO_GRADED",
        payload: { selectedOptionIds: ["b"] },
        score: 0,
        maxScore: 10,
        isCorrect: false,
      },
      {
        blockId: fx.quizBlock.id,
        userId: secondLearnerId,
        enrollmentId: secondEnrollmentId,
        attempt: 2,
        status: "AUTO_GRADED",
        payload: { selectedOptionIds: ["b"] },
        score: 0,
        maxScore: 10,
        isCorrect: false,
      },
    ],
  });

  // Responses on Chapter B block 1: fx.learner passes first try (no fail, no retry)
  const chapterBBlock = fx.quizChapterBlocks[0]!;
  await prisma.response.create({
    data: {
      blockId: chapterBBlock.id,
      userId: fx.learner.id,
      enrollmentId: fx.enrollment.id,
      attempt: 1,
      status: "AUTO_GRADED",
      payload: { selectedOptionIds: ["a"] },
      score: 10,
      maxScore: 10,
      isCorrect: true,
    },
  });

  // HelpThreads: 1 open on Chapter A quizBlock from secondLearner, 1 resolved on Chapter A from fx.learner
  await prisma.helpThread.createMany({
    data: [
      {
        courseId: fx.course.id,
        chapterId: fx.chapterA.id,
        blockId: fx.quizBlock.id,
        menteeId: secondLearnerId,
        status: "OPEN",
        kind: "QUESTION",
      },
      {
        courseId: fx.course.id,
        chapterId: fx.chapterA.id,
        menteeId: fx.learner.id,
        status: "RESOLVED",
        kind: "QUESTION",
      },
    ],
  });
});

afterAll(async () => {
  await prisma.helpThread.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.teachingClass.deleteMany({ where: { id: { in: [classId, otherClassId] } } });
  await prisma.course.deleteMany({ where: { id: emptyCourseId } });
  await prisma.session.deleteMany({ where: { userId: { in: [otherMentorId, secondLearnerId] } } });
  await fx.cleanup();
  await prisma.user.deleteMany({ where: { id: { in: [otherMentorId, secondLearnerId] } } });
});

describe("GET /api/v1/teach/courses/:courseSlug/diagnostics", () => {
  it("rejects non-instructors with 403", async () => {
    const res = await request(app)
      .get(`/api/v1/teach/courses/${fx.course.slug}/diagnostics`)
      .set("Authorization", `Bearer ${fx.learnerToken}`);
    expect(res.status).toBe(403);
  });

  it("rejects another mentor who does not teach the course with 403", async () => {
    const res = await request(app)
      .get(`/api/v1/teach/courses/${fx.course.slug}/diagnostics`)
      .set("Authorization", `Bearer ${otherMentorToken}`);
    expect(res.status).toBe(403);
  });

  it("returns 404 for unknown course or unlinked classId", async () => {
    const missingCourse = await request(app)
      .get("/api/v1/teach/courses/does-not-exist-xyz/diagnostics")
      .set("Authorization", `Bearer ${mentorToken}`);
    expect(missingCourse.status).toBe(404);

    const badClass = await request(app)
      .get(`/api/v1/teach/courses/${fx.course.slug}/diagnostics?classId=${otherClassId}`)
      .set("Authorization", `Bearer ${mentorToken}`);
    expect(badClass.status).toBe(404);
  });

  it("returns empty diagnostics for a course with no chapters or enrollments", async () => {
    const res = await request(app)
      .get(`/api/v1/teach/courses/${emptyCourseSlug}/diagnostics`)
      .set("Authorization", `Bearer ${mentorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.enrolledCount).toBe(0);
    expect(res.body.data.chapters).toEqual([]);
    expect(res.body.data.hardestBlocks).toEqual([]);
  });

  it("computes course-wide chapter struggle metrics and ranks hardest blocks", async () => {
    const res = await request(app)
      .get(`/api/v1/teach/courses/${fx.course.slug}/diagnostics`)
      .set("Authorization", `Bearer ${mentorToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.enrolledCount).toBe(2);
    expect(data.selectedClassId).toBeNull();
    expect(data.classes).toHaveLength(1);
    expect(data.classes[0].id).toBe(classId);

    const chA = data.chapters.find((c: { chapterId: string }) => c.chapterId === fx.chapterA.id);
    expect(chA).toBeDefined();
    expect(chA.startedCount).toBe(2);
    expect(chA.completedCount).toBe(1);
    expect(chA.dropOffCount).toBe(1);
    expect(chA.completionRate).toBe(50);
    expect(chA.avgStudySeconds).toBe(900);
    expect(chA.avgScorePercent).toBe(50);
    expect(chA.attemptsCount).toBe(4);
    expect(chA.failedCount).toBe(3);
    expect(chA.retryCount).toBe(2);
    expect(chA.openHelpThreads).toBe(1);
    expect(chA.totalHelpThreads).toBe(2);
    expect(chA.struggleScore).toBeGreaterThan(0);

    expect(data.hardestBlocks.length).toBeGreaterThanOrEqual(2);
    const topBlock = data.hardestBlocks[0];
    expect(topBlock.blockId).toBe(fx.quizBlock.id);
    expect(topBlock.attempts).toBe(4);
    expect(topBlock.uniqueLearners).toBe(2);
    expect(topBlock.failedAttempts).toBe(3);
    expect(topBlock.retryAttempts).toBe(2);
    expect(topBlock.failRate).toBe(75);
    expect(topBlock.retryRate).toBe(50);
    expect(topBlock.openHelpThreads).toBe(1);
  });

  it("filters metrics by classId when provided", async () => {
    const res = await request(app)
      .get(`/api/v1/teach/courses/${fx.course.slug}/diagnostics?classId=${classId}`)
      .set("Authorization", `Bearer ${mentorToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.selectedClassId).toBe(classId);
    expect(data.enrolledCount).toBe(1);

    const chA = data.chapters.find((c: { chapterId: string }) => c.chapterId === fx.chapterA.id);
    expect(chA.startedCount).toBe(1);
    expect(chA.completedCount).toBe(1);
    expect(chA.dropOffCount).toBe(0);
    expect(chA.completionRate).toBe(100);
    expect(chA.avgStudySeconds).toBe(600);
    expect(chA.attemptsCount).toBe(2);
    expect(chA.failedCount).toBe(1);
    expect(chA.openHelpThreads).toBe(0);
    expect(chA.totalHelpThreads).toBe(1);
  });
});
