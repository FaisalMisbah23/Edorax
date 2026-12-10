import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { createCourseFixture } from "../helpers/fixtures.js";
import { parseMenteeListQuery, wantsMenteeList } from "../../src/services/teach/mentee-list.js";

// The learner list with filters, sort and pages done on the server, for one course and across
// all of an instructor's courses.

const app = createApp();
const DAY = 24 * 60 * 60 * 1000;
let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let second: { id: string; slug: string };
let mentorToken = "";
let outsiderToken = "";
const userIds: string[] = [];

type Person = { userId: string; name: string; enrollments: Array<{ id: string; course?: { id: string } }>; studySeconds: number };

beforeAll(async () => {
  fx = await createCourseFixture();
  mentorToken = (await createSession(fx.mentor.id)).sessionToken;
  const outsider = await prisma.user.create({ data: { email: `outsider-${fx.tag}@test.local`, name: "Outsider", role: "MENTOR", emailVerified: new Date() } });
  userIds.push(outsider.id);
  outsiderToken = (await createSession(outsider.id)).sessionToken;

  second = await prisma.course.create({
    data: { slug: `second-${fx.tag}`, title: `Second ${fx.tag}`, status: "PUBLISHED", mentorId: fx.mentor.id, publishedAt: new Date() },
    select: { id: true, slug: true },
  });

  // The fixture learner: active an hour ago, 10% done.
  await prisma.enrollment.update({ where: { id: fx.enrollment.id }, data: { lastActiveAt: new Date(Date.now() - 60 * 60 * 1000), percentComplete: 10, chaptersCompleted: 0 } });

  const people: Array<{ name: string; lastActiveDaysAgo: number | null; percent: number; chapters: number; pending: number; status: "IN_PROGRESS" | "COMPLETED" | "ASSIGNED"; study: number }> = [
    { name: "Amna Quiet", lastActiveDaysAgo: 40, percent: 30, chapters: 1, pending: 0, status: "IN_PROGRESS", study: 600 },
    { name: "Bilal Week", lastActiveDaysAgo: 3, percent: 50, chapters: 1, pending: 2, status: "IN_PROGRESS", study: 3600 },
    { name: "Chand Done", lastActiveDaysAgo: 10, percent: 100, chapters: 2, pending: 0, status: "COMPLETED", study: 7200 },
    { name: "Dua New", lastActiveDaysAgo: null, percent: 0, chapters: 0, pending: 0, status: "ASSIGNED", study: 0 },
  ];
  for (const person of people) {
    const user = await prisma.user.create({
      data: { email: `${person.name.split(" ")[0]!.toLowerCase()}-${fx.tag}@test.local`, name: person.name, role: "MENTEE", emailVerified: new Date() },
    });
    userIds.push(user.id);
    const enrollment = await prisma.enrollment.create({
      data: {
        courseId: fx.course.id,
        userId: user.id,
        lifecycle: "ACTIVE",
        source: "DIRECT",
        status: person.status,
        percentComplete: person.percent,
        chaptersCompleted: person.chapters,
        pendingReviews: person.pending,
        lastActiveAt: person.lastActiveDaysAgo === null ? null : new Date(Date.now() - person.lastActiveDaysAgo * DAY),
      },
    });
    if (person.study) {
      await prisma.chapterProgress.create({
        data: { enrollmentId: enrollment.id, chapterId: fx.chapterA.id, status: "IN_PROGRESS", timeSpentSeconds: person.study, startedAt: new Date() },
      });
    }
  }
  // Bilal also takes the second course.
  await prisma.enrollment.create({
    data: { courseId: second.id, userId: userIds[2]!, lifecycle: "ACTIVE", source: "DIRECT", status: "IN_PROGRESS", percentComplete: 90, lastActiveAt: new Date() },
  });
});

