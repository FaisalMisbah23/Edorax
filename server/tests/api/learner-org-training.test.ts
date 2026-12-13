import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { completeChapter, createCourseFixture } from "../helpers/fixtures.js";

const app = createApp();
let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let directFx: Awaited<ReturnType<typeof createCourseFixture>>;
let soloUser: { id: string; token: string } | undefined;
let unverifiedUser: { id: string; token: string } | undefined;
let otherLearner: { id: string; token: string } | undefined;
let companyOrgId = "";
let eduOrgId = "";
let otherOrgId = "";
let companyClassId = "";
let eduClassId = "";
let otherClassId = "";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  fx = await createCourseFixture();
  directFx = await createCourseFixture();

  const solo = await prisma.user.create({
    data: { email: `org-solo-${fx.tag}@test.local`, name: "Solo Learner", role: "MENTEE", emailVerified: new Date() },
  });
  const soloSession = await createSession(solo.id, randomBytes(32).toString("hex"));
  soloUser = { id: solo.id, token: soloSession.sessionToken };

  const unverified = await prisma.user.create({
    data: { email: `org-unverified-${fx.tag}@test.local`, name: "Unverified Learner", role: "MENTEE", emailVerified: null },
  });
  const unverifiedSession = await createSession(unverified.id, randomBytes(32).toString("hex"));
  unverifiedUser = { id: unverified.id, token: unverifiedSession.sessionToken };

  const other = await prisma.user.create({
    data: { email: `org-other-${fx.tag}@test.local`, name: "Other Learner", role: "MENTEE", emailVerified: new Date() },
  });
  const otherSession = await createSession(other.id, randomBytes(32).toString("hex"));
  otherLearner = { id: other.id, token: otherSession.sessionToken };

  const companyOrg = await prisma.organization.create({
    data: { slug: `acme-${fx.tag}`, name: "Acme Corp", type: "COMPANY" },
  });
  companyOrgId = companyOrg.id;

  const eduOrg = await prisma.organization.create({
    data: { slug: `uni-${fx.tag}`, name: "State University", type: "EDUCATION" },
  });
  eduOrgId = eduOrg.id;

  const otherOrg = await prisma.organization.create({
    data: { slug: `globex-${fx.tag}`, name: "Globex Inc", type: "COMPANY" },
  });
  otherOrgId = otherOrg.id;

  await prisma.organizationMember.createMany({
    data: [
      { organizationId: companyOrgId, userId: fx.learner.id, role: "LEARNER" },
      { organizationId: eduOrgId, userId: fx.learner.id, role: "LEARNER" },
      { organizationId: otherOrgId, userId: otherLearner.id, role: "LEARNER" },
    ],
  });

  // Add a second module to fx.course so we can test overdue + due-soon dates.
  const module1 = await prisma.module.findFirstOrThrow({
    where: { courseId: fx.course.id },
    orderBy: { order: "asc" },
  });
  const module2 = await prisma.module.create({
    data: { courseId: fx.course.id, title: "Module 2", order: 2 },
  });
  await prisma.chapter.create({
    data: {
      courseId: fx.course.id,
      moduleId: module2.id,
      slug: "chapter-c",
      title: "Chapter C",
      order: 3,
      source: "# C",
      publishedAt: new Date(),
    },
  });

  const companyClass = await prisma.teachingClass.create({
    data: {
      name: "Security Onboarding",
      joinCode: `CMP${fx.tag.slice(0, 5).toUpperCase()}`,
      teacherId: fx.mentor.id,
      organizationId: companyOrgId,
      courses: { create: [{ courseId: fx.course.id, order: 0 }] },
      members: { create: [{ userId: fx.learner.id }] },
      dueDates: {
        create: [
          { moduleId: module1.id, dueAt: new Date(Date.now() - 48 * 60 * 60 * 1000) },
          // Due in 24 hours: triggers dueSoon = true.
          { moduleId: module2.id, dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
        ],
      },
    },
  });
  companyClassId = companyClass.id;

  const eduClass = await prisma.teachingClass.create({
    data: {
      name: "CS 101 Cohort",
      joinCode: `EDU${fx.tag.slice(0, 5).toUpperCase()}`,
      teacherId: fx.mentor.id,
      organizationId: eduOrgId,
      startsAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      endsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      courses: { create: [{ courseId: fx.course.id, order: 0 }] },
      members: { create: [{ userId: fx.learner.id }] },
      dueDates: {
        create: [{ moduleId: module2.id, dueAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000) }],
      },
    },
  });
  eduClassId = eduClass.id;

  // Separate org class + enrollment for otherLearner to verify strict user isolation.
  const otherClass = await prisma.teachingClass.create({
    data: {
      name: "Globex Private Team",
      joinCode: `GLB${fx.tag.slice(0, 5).toUpperCase()}`,
      teacherId: fx.mentor.id,
      organizationId: otherOrgId,
      courses: { create: [{ courseId: directFx.course.id, order: 0 }] },
      members: { create: [{ userId: otherLearner.id }] },
    },
  });
  otherClassId = otherClass.id;
  await prisma.enrollment.create({
    data: {
      userId: otherLearner.id,
      courseId: directFx.course.id,
      organizationId: otherOrgId,
      lifecycle: "ACTIVE",
      status: "IN_PROGRESS",
      percentComplete: 80,
    },
  });

  // Direct seat assignment for fx.learner in Acme Corp (not enrolled yet -> catalog href).
  await prisma.organizationSeatAssignment.create({
    data: {
      organizationId: companyOrgId,
      courseId: directFx.course.id,
      userId: fx.learner.id,
      assignedById: fx.mentor.id,
    },
  });

  // Complete one of two chapters in Module 1 so Module 1 is still incomplete (and overdue),
  // and enrollment has non-zero progress.
  await completeChapter(fx.enrollment.id, fx.chapterA.id);
  await prisma.enrollment.update({
    where: { id: fx.enrollment.id },
    data: { percentComplete: 33 },
  });
});

