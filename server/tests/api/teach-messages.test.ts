import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { createCourseFixture } from "../helpers/fixtures.js";

// "Message this learner": one MESSAGE thread per course and learner, personal text for each
// recipient, the learner's inbox and reply, and the mentor inbox with screenshots shown.

const app = createApp();
let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let mentorToken = "";
let outsiderToken = "";
let second: { id: string; userId: string; token: string };
const extraUserIds: string[] = [];
// A 1x1 PNG.
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");

beforeAll(async () => {
  fx = await createCourseFixture();
  mentorToken = (await createSession(fx.mentor.id)).sessionToken;
  const outsider = await prisma.user.create({ data: { email: `outsider-msg-${fx.tag}@test.local`, name: "Other Mentor", role: "MENTOR", emailVerified: new Date() } });
  const learner2 = await prisma.user.create({ data: { email: `second-msg-${fx.tag}@test.local`, name: "Sana Iqbal", role: "MENTEE", emailVerified: new Date() } });
  extraUserIds.push(outsider.id, learner2.id);
  outsiderToken = (await createSession(outsider.id)).sessionToken;
  const enrollment = await prisma.enrollment.create({ data: { courseId: fx.course.id, userId: learner2.id, lifecycle: "ACTIVE", source: "DIRECT", status: "IN_PROGRESS" } });
  second = { id: enrollment.id, userId: learner2.id, token: (await createSession(learner2.id)).sessionToken };
});

afterAll(async () => {
  await prisma.helpThread.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.helpAttachment.deleteMany({ where: { uploaderId: fx.mentor.id } });
  await prisma.notification.deleteMany({ where: { userId: { in: [fx.learner.id, fx.mentor.id, ...extraUserIds] } } });
  await prisma.emailOutbox.deleteMany({ where: { userId: { in: [fx.learner.id, fx.mentor.id, ...extraUserIds] } } });
  await prisma.enrollment.deleteMany({ where: { userId: { in: extraUserIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: extraUserIds } } });
  await prisma.user.deleteMany({ where: { id: { in: extraUserIds } } });
  await fx.cleanup();
});

const mentor = () => ({ Authorization: `Bearer ${mentorToken}` });
const learner = () => ({ Authorization: `Bearer ${fx.learnerToken}` });
const send = (body: object, auth = mentor()) => request(app).post("/api/v1/teach/messages").set(auth).send(body);

describe("POST /api/v1/teach/messages", () => {
  it("starts one conversation per learner, fills in the name and course, and notifies the learner", async () => {
    const res = await send({ enrollmentIds: [fx.enrollment.id, second.id], body: "Hi {name}, great work in {course}!" });
    expect(res.status).toBe(200);
    expect(res.body.data.sent).toHaveLength(2);
    expect(res.body.data.skipped).toEqual([]);

    const threads = await prisma.helpThread.findMany({ where: { courseId: fx.course.id, kind: "MESSAGE" }, include: { messages: true } });
    expect(threads).toHaveLength(2);
    const mine = threads.find((thread) => thread.menteeId === fx.learner.id)!;
    expect(mine.status).toBe("OPEN");
    expect(mine.messages[0]!.body).toBe(`Hi Test, great work in ${fx.course.title}!`);
    expect(threads.find((thread) => thread.menteeId === second.userId)!.messages[0]!.body).toBe(`Hi Sana, great work in ${fx.course.title}!`);

    const notification = await prisma.notification.findFirst({ where: { userId: fx.learner.id, type: "help.reply" }, orderBy: { createdAt: "desc" } });
    expect(notification?.title).toBe("Test Mentor sent you a message");
    expect(notification?.url).toBe(`/my-questions/${mine.id}`);
  });

  it("shows in the learner's inbox, takes their reply, and reuses the same conversation next time", async () => {
    const list = await request(app).get("/api/v1/help/threads").set(learner());
    const thread = list.body.data.threads.find((item: { kind: string }) => item.kind === "MESSAGE");
    expect(thread).toMatchObject({ unread: true, chapter: null, preview: { fromMentor: true } });

    const reply = await request(app).post(`/api/v1/help/threads/${thread.id}/messages`).set(learner()).send({ body: "Thank you!" });
    expect(reply.status).toBe(201);
    const mentorNote = await prisma.notification.findFirst({ where: { userId: fx.mentor.id, type: "help.question" }, orderBy: { createdAt: "desc" } });
    expect(mentorNote?.title).toBe("Test Learner replied to your message");

    // Resolved conversations open again when the mentor writes.
    await prisma.helpThread.update({ where: { id: thread.id }, data: { status: "RESOLVED", resolvedAt: new Date() } });
    const again = await send({ enrollmentIds: [fx.enrollment.id], body: "One more thing" });
    expect(again.body.data.sent[0].threadId).toBe(thread.id);
    expect((await prisma.helpThread.findUniqueOrThrow({ where: { id: thread.id } })).status).toBe("OPEN");
    expect(await prisma.helpThread.count({ where: { courseId: fx.course.id, menteeId: fx.learner.id, kind: "MESSAGE" } })).toBe(1);
  });

  it("skips learners in courses you do not own, and refuses learners and bad input", async () => {
    const outsider = await send({ enrollmentIds: [fx.enrollment.id], body: "Hello" }, { Authorization: `Bearer ${outsiderToken}` });
    expect(outsider.status).toBe(200);
    expect(outsider.body.data).toEqual({ sent: [], skipped: [{ enrollmentId: fx.enrollment.id, reason: "not_your_course" }], failed: [] });

    expect((await send({ enrollmentIds: [fx.enrollment.id], body: "Hello" }, learner())).status).toBe(403);
    expect((await send({ enrollmentIds: [], body: "Hello" })).status).toBe(400);
    expect((await send({ enrollmentIds: [fx.enrollment.id], body: "   " })).status).toBe(400);
    const missing = await send({ enrollmentIds: ["nope"], body: "Hi" });
    expect(missing.body.data.skipped).toEqual([{ enrollmentId: "nope", reason: "not_found" }]);
    expect((await send({ enrollmentIds: Array.from({ length: 101 }, (_, i) => `e${i}`), body: "Hi" })).status).toBe(400);
  });

  it("allows a screenshot only when messaging one learner", async () => {
    const upload = await request(app).post("/api/v1/help/attachments").set(mentor()).set("Content-Type", "image/png").send(PNG);
    expect(upload.status).toBe(201);
    const id = upload.body.data.id as string;
    expect((await send({ enrollmentIds: [fx.enrollment.id, second.id], body: "See this", attachmentIds: [id] })).status).toBe(400);
    const ok = await send({ enrollmentIds: [fx.enrollment.id], body: "See this", attachmentIds: [id] });
    expect(ok.status).toBe(200);
  });
});