afterAll(async () => {
  await prisma.chapterProgress.deleteMany({ where: { enrollment: { userId: { in: userIds } } } });
  await prisma.enrollment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.course.delete({ where: { id: second.id } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await fx.cleanup();
});

const mentor = () => ({ Authorization: `Bearer ${mentorToken}` });
const names = (people: Person[]) => people.map((person) => person.name);
const courseList = async (query: string) => {
  const res = await request(app).get(`/api/v1/teach/courses/${fx.course.slug}/mentees?${query}`).set(mentor());
  expect(res.status).toBe(200);
  return res.body.data;
};
const allList = async (query: string) => {
  const res = await request(app).get(`/api/v1/teach/mentees?${query}`).set(mentor());
  expect(res.status).toBe(200);
  return res.body.data;
};

describe("query parsing", () => {
  it("only switches to a list when a list key is present, and drops unknown values", () => {
    expect(wantsMenteeList({})).toBe(false);
    expect(wantsMenteeList({ courseId: "x" })).toBe(false);
    expect(wantsMenteeList({ sort: "percent" })).toBe(true);
    expect(parseMenteeListQuery({ sort: "nope", activity: "yesterday", pageSize: "7", page: "-3", q: "  amna " })).toEqual({
      q: "amna",
      sort: "attention",
      dir: "asc",
      page: 1,
      pageSize: 25,
    });
    expect(parseMenteeListQuery({ sort: "percent" }).dir).toBe("desc");
  });
});

describe("GET /api/v1/teach/courses/:slug/mentees with a list query", () => {
  it("answers as before without list keys", async () => {
    const data = await courseList("");
    expect(data.list).toBeUndefined();
    expect(data.mentees).toHaveLength(5);
  });

  it("filters by activity", async () => {
    expect(names((await courseList("activity=today")).list.people)).toEqual(["Test Learner"]);
    expect(names((await courseList("activity=week&sort=name")).list.people)).toEqual(["Bilal Week", "Test Learner"]);
    expect(names((await courseList("activity=inactive7&sort=name")).list.people)).toEqual(["Amna Quiet", "Chand Done"]);
    expect(names((await courseList("activity=inactive30")).list.people)).toEqual(["Amna Quiet"]);
    expect(names((await courseList("activity=never")).list.people)).toEqual(["Dua New"]);
  });

  it("filters by status, attention and search", async () => {
    expect(names((await courseList("status=COMPLETED")).list.people)).toEqual(["Chand Done"]);
    expect(names((await courseList("attention=review")).list.people)).toEqual(["Bilal Week"]);
    // Amna is in progress and quiet for 40 days, so she is flagged; Chand finished, so he is not.
    expect(names((await courseList("attention=inactive")).list.people)).toEqual(["Amna Quiet"]);
    expect(names((await courseList("q=CHAND")).list.people)).toEqual(["Chand Done"]);
    expect(names((await courseList(`q=dua-${fx.tag}`)).list.people)).toEqual(["Dua New"]);
  });

  it("sorts by each column, both ways", async () => {
    expect(names((await courseList("sort=percent")).list.people)).toEqual(["Chand Done", "Bilal Week", "Amna Quiet", "Test Learner", "Dua New"]);
    expect(names((await courseList("sort=percent&dir=asc")).list.people)[0]).toBe("Dua New");
    expect(names((await courseList("sort=study")).list.people).slice(0, 3)).toEqual(["Chand Done", "Bilal Week", "Amna Quiet"]);
    expect(names((await courseList("sort=chapters")).list.people)[0]).toBe("Chand Done");
    expect(names((await courseList("sort=pendingReviews")).list.people)[0]).toBe("Bilal Week");
    expect(names((await courseList("sort=lastActive")).list.people)).toEqual(["Test Learner", "Bilal Week", "Chand Done", "Amna Quiet", "Dua New"]);
    expect(names((await courseList("sort=name")).list.people)).toEqual(["Amna Quiet", "Bilal Week", "Chand Done", "Dua New", "Test Learner"]);
    // Needs-you-first puts the learner with answers waiting on top.
    expect(names((await courseList("sort=attention")).list.people)[0]).toBe("Bilal Week");
  });

  it("pages, clamps the page, counts facets and returns every matching id", async () => {
    const first = await courseList("sort=name&pageSize=25&page=1");
    expect(first.list).toMatchObject({ total: 5, totalPages: 1, matchingTruncated: false });
    expect(first.list.matchingEnrollmentIds).toHaveLength(5);
    expect(first.list.facets.activity).toMatchObject({ today: 1, week: 2, inactive7: 2, inactive30: 1, never: 1 });
    expect(first.list.facets.status).toMatchObject({ ASSIGNED: 1, IN_PROGRESS: 3, COMPLETED: 1, DROPPED: 0 });
    // The summary stays whole-cohort while the rows are the page's.
    const filtered = await courseList("status=COMPLETED");
    expect(filtered.summary.total).toBe(5);
    expect(filtered.mentees).toHaveLength(1);
    // A page past the end shows the last page.
    expect((await courseList("sort=name&page=9")).list.query.page).toBe(1);
  });

  it("keeps other instructors out", async () => {
    const res = await request(app).get(`/api/v1/teach/courses/${fx.course.slug}/mentees?sort=name`).set({ Authorization: `Bearer ${outsiderToken}` });
    expect(res.status).toBe(403);
    const learner = await request(app).get(`/api/v1/teach/mentees?sort=name`).set({ Authorization: `Bearer ${fx.learnerToken}` });
    expect(learner.status).toBe(403);
  });
});

describe("roster signals built from aggregates", () => {
  it("flags revision due, open questions and long-running chapters, and names the current chapter", async () => {
    const amna = await prisma.enrollment.findFirstOrThrow({ where: { courseId: fx.course.id, user: { name: "Amna Quiet" } } });
    const dua = await prisma.enrollment.findFirstOrThrow({ where: { courseId: fx.course.id, user: { name: "Dua New" } } });
    // An older approved answer and a newer one sent back: the newest decides.
    await prisma.response.create({ data: { blockId: fx.quizBlock.id, userId: amna.userId!, enrollmentId: amna.id, status: "REVIEWED", payload: {}, submittedAt: new Date(Date.now() - DAY) } });
    await prisma.response.create({ data: { blockId: fx.quizBlock.id, userId: amna.userId!, enrollmentId: amna.id, status: "NEEDS_REVISION", payload: {}, attempt: 2 } });
    await prisma.chapter.update({ where: { id: fx.chapterA.id }, data: { estimatedMinutes: 10 } });
    await prisma.chapterProgress.updateMany({ where: { enrollmentId: amna.id }, data: { timeSpentSeconds: 9000 } });
    const thread = await prisma.helpThread.create({ data: { courseId: fx.course.id, menteeId: dua.userId!, status: "OPEN" } });
    await prisma.helpMessage.create({ data: { threadId: thread.id, authorId: dua.userId!, body: "I am stuck" } });

    try {
      const data = await courseList("sort=name");
      const byName = new Map((data.list.people as Array<Person & { enrollments: Array<{ attention: Array<{ kind: string }>; currentChapter: string | null }> }>).map((person) => [person.name, person.enrollments[0]!]));
      expect(byName.get("Amna Quiet")!.attention.map((flag) => flag.kind)).toEqual(expect.arrayContaining(["revision", "stalled", "inactive"]));
      expect(byName.get("Amna Quiet")!.currentChapter).toBe("Chapter A");
      expect(byName.get("Dua New")!.attention.map((flag) => flag.kind)).toEqual(["help"]);
      expect(names((await courseList("attention=revision")).list.people)).toEqual(["Amna Quiet"]);
      expect(names((await courseList("attention=help")).list.people)).toEqual(["Dua New"]);
      expect(names((await courseList("attention=stalled")).list.people)).toEqual(["Amna Quiet"]);
    } finally {
      await prisma.helpThread.delete({ where: { id: thread.id } });
      await prisma.response.deleteMany({ where: { enrollmentId: amna.id } });
      await prisma.chapter.update({ where: { id: fx.chapterA.id }, data: { estimatedMinutes: null } });
      await prisma.chapterProgress.updateMany({ where: { enrollmentId: amna.id }, data: { timeSpentSeconds: 600 } });
    }
  });
});

describe("GET /api/v1/teach/mentees with a list query", () => {
  it("groups a person's courses into one row and sorts by their totals", async () => {
    const data = await allList("sort=name");
    expect(data.list.total).toBe(5);
    const bilal = (data.list.people as Person[]).find((person) => person.name === "Bilal Week")!;
    expect(bilal.enrollments.map((row) => row.course?.id).sort()).toEqual([fx.course.id, second.id].sort());
    expect(bilal.studySeconds).toBe(3600);
    expect(data.list.matchingEnrollmentIds).toHaveLength(6);
  });

  it("narrows to one course and keeps the other course as a count", async () => {
    const data = await allList(`courseId=${fx.course.id}&activity=today`);
    expect(names(data.list.people)).toEqual(["Test Learner"]);
    const second = await allList(`courseId=${fx.course.id}&q=bilal`);
    expect(second.list.people[0].enrollments).toHaveLength(1);
    // Only the second course row matches "active today", so the first course is counted as other.
    const today = await allList("activity=today&sort=name");
    const bilal = (today.list.people as Array<Person & { otherCourses: number }>).find((person) => person.name === "Bilal Week")!;
    expect(bilal.enrollments).toHaveLength(1);
    expect(bilal.otherCourses).toBe(1);
  });

  it("an outsider sees nobody", async () => {
    const res = await request(app).get(`/api/v1/teach/mentees?sort=name`).set({ Authorization: `Bearer ${outsiderToken}` });
    expect(res.status).toBe(200);
    expect(res.body.data.list.total).toBe(0);
  });
});
