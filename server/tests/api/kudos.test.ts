import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { env } from "../../src/config/env.js";
import { createSession } from "../../src/services/auth/session.js";
import { awardMilestoneKudos } from "../../src/services/kudos/service.js";
import { kudosForCapstonePassed, kudosForCourseFinished, kudosForModuleOfChapter, kudosForStreak } from "../../src/services/kudos/milestones.js";
import { recomputeEnrollmentRollup } from "../../src/services/progress/compute.js";
import { createModuleVersionsFixture } from "../helpers/fixtures.js";

// Kudos: automatic on milestones (at most once per milestone per learner), one click from the
// instructor, and the learner's view with replies through the conversation.

const app = createApp();
let fx: Awaited<ReturnType<typeof createModuleVersionsFixture>>;
let mentorToken = "";
let outsiderToken = "";
const extraUserIds: string[] = [];

beforeAll(async () => {
  fx = await createModuleVersionsFixture();
  mentorToken = (await createSession(fx.mentor.id)).sessionToken;
  const outsider = await prisma.user.create({ data: { email: `outsider-kudos-${fx.tag}@test.local`, name: "Other Mentor", role: "MENTOR", emailVerified: new Date() } });
  extraUserIds.push(outsider.id);
  outsiderToken = (await createSession(outsider.id)).sessionToken;
});

afterAll(async () => {
  await prisma.kudos.deleteMany({ where: { recipientId: fx.learner.id } });
  await prisma.helpThread.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.notification.deleteMany({ where: { userId: { in: [fx.learner.id, fx.mentor.id] } } });
  await prisma.emailOutbox.deleteMany({ where: { userId: { in: [fx.learner.id, fx.mentor.id] } } });
  await prisma.session.deleteMany({ where: { userId: { in: extraUserIds } } });
  await prisma.user.deleteMany({ where: { id: { in: extraUserIds } } });
  await fx.cleanup();
});

const mentor = () => ({ Authorization: `Bearer ${mentorToken}` });
const learner = () => ({ Authorization: `Bearer ${fx.learnerToken}` });
const complete = (chapterId: string) =>
  prisma.chapterProgress.upsert({
    where: { enrollmentId_chapterId: { enrollmentId: fx.enrollment.id, chapterId } },
    create: { enrollmentId: fx.enrollment.id, chapterId, status: "COMPLETED", startedAt: new Date(), completedAt: new Date() },
    update: { status: "COMPLETED", completedAt: new Date() },
  });
const kudosCount = (milestone: string) => prisma.kudos.count({ where: { recipientId: fx.learner.id, milestone } });

