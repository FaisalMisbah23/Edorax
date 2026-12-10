import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { createCourseFixture } from "../helpers/fixtures.js";

// The Courses overview: learner numbers and the private scores per course, with the weakest
// chapters, for the instructor's own courses only.

const app = createApp();
const DAY = 24 * 60 * 60 * 1000;
let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let mentorToken = "";
let outsiderToken = "";
const userIds: string[] = [];

beforeAll(async () => {
  fx = await createCourseFixture();
  mentorToken = (await createSession(fx.mentor.id)).sessionToken;
  const outsider = await prisma.user.create({ data: { email: `outsider-ov-${fx.tag}@test.local`, name: "Other", role: "MENTOR", emailVerified: new Date() } });
  userIds.push(outsider.id);
  outsiderToken = (await createSession(outsider.id)).sessionToken;

  await prisma.enrollment.update({ where: { id: fx.enrollment.id }, data: { lastActiveAt: new Date(), percentComplete: 50, pendingReviews: 2 } });
  const done = await prisma.user.create({ data: { email: `done-ov-${fx.tag}@test.local`, name: "Done", role: "MENTEE", emailVerified: new Date() } });
  const quiet = await prisma.user.create({ data: { email: `quiet-ov-${fx.tag}@test.local`, name: "Quiet", role: "MENTEE", emailVerified: new Date() } });
  userIds.push(done.id, quiet.id);
  const doneEnrollment = await prisma.enrollment.create({
    data: { courseId: fx.course.id, userId: done.id, lifecycle: "ACTIVE", source: "DIRECT", status: "COMPLETED", percentComplete: 100, lastActiveAt: new Date(Date.now() - 20 * DAY) },
  });
  await prisma.enrollment.create({ data: { courseId: fx.course.id, userId: quiet.id, lifecycle: "ACTIVE", source: "DIRECT", status: "IN_PROGRESS", percentComplete: 0 } });
  await prisma.certificate.create({
    data: { code: `OV${fx.tag}`.slice(0, 32), userId: done.id, courseId: fx.course.id, enrollmentId: doneEnrollment.id, recipientName: "Done", program: "P", title: "T", issuerName: "I" },
  });

  // Course scores 9 and 6 (average 7.5). Chapter pair scores: A+B scored 4 and 8, B alone 10.
  await prisma.courseScore.create({ data: { courseId: fx.course.id, userId: fx.learner.id, score: 9, comment: "", chaptersCompleted: 2 } });
  await prisma.courseScore.create({ data: { courseId: fx.course.id, userId: done.id, score: 6, comment: "Needs more examples", chaptersCompleted: 2 } });
  await prisma.chapterScore.create({ data: { courseId: fx.course.id, userId: fx.learner.id, chapterId: fx.chapterB.id, firstChapterId: fx.chapterA.id, score: 4 } });
  await prisma.chapterScore.create({ data: { courseId: fx.course.id, userId: done.id, chapterId: fx.chapterB.id, firstChapterId: fx.chapterA.id, score: 8 } });
  await prisma.chapterScore.create({ data: { courseId: fx.course.id, userId: quiet.id, chapterId: fx.chapterB.id, score: 10 } });
  const thread = await prisma.helpThread.create({ data: { courseId: fx.course.id, menteeId: fx.learner.id, status: "OPEN", kind: "QUESTION" } });
  await prisma.helpMessage.create({ data: { threadId: thread.id, authorId: fx.learner.id, body: "Help" } });
});

afterAll(async () => {
  await prisma.helpThread.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.chapterScore.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.courseScore.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.certificate.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.enrollment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await fx.cleanup();
});

describe("GET /api/v1/teach/courses/overview", () => {
  it("counts learners, activity, completions and certificates, and averages the scores", async () => {
    const res = await request(app).get("/api/v1/teach/courses/overview").set({ Authorization: `Bearer ${mentorToken}` });
    expect(res.status).toBe(200);
    const row = res.body.data.courses.find((course: { id: string }) => course.id === fx.course.id);
    expect(row).toMatchObject({
      enrolled: 3,
      active: 1,
      completions: 1,
      certificates: 1,
      averagePercent: 50,
      pendingReviews: 2,
      openQuestions: 1,
      courseScore: { average: 7.5, count: 2 },
      chapterScore: { average: 7.3, count: 3 },
      readiness: "EARLY",
      links: { learners: `/courses/${fx.course.slug}/mentees`, scores: `/courses/${fx.course.slug}/scores` },
    });
    // A pair score counts for both chapters: A has 4 and 8 (6.0), B has 4, 8 and 10 (7.3).
    expect(row.weakestChapters).toEqual([
      { chapterId: fx.chapterA.id, title: "Chapter A", average: 6, count: 2 },
      { chapterId: fx.chapterB.id, title: "Chapter B", average: 7.3, count: 3 },
    ]);
    expect(res.body.data.totals).toMatchObject({ enrolled: 3, completions: 1, certificates: 1, courseScoreAverage: 7.5, courseScoreCount: 2 });
    expect(res.body.data.thresholds).toEqual({ attentionBelow: 7, readyMinScores: 10, readyMinAverage: 8 });
  });

  it("shows other instructors none of it and keeps learners out", async () => {
    const outsider = await request(app).get("/api/v1/teach/courses/overview").set({ Authorization: `Bearer ${outsiderToken}` });
    expect(outsider.status).toBe(200);
    expect(outsider.body.data.courses).toEqual([]);
    expect((await request(app).get("/api/v1/teach/courses/overview").set({ Authorization: `Bearer ${fx.learnerToken}` })).status).toBe(403);
  });
});