describe("mentor inbox", () => {
  it("lists messages under their own filter, shows screenshots, and keeps them out of the open-question count", async () => {
    const res = await request(app).get("/api/v1/teach/help/threads?kind=messages&status=all").set(mentor());
    expect(res.status).toBe(200);
    const thread = res.body.data.threads.find((item: { menteeLabel: string }) => item.menteeLabel === "Test Learner");
    expect(thread.kind).toBe("MESSAGE");
    expect(thread.attachmentCount).toBe(1);
    const withShot = thread.messages.find((message: { attachments: unknown[] }) => message.attachments.length > 0);
    expect(withShot.attachments[0].url).toMatch(/^\/api\/v1\/help\/attachments\//);
    // Learner replies to a message still count for the learner list via "waiting on mentor".
    expect(res.body.data.openCount).toBe(0);

    // The everyday view shows a message thread only once the learner wrote back: Test Learner
    // replied earlier but the mentor wrote last since; Sana never replied.
    const everyday = await request(app).get("/api/v1/teach/help/threads?status=all").set(mentor());
    expect(everyday.body.data.threads.some((item: { kind: string }) => item.kind === "MESSAGE")).toBe(false);
    const sanaThread = await prisma.helpThread.findFirstOrThrow({ where: { courseId: fx.course.id, menteeId: second.userId, kind: "MESSAGE" } });
    const sanaReply = await request(app).post(`/api/v1/help/threads/${sanaThread.id}/messages`).set({ Authorization: `Bearer ${second.token}` }).send({ body: "Thanks!" });
    expect(sanaReply.status, JSON.stringify(sanaReply.body)).toBe(201);
    // A short reply is fine inside a conversation; an empty one is not.
    expect((await request(app).post(`/api/v1/help/threads/${sanaThread.id}/messages`).set({ Authorization: `Bearer ${second.token}` }).send({ body: "  " })).status).toBe(400);
    const afterReply = await request(app).get("/api/v1/teach/help/threads?status=all").set(mentor());
    expect(afterReply.body.data.threads.filter((item: { kind: string }) => item.kind === "MESSAGE").map((item: { menteeLabel: string }) => item.menteeLabel)).toEqual(["Sana Iqbal"]);

    const questions = await request(app).get("/api/v1/teach/help/threads?kind=questions&status=all").set(mentor());
    expect(questions.body.data.threads.some((item: { kind: string }) => item.kind === "MESSAGE")).toBe(false);
  });
});

describe("review fixes", () => {
  it("reports one learner failing as failed and still messages the others", async () => {
    const spy = vi.spyOn(prisma.helpMessage, "create").mockRejectedValueOnce(new Error("database hiccup"));
    try {
      const res = await send({ enrollmentIds: [fx.enrollment.id, second.id], body: "Batch {name}" });
      expect(res.status).toBe(200);
      expect(res.body.data.failed).toEqual([{ enrollmentId: fx.enrollment.id }]);
      expect(res.body.data.sent.map((item: { enrollmentId: string }) => item.enrollmentId)).toEqual([second.id]);
    } finally {
      spy.mockRestore();
    }
  });

  it("two sends at the same moment share one conversation", async () => {
    const racer = await prisma.user.create({ data: { email: `racer-msg-${fx.tag}@test.local`, name: "Racer", role: "MENTEE", emailVerified: new Date() } });
    extraUserIds.push(racer.id);
    const enrollment = await prisma.enrollment.create({ data: { courseId: fx.course.id, userId: racer.id, lifecycle: "ACTIVE", source: "DIRECT", status: "IN_PROGRESS" } });
    const results = await Promise.all([send({ enrollmentIds: [enrollment.id], body: "One" }), send({ enrollmentIds: [enrollment.id], body: "Two" })]);
    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect(await prisma.helpThread.count({ where: { courseId: fx.course.id, menteeId: racer.id, kind: "MESSAGE" } })).toBe(1);
    expect(await prisma.helpMessage.count({ where: { thread: { menteeId: racer.id, kind: "MESSAGE" } } })).toBe(2);
  });

  it("skips enrollments that are no longer confirmed", async () => {
    const gone = await prisma.user.create({ data: { email: `gone-msg-${fx.tag}@test.local`, name: "Gone", role: "MENTEE", emailVerified: new Date() } });
    extraUserIds.push(gone.id);
    const enrollment = await prisma.enrollment.create({ data: { courseId: fx.course.id, userId: gone.id, lifecycle: "CANCELLED", source: "DIRECT", status: "DROPPED" } });
    const res = await send({ enrollmentIds: [enrollment.id], body: "Hello" });
    expect(res.body.data).toMatchObject({ sent: [], skipped: [{ enrollmentId: enrollment.id, reason: "not_found" }] });
  });

  it("counts a learner's reply to a message on the badge and the course row, like the lists", async () => {
    const thread = await prisma.helpThread.findFirstOrThrow({ where: { courseId: fx.course.id, menteeId: fx.learner.id, kind: "MESSAGE" } });
    const badge = async () => (await request(app).get("/api/v1/teach/help/threads?status=all").set(mentor())).body.data.openCount as number;
    const courseRow = async () =>
      ((await request(app).get("/api/v1/teach/workspace").set(mentor())).body.data.courses as Array<{ id: string; openHelpRequests: number }>).find((row) => row.id === fx.course.id)!.openHelpRequests;
    await send({ enrollmentIds: [fx.enrollment.id], body: "Ping" });
    const before = { badge: await badge(), row: await courseRow() };
    const reply = await request(app).post(`/api/v1/help/threads/${thread.id}/messages`).set(learner()).send({ body: "Pong" });
    expect(reply.status).toBe(201);
    expect(await badge()).toBe(before.badge + 1);
    expect(await courseRow()).toBe(before.row + 1);
  });

  it("closing a message thread sends no 'question resolved' notice, and a question resolved twice notifies twice", async () => {
    const thread = await prisma.helpThread.findFirstOrThrow({ where: { courseId: fx.course.id, menteeId: fx.learner.id, kind: "MESSAGE" } });
    const resolvedNotes = () => prisma.notification.count({ where: { userId: fx.learner.id, type: "help.resolved" } });
    const start = await resolvedNotes();
    expect((await request(app).post(`/api/v1/help/threads/${thread.id}/resolve`).set(mentor())).status).toBeLessThan(300);
    expect(await resolvedNotes()).toBe(start);

    const question = await prisma.helpThread.create({ data: { courseId: fx.course.id, menteeId: fx.learner.id, kind: "QUESTION", status: "OPEN" } });
    await prisma.helpMessage.create({ data: { threadId: question.id, authorId: fx.learner.id, body: "How do I do this?" } });
    await request(app).post(`/api/v1/help/threads/${question.id}/resolve`).set(mentor());
    await request(app).post(`/api/v1/help/threads/${question.id}/reopen`).set(mentor());
    await new Promise((resolve) => setTimeout(resolve, 5));
    await request(app).post(`/api/v1/help/threads/${question.id}/resolve`).set(mentor());
    expect(await resolvedNotes()).toBe(start + 2);
  });
});