afterAll(async () => {
  const orgIds = [companyOrgId, eduOrgId, otherOrgId].filter(Boolean);
  const classIds = [companyClassId, eduClassId, otherClassId].filter(Boolean);
  const userIds = [soloUser?.id, unverifiedUser?.id, otherLearner?.id].filter((id): id is string => Boolean(id));
  if (orgIds.length > 0) {
    await prisma.organizationSeatAssignment.deleteMany({ where: { organizationId: { in: orgIds } } });
  }
  if (classIds.length > 0) {
    await prisma.teachingClass.deleteMany({ where: { id: { in: classIds } } });
  }
  if (otherLearner?.id) {
    await prisma.enrollment.deleteMany({ where: { userId: otherLearner.id } });
  }
  if (orgIds.length > 0) {
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  }
  if (userIds.length > 0) {
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  if (directFx) await directFx.cleanup();
  if (fx) await fx.cleanup();
});

describe("GET /api/v1/learner/org-training", () => {
  it("returns 401 when unauthenticated", async () => {
    const res = await request(app).get("/api/v1/learner/org-training");
    expect(res.status).toBe(401);
  });

  it("runs the verified gate (auto-activates when email delivery is off)", async () => {
    const res = await request(app).get("/api/v1/learner/org-training").set(auth(unverifiedUser!.token));
    expect(res.status).toBe(200);
    const updated = await prisma.user.findUniqueOrThrow({ where: { id: unverifiedUser!.id } });
    expect(updated.emailVerified).toBeInstanceOf(Date);
  });

  it("returns empty organizations list for a learner with no org memberships", async () => {
    const res = await request(app).get("/api/v1/learner/org-training").set(auth(soloUser!.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ organizations: [] });
  });

  it("returns COMPANY employee overdue and due-soon training, direct seat assignments, and EDUCATION student classes", async () => {
    const res = await request(app).get("/api/v1/learner/org-training").set(auth(fx.learnerToken));
    expect(res.status).toBe(200);
    const { organizations } = res.body.data;
    expect(organizations).toHaveLength(2);

    const company = organizations.find((o: { id: string }) => o.id === companyOrgId);
    expect(company).toMatchObject({
      id: companyOrgId,
      name: "Acme Corp",
      type: "COMPANY",
      role: "LEARNER",
      // Two unique courses: fx.course (33%) and directFx.course (0%, not yet enrolled) -> avg 17%.
      completionPercent: 17,
      overdueCount: 1,
      dueSoonCount: 1,
      nextDueTitle: "Module 2",
      resumeHref: `/courses/${fx.course.slug}`,
    });
    expect(company.nextDueAt).not.toBeNull();
    expect(company.classes).toHaveLength(1);
    expect(company.classes[0]).toMatchObject({
      id: companyClassId,
      name: "Security Onboarding",
      overdueCount: 1,
      dueSoonCount: 1,
    });
    expect(company.classes[0].courses[0]).toMatchObject({
      id: fx.course.id,
      percentComplete: 33,
      overdueCount: 1,
      dueSoonCount: 1,
      resumeHref: `/courses/${fx.course.slug}`,
    });
    expect(company.directCourses).toHaveLength(1);
    expect(company.directCourses[0]).toMatchObject({
      id: directFx.course.id,
      percentComplete: 0,
      completed: false,
      resumeHref: `/catalog/${directFx.course.slug}`,
    });

    const edu = organizations.find((o: { id: string }) => o.id === eduOrgId);
    expect(edu).toMatchObject({
      id: eduOrgId,
      name: "State University",
      type: "EDUCATION",
      role: "LEARNER",
      completionPercent: 33,
      overdueCount: 0,
      dueSoonCount: 0,
      nextDueTitle: "Module 2",
      resumeHref: `/courses/${fx.course.slug}`,
    });
    expect(edu.classes).toHaveLength(1);
    expect(edu.classes[0]).toMatchObject({
      id: eduClassId,
      name: "CS 101 Cohort",
      teacherName: "Test Mentor",
      overdueCount: 0,
      dueSoonCount: 0,
    });
    expect(edu.classes[0].startsAt).not.toBeNull();
    expect(edu.classes[0].endsAt).not.toBeNull();
  });

  it("does not leak other learners' organizations, classes, or enrollments", async () => {
    const [learnerRes, otherRes] = await Promise.all([
      request(app).get("/api/v1/learner/org-training").set(auth(fx.learnerToken)),
      request(app).get("/api/v1/learner/org-training").set(auth(otherLearner!.token)),
    ]);
    expect(learnerRes.status).toBe(200);
    expect(otherRes.status).toBe(200);

    const learnerOrgIds = learnerRes.body.data.organizations.map((o: { id: string }) => o.id);
    expect(learnerOrgIds).not.toContain(otherOrgId);
    const learnerClassIds = learnerRes.body.data.organizations.flatMap((o: { classes: { id: string }[] }) =>
      o.classes.map((c) => c.id)
    );
    expect(learnerClassIds).not.toContain(otherClassId);

    // otherLearner only sees Globex Inc with their 80% enrollment, never Acme Corp or State University.
    expect(otherRes.body.data.organizations).toHaveLength(1);
    expect(otherRes.body.data.organizations[0]).toMatchObject({
      id: otherOrgId,
      name: "Globex Inc",
      completionPercent: 80,
    });
    expect(otherRes.body.data.organizations[0].classes.map((c: { id: string }) => c.id)).toEqual([otherClassId]);
  });

  it("resolves due-date module completion across course releases by contentKey (Decision 30)", async () => {
    const relFx = await createCourseFixture();
    const relOrg = await prisma.organization.create({
      data: { slug: `rel-org-${relFx.tag}`, name: "Release Org", type: "COMPANY" },
    });
    let relClassId = "";
    try {
      const oldModule = await prisma.module.findFirstOrThrow({
        where: { courseId: relFx.course.id },
        orderBy: { order: "asc" },
      });
      // Give the due-date module a stable contentKey and archive it as if superseded by a newer release.
      await prisma.module.update({
        where: { id: oldModule.id },
        data: { contentKey: "core-foundations", archivedAt: new Date() },
      });

      const newModule = await prisma.module.create({
        data: { courseId: relFx.course.id, title: "Core Foundations v2", order: 2 },
      });
      const newChapter = await prisma.chapter.create({
        data: {
          courseId: relFx.course.id,
          moduleId: newModule.id,
          contentKey: "ch-foundations-1",
          slug: "foundations-v2",
          title: "Foundations v2",
          order: 10,
          source: "# v2",
          publishedAt: new Date(),
        },
      });

      const release = await prisma.courseRelease.create({
        data: {
          courseId: relFx.course.id,
          number: 2,
          content: {
            variants: {
              default: [
                {
                  id: newModule.id,
                  key: "core-foundations",
                  title: "Core Foundations v2",
                  order: 1,
                  chapters: [
                    {
                      id: newChapter.id,
                      key: "ch-foundations-1",
                      slug: newChapter.slug,
                      title: newChapter.title,
                      order: 1,
                      estimatedMinutes: 10,
                      readerMode: "DEFAULT",
                      isMilestone: false,
                      quizPassingScore: 70,
                    },
                  ],
                },
              ],
            },
          },
        },
      });
      await prisma.course.update({
        where: { id: relFx.course.id },
        data: { activeReleaseId: release.id },
      });
      await prisma.enrollment.update({
        where: { id: relFx.enrollment.id },
        data: { releaseId: release.id },
      });
      await completeChapter(relFx.enrollment.id, newChapter.id);

      const relClass = await prisma.teachingClass.create({
        data: {
          name: "Release Training",
          joinCode: `REL${relFx.tag.slice(0, 5).toUpperCase()}`,
          teacherId: relFx.mentor.id,
          organizationId: relOrg.id,
          courses: { create: [{ courseId: relFx.course.id, order: 0 }] },
          members: { create: [{ userId: relFx.learner.id }] },
          dueDates: {
            create: [{ moduleId: oldModule.id, dueAt: new Date(Date.now() - 24 * 60 * 60 * 1000) }],
          },
        },
      });
      relClassId = relClass.id;

      const [trainingRes, classesRes] = await Promise.all([
        request(app).get("/api/v1/learner/org-training").set(auth(relFx.learnerToken)),
        request(app).get("/api/v1/classes").set(auth(relFx.learnerToken)),
      ]);
      expect(trainingRes.status).toBe(200);
      expect(classesRes.status).toBe(200);

      const org = trainingRes.body.data.organizations.find((o: { id: string }) => o.id === relOrg.id);
      expect(org).toMatchObject({ overdueCount: 0 });
      expect(org.classes[0].courses[0].dueDates).toEqual([
        expect.objectContaining({
          moduleId: oldModule.id,
          title: "Core Foundations v2",
          done: true,
          overdue: false,
          dueSoon: false,
        }),
      ]);

      const cls = classesRes.body.data.classes.find((c: { id: string }) => c.id === relClassId);
      expect(cls.courses[0].dueDates).toEqual([
        expect.objectContaining({
          moduleId: oldModule.id,
          title: "Core Foundations v2",
          done: true,
        }),
      ]);
    } finally {
      if (relClassId) await prisma.teachingClass.deleteMany({ where: { id: relClassId } });
      await prisma.organization.deleteMany({ where: { id: relOrg.id } });
      await relFx.cleanup();
    }
  });
});
