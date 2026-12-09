import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/db/prisma.js";
import { createCourseFixture } from "../helpers/fixtures.js";
import { reserveClassMemberSeats } from "../../src/services/organizations/seats.js";

// A class seat template gives each joining learner a seat. The last seat must never be given twice.

let fx: Awaited<ReturnType<typeof createCourseFixture>>;
const created: { orgId?: string; classId?: string; userIds: string[] } = { userIds: [] };

beforeAll(async () => {
  fx = await createCourseFixture();
});

afterAll(async () => {
  if (created.orgId) await prisma.organization.deleteMany({ where: { id: created.orgId } });
  if (created.classId) await prisma.teachingClass.deleteMany({ where: { id: created.classId } });
  if (created.userIds.length) await prisma.user.deleteMany({ where: { id: { in: created.userIds } } });
});

describe("class seat reservation", () => {
  it("does not give a seat to a joining learner when every seat is already taken", async () => {
    const tag = randomUUID().slice(0, 8);
    const taken = await prisma.user.create({ data: { email: `taken-${tag}@test.local`, name: "Taken", role: "MENTEE", emailVerified: new Date() } });
    const joining = await prisma.user.create({ data: { email: `joining-${tag}@test.local`, name: "Joining", role: "MENTEE", emailVerified: new Date() } });
    created.userIds.push(taken.id, joining.id);

    const org = await prisma.organization.create({ data: { slug: `seats-${tag}`, name: "Seat test", type: "COMPANY" } });
    created.orgId = org.id;
    const classroom = await prisma.teachingClass.create({ data: { name: "Seat class", joinCode: `SEAT${tag}`.toUpperCase(), teacherId: fx.mentor.id, organizationId: org.id } });
    created.classId = classroom.id;

    // One seat, already used by "taken". The class template is the only other row.
    await prisma.organizationSeatPool.create({ data: { organizationId: org.id, courseId: fx.course.id, seats: 1 } });
    await prisma.organizationSeatAssignment.create({ data: { organizationId: org.id, courseId: fx.course.id, userId: taken.id, assignedById: fx.mentor.id } });
    await prisma.organizationSeatAssignment.create({ data: { organizationId: org.id, courseId: fx.course.id, classId: classroom.id, assignedById: fx.mentor.id } });

    await reserveClassMemberSeats(joining.id, classroom.id);

    const joiningSeat = await prisma.organizationSeatAssignment.findFirst({ where: { organizationId: org.id, courseId: fx.course.id, userId: joining.id } });
    const assigned = await prisma.organizationSeatAssignment.count({ where: { organizationId: org.id, courseId: fx.course.id, userId: { not: null } } });
    expect(joiningSeat).toBeNull();
    expect(assigned).toBe(1);
  });

  it("gives the last free seat to one joining learner", async () => {
    const tag = randomUUID().slice(0, 8);
    const joining = await prisma.user.create({ data: { email: `last-${tag}@test.local`, name: "Last", role: "MENTEE", emailVerified: new Date() } });
    created.userIds.push(joining.id);
    const org = await prisma.organization.create({ data: { slug: `seats-last-${tag}`, name: "Seat test last", type: "COMPANY" } });
    const classroom = await prisma.teachingClass.create({ data: { name: "Last class", joinCode: `LAST${tag}`.toUpperCase(), teacherId: fx.mentor.id, organizationId: org.id } });
    await prisma.organizationSeatPool.create({ data: { organizationId: org.id, courseId: fx.course.id, seats: 1 } });
    await prisma.organizationSeatAssignment.create({ data: { organizationId: org.id, courseId: fx.course.id, classId: classroom.id, assignedById: fx.mentor.id } });

    await reserveClassMemberSeats(joining.id, classroom.id);

    const seat = await prisma.organizationSeatAssignment.findFirst({ where: { organizationId: org.id, courseId: fx.course.id, userId: joining.id } });
    expect(seat).not.toBeNull();
    await prisma.organization.delete({ where: { id: org.id } });
    await prisma.teachingClass.delete({ where: { id: classroom.id } });
  });
});
