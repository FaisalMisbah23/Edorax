import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { completeChapter, createCourseFixture } from "../helpers/fixtures.js";

// The required 1 to 10 course score: the gate on chapter 3, the save, the mirror into the
// instructor feedback list, and the admin ranking.

const app = createApp();
let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let mentorToken = "";
let adminToken = "";
let adminId = "";
let unratedCourseId = "";
const chapterCSlug = "chapter-c";
const COMMENT = "The pacing was good and the examples made the ideas easy to follow.";

beforeAll(async () => {
  fx = await createCourseFixture();
  const mod = await prisma.module.findFirstOrThrow({ where: { courseId: fx.course.id } });
  await prisma.chapter.create({
    data: { courseId: fx.course.id, moduleId: mod.id, slug: chapterCSlug, title: "Chapter C", order: 3, source: "# C", publishedAt: new Date() },
  });
  mentorToken = (await createSession(fx.mentor.id)).sessionToken;
  const admin = await prisma.user.create({
    data: { email: `admin-${fx.tag}@test.local`, name: "Score Admin", role: "ADMIN", emailVerified: new Date() },
  });
  adminId = admin.id;
  adminToken = (await createSession(admin.id)).sessionToken;
  const unrated = await prisma.course.create({
    data: { slug: `unrated-${fx.tag}`, title: `Unrated ${fx.tag}`, status: "PUBLISHED", mentorId: fx.mentor.id, publishedAt: new Date() },
  });
  unratedCourseId = unrated.id;
});

afterAll(async () => {
  await prisma.course.delete({ where: { id: unratedCourseId } });
  await prisma.session.deleteMany({ where: { userId: adminId } });
  await fx.cleanup();
  await prisma.user.delete({ where: { id: adminId } });
});

const learner = () => ({ Authorization: `Bearer ${fx.learnerToken}` });
const mentor = () => ({ Authorization: `Bearer ${mentorToken}` });
const admin = () => ({ Authorization: `Bearer ${adminToken}` });
const readChapter = (slug: string) =>
  request(app).get(`/api/v1/courses/${fx.course.slug}/chapters/${slug}`).set(learner());

describe("the chapter 3 gate", () => {
  it("never blocks the first chapters", async () => {
    await completeChapter(fx.enrollment.id, fx.chapterA.id);
    await prisma.enrollment.update({ where: { id: fx.enrollment.id }, data: { chaptersCompleted: 1, percentComplete: 33 } });
    const second = await readChapter(fx.chapterB.slug);
    expect(second.status).toBe(200);
    expect(second.body.data.scoreGate ?? null).toBeNull();
    expect(second.body.data.content).not.toBeNull();
  });

  it("refuses a score before two chapters are finished", async () => {
    const res = await request(app)
      .put(`/api/v1/courses/${fx.course.slug}/score`)
      .set(learner())
      .send({ score: 8, comment: COMMENT });
    expect(res.status).toBe(403);
  });

  it("holds chapter 3 back after two chapters, but keeps finished chapters open", async () => {
    await completeChapter(fx.enrollment.id, fx.chapterB.id);
    await prisma.enrollment.update({ where: { id: fx.enrollment.id }, data: { chaptersCompleted: 2, percentComplete: 67 } });

    const third = await readChapter(chapterCSlug);
    expect(third.status).toBe(200);
    expect(third.body.data.content).toBeNull();
    expect(third.body.data.locked).toBe(false);
    expect(third.body.data.scoreGate).toMatchObject({ kind: "COURSE", chaptersCompleted: 2, continueFrom: { slug: fx.chapterB.slug } });

    for (const slug of [fx.chapterA.slug, fx.chapterB.slug]) {
      const done = await readChapter(slug);
      expect(done.status).toBe(200);
      expect(done.body.data.content).not.toBeNull();
    }
    // Holding the chapter back must not start it.
    const started = await prisma.chapterProgress.count({ where: { enrollmentId: fx.enrollment.id, chapter: { slug: chapterCSlug } } });
    expect(started).toBe(0);
  });
});