async function waitFor(check: () => Promise<boolean>, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

describe("automatic kudos", () => {
  it("gives a milestone once, as a message from the course owner the learner can reply to", async () => {
    const input = { userId: fx.learner.id, milestone: "module_finished" as const, key: "manual-test", courseId: fx.course.id, enrollmentId: fx.enrollment.id, title: "Kudos! Test", body: "Well done" };
    expect(await awardMilestoneKudos(input)).toBe(true);
    expect(await awardMilestoneKudos(input)).toBe(false);
    const rows = await prisma.kudos.findMany({ where: { dedupeKey: `auto:module_finished:${fx.learner.id}:manual-test` } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: "AUTO", senderId: fx.mentor.id });
    const message = await prisma.helpMessage.findUniqueOrThrow({ where: { id: rows[0]!.messageId! }, include: { thread: true } });
    expect(message).toMatchObject({ authorId: fx.mentor.id, kudos: true, automated: true, body: "Well done" });
    expect(message.thread).toMatchObject({ kind: "MESSAGE", menteeId: fx.learner.id });
    expect(await prisma.notification.count({ where: { userId: fx.learner.id, type: "kudos.milestone", dedupeKey: `kudos:${rows[0]!.id}` } })).toBe(1);
    await prisma.kudos.deleteMany({ where: { id: rows[0]!.id } });
  });

  it("gives module kudos when the chapter just finished closes its module, and not for the last module", async () => {
    await complete(fx.chapterA.id);
    expect(await kudosForModuleOfChapter(fx.enrollment.id, fx.chapterA.id)).toBe(false);
    await complete(fx.chapterB.id);
    expect(await kudosForModuleOfChapter(fx.enrollment.id, fx.chapterB.id)).toBe(true);
    expect(await kudosForModuleOfChapter(fx.enrollment.id, fx.chapterB.id)).toBe(false);
    const row = await prisma.kudos.findFirstOrThrow({ where: { recipientId: fx.learner.id, milestone: "module_finished" } });
    expect(row.title).toBe("Kudos! You finished Module 1");
    expect(row.body).toContain("Kudos, Test!");

    // Finishing the second module finishes the course, which has its own kudos instead.
    await complete(fx.basicsOne.id);
    await complete(fx.basicsTwo.id);
    expect(await kudosForModuleOfChapter(fx.enrollment.id, fx.basicsTwo.id)).toBe(false);
    expect(await kudosCount("module_finished")).toBe(1);
  });

  it("gives course kudos once whether it comes from finishing or from the certificate", async () => {
    // Not finished yet (or a rolled back completion): no kudos.
    expect(await kudosForCourseFinished(fx.enrollment.id)).toBe(false);
    // Finishing the course through the progress rollup queues the kudos.
    await prisma.$transaction((tx) => recomputeEnrollmentRollup(tx, fx.enrollment.id));
    expect(await waitFor(async () => (await kudosCount("course_finished")) === 1)).toBe(true);
    // The certificate path calls the same milestone.
    expect(await kudosForCourseFinished(fx.enrollment.id)).toBe(false);
    expect(await kudosCount("course_finished")).toBe(1);
  });

  it("gives capstone kudos only for a passing check, once per capstone", async () => {
    const base = { blockId: fx.capstoneBlock.id, userId: fx.learner.id, enrollmentId: fx.enrollment.id, repoUrl: "https://github.com/a/b", packId: "p", packVersion: 1, status: "DONE" as const };
    const failing = await prisma.capstoneCheck.create({ data: { ...base, attempt: 1, completed: false } });
    expect(await kudosForCapstonePassed(failing.id)).toBe(false);
    const passing = await prisma.capstoneCheck.create({ data: { ...base, attempt: 2, completed: true } });
    expect(await kudosForCapstonePassed(passing.id)).toBe(true);
    const again = await prisma.capstoneCheck.create({ data: { ...base, attempt: 3, completed: true } });
    expect(await kudosForCapstonePassed(again.id)).toBe(false);
    expect(await kudosCount("capstone_passed")).toBe(1);
  });

  it("gives streak kudos for 7, 30, 100 and 365 days only, once each, with no conversation", async () => {
    expect(await kudosForStreak(fx.learner.id, 3)).toBe(false);
    expect(await kudosForStreak(fx.learner.id, 7)).toBe(true);
    expect(await kudosForStreak(fx.learner.id, 7)).toBe(false);
    const streak = await prisma.kudos.findFirstOrThrow({ where: { recipientId: fx.learner.id, milestone: "streak" } });
    expect(streak).toMatchObject({ courseId: null, threadId: null, title: "Kudos! 7 days in a row" });
  });

  it("acknowledging a streak milestone queues its kudos", async () => {
    const res = await request(app).post("/api/v1/learner/streak-milestones/30/acknowledge").set(learner());
    expect(res.status).toBeLessThan(300);
    expect(await waitFor(async () => (await prisma.kudos.count({ where: { recipientId: fx.learner.id, milestone: "streak", title: "Kudos! 30 days in a row" } })) === 1)).toBe(true);
  });

  it("can be switched off", async () => {
    const before = env.KUDOS_AUTO;
    (env as { KUDOS_AUTO: boolean }).KUDOS_AUTO = false;
    try {
      expect(await kudosForStreak(fx.learner.id, 100)).toBe(false);
    } finally {
      (env as { KUDOS_AUTO: boolean }).KUDOS_AUTO = before;
    }
  });
});

describe("POST /api/v1/teach/kudos", () => {
  it("gives kudos with a note, emails it, and refuses a repeat within ten minutes", async () => {
    const res = await request(app).post("/api/v1/teach/kudos").set(mentor()).send({ enrollmentIds: [fx.enrollment.id], note: "Brilliant capstone, {name}!" });
    expect(res.status).toBe(200);
    expect(res.body.data.given).toHaveLength(1);
    const kudos = await prisma.kudos.findUniqueOrThrow({ where: { id: res.body.data.given[0].kudosId } });
    expect(kudos).toMatchObject({ source: "MANUAL", senderId: fx.mentor.id, body: "Brilliant capstone, Test!", title: "Kudos from Test Mentor" });
    const message = await prisma.helpMessage.findUniqueOrThrow({ where: { id: kudos.messageId! } });
    expect(message).toMatchObject({ kudos: true, automated: false });
    expect(await prisma.notification.count({ where: { userId: fx.learner.id, type: "kudos.received" } })).toBe(1);
    expect(await prisma.emailOutbox.count({ where: { userId: fx.learner.id, type: "kudos.received" } })).toBe(1);

    const repeat = await request(app).post("/api/v1/teach/kudos").set(mentor()).send({ enrollmentIds: [fx.enrollment.id] });
    expect(repeat.body.data).toEqual({ given: [], skipped: [{ enrollmentId: fx.enrollment.id, reason: "too_soon" }] });
  });

  it("guards who can give kudos and what they send", async () => {
    const outsider = await request(app).post("/api/v1/teach/kudos").set({ Authorization: `Bearer ${outsiderToken}` }).send({ enrollmentIds: [fx.enrollment.id] });
    expect(outsider.body.data.skipped).toEqual([{ enrollmentId: fx.enrollment.id, reason: "not_your_course" }]);
    expect((await request(app).post("/api/v1/teach/kudos").set(learner()).send({ enrollmentIds: [fx.enrollment.id] })).status).toBe(403);
    expect((await request(app).post("/api/v1/teach/kudos").set(mentor()).send({ enrollmentIds: [fx.enrollment.id], note: "x".repeat(501) })).status).toBe(400);
    expect((await request(app).post("/api/v1/teach/kudos").set(mentor()).send({ enrollmentIds: [] })).status).toBe(400);
  });
});

describe("learner kudos", () => {
  it("lists kudos newest first with a new count, marks them seen, and shows kudos in the chat", async () => {
    const res = await request(app).get("/api/v1/learner/kudos").set(learner());
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBeGreaterThanOrEqual(4);
    expect(res.body.data.unseen).toBe(res.body.data.total);
    const manual = res.body.data.items.find((item: { source: string }) => item.source === "MANUAL");
    expect(manual).toMatchObject({ senderName: "Test Mentor", course: { slug: fx.course.slug } });

    const thread = await request(app).get(`/api/v1/help/threads/${manual.threadId}`).set(learner());
    const kudosMessages = thread.body.data.messages.filter((message: { kudos?: boolean }) => message.kudos);
    expect(kudosMessages.some((message: { automated?: boolean }) => message.automated)).toBe(true);
    expect(kudosMessages.some((message: { automated?: boolean }) => !message.automated)).toBe(true);

    // Replying goes to the instructor like any reply.
    const reply = await request(app).post(`/api/v1/help/threads/${manual.threadId}/messages`).set(learner()).send({ body: "Thank you so much!" });
    expect(reply.status).toBe(201);

    expect((await request(app).post("/api/v1/learner/kudos/seen").set(learner())).body.data.unseen).toBe(0);
    expect((await request(app).get("/api/v1/learner/kudos").set(learner())).body.data.unseen).toBe(0);
  });
});