describe("PUT /api/v1/courses/:courseSlug/score", () => {
  it("validates the score and the comment", async () => {
    const put = (body: object) => request(app).put(`/api/v1/courses/${fx.course.slug}/score`).set(learner()).send(body);
    expect((await put({ score: 0, comment: COMMENT })).status).toBe(400);
    expect((await put({ score: 11, comment: COMMENT })).status).toBe(400);
    expect((await put({ score: 7.5, comment: COMMENT })).status).toBe(400);
    expect((await put({ score: 8, comment: "no" })).status).toBe(400);
    expect((await put({ score: 8 })).status).toBe(400);
  });

  it("does not let the instructor or an unverified account score", async () => {
    const own = await request(app).put(`/api/v1/courses/${fx.course.slug}/score`).set(mentor()).send({ score: 10, comment: COMMENT });
    expect(own.status).toBe(403);
    const unverified = await request(app)
      .put(`/api/v1/courses/${fx.course.slug}/score`)
      .set({ Authorization: `Bearer ${fx.unverifiedToken}` })
      .send({ score: 10, comment: COMMENT });
    expect(unverified.status).toBe(403);
  });

  it("saves the score, opens chapter 3 and puts the comment in the instructor feedback list", async () => {
    const saved = await request(app).put(`/api/v1/courses/${fx.course.slug}/score`).set(learner()).send({ score: 8, comment: COMMENT });
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({ score: 8, comment: COMMENT, chaptersCompleted: 2 });

    const mine = await request(app).get(`/api/v1/courses/${fx.course.slug}/score`).set(learner());
    expect(mine.body.data.score).toMatchObject({ score: 8 });

    const third = await readChapter(chapterCSlug);
    expect(third.body.data.scoreGate ?? null).toBeNull();
    expect(third.body.data.content).not.toBeNull();

    const overview = await request(app).get(`/api/v1/courses/${fx.course.slug}/overview`).set(learner());
    expect(overview.body.data.courseScore).toMatchObject({ score: 8, comment: COMMENT });

    const feedback = await request(app).get("/api/v1/teach/feedback").set(mentor());
    expect(feedback.status).toBe(200);
    const items = feedback.body.data.items.filter((item: { courseTitle: string }) => item.courseTitle === fx.course.title);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ source: "rating", score: 8, scope: "COURSE", status: "OPEN", message: COMMENT });
  });

  it("keeps rating threads out of the question inbox", async () => {
    const inbox = await request(app).get("/api/v1/teach/help/threads").set(mentor());
    expect(inbox.status).toBe(200);
    const kinds = inbox.body.data.threads.map((thread: { kind: string }) => thread.kind);
    expect(kinds).not.toContain("COURSE_RATING");
  });

  it("updates in place, and an update reopens a resolved feedback item", async () => {
    const thread = await prisma.helpThread.findFirstOrThrow({ where: { courseId: fx.course.id, kind: "COURSE_RATING" } });
    const resolved = await request(app).post(`/api/v1/help/threads/${thread.id}/resolve`).set(mentor());
    expect(resolved.status).toBe(200);

    const updated = await request(app)
      .put(`/api/v1/courses/${fx.course.slug}/score`)
      .set(learner())
      .send({ score: 5, comment: "On a second look the later chapters repeat the early ones too much." });
    expect(updated.status).toBe(200);

    expect(await prisma.courseScore.count({ where: { courseId: fx.course.id, userId: fx.learner.id } })).toBe(1);
    expect(await prisma.helpThread.count({ where: { courseId: fx.course.id, kind: "COURSE_RATING" } })).toBe(1);

    const feedback = await request(app).get("/api/v1/teach/feedback").set(mentor());
    const item = feedback.body.data.items.find((entry: { id: string }) => entry.id === thread.id);
    expect(item).toMatchObject({ source: "rating", score: 5, status: "OPEN" });
    expect(item.message).toContain("repeat the early ones");
  });

  it("leaves a resolved item resolved when nothing changed", async () => {
    const thread = await prisma.helpThread.findFirstOrThrow({ where: { courseId: fx.course.id, kind: "COURSE_RATING" } });
    await request(app).post(`/api/v1/help/threads/${thread.id}/resolve`).set(mentor());
    const same = await request(app)
      .put(`/api/v1/courses/${fx.course.slug}/score`)
      .set(learner())
      .send({ score: 5, comment: "On a second look the later chapters repeat the early ones too much." });
    expect(same.status).toBe(200);
    expect((await prisma.helpThread.findUniqueOrThrow({ where: { id: thread.id } })).status).toBe("RESOLVED");
  });
});

describe("GET /api/v1/admin/course-scores", () => {
  it("is for administrators only", async () => {
    expect((await request(app).get("/api/v1/admin/course-scores")).status).toBe(401);
    expect((await request(app).get("/api/v1/admin/course-scores").set(mentor())).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/course-scores").set(learner())).status).toBe(403);
  });

  it("lists every course, rated or not, with count, average and distribution", async () => {
    const res = await request(app).get("/api/v1/admin/course-scores").set(admin());
    expect(res.status).toBe(200);
    const { rows, thresholds, summary } = res.body.data;
    expect(thresholds).toMatchObject({ minScores: 10, minAverage: 8 });

    const rated = rows.find((row: { courseId: string }) => row.courseId === fx.course.id);
    expect(rated).toMatchObject({ scoreCount: 1, average: 5, readiness: "EARLY", eligible: 1 });
    expect(rated.distribution).toHaveLength(10);
    expect(rated.distribution[4]).toBe(1);

    const unrated = rows.find((row: { courseId: string }) => row.courseId === unratedCourseId);
    expect(unrated).toMatchObject({ scoreCount: 0, average: null, readiness: "NOT_RATED", latestAt: null });
    expect(unrated.distribution.every((n: number) => n === 0)).toBe(true);

    expect(summary.notRated).toBeGreaterThanOrEqual(1);
    expect(summary.rated).toBeGreaterThanOrEqual(1);
  });
});
