import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";

// Changing the number of slots (total redemptions) of a platform discount campaign.

const app = createApp();
const tag = randomUUID().slice(0, 8);
let adminId = "";
let mentorId = "";
let adminToken = "";
let mentorToken = "";
let courseIds: string[] = [];
let campaignId = "";

const url = () => `/api/v1/admin/discount-campaigns/${campaignId}/slots`;
const asAdmin = () => ({ Authorization: `Bearer ${adminToken}` });

beforeAll(async () => {
  const admin = await prisma.user.create({ data: { email: `slots-admin-${tag}@test.local`, name: "Slots Admin", role: "ADMIN", emailVerified: new Date() } });
  const mentor = await prisma.user.create({ data: { email: `slots-mentor-${tag}@test.local`, role: "MENTOR", emailVerified: new Date() } });
  adminId = admin.id;
  mentorId = mentor.id;
  adminToken = (await createSession(admin.id)).sessionToken;
  mentorToken = (await createSession(mentor.id)).sessionToken;
  const courses = await Promise.all([1, 2].map((n) => prisma.course.create({
    data: { mentorId: mentor.id, slug: `slots-${n}-${tag}`, title: `Slots course ${n}`, status: "PUBLISHED", pricingType: "PAID", priceCents: 10000 },
  })));
  courseIds = courses.map((course) => course.id);
  const campaign = await prisma.courseDiscountCampaign.create({
    data: { createdById: admin.id, label: `Slots campaign ${tag}`, code: `SLOTS${tag.toUpperCase()}`, scope: "ALL", percentOff: 100, maxRedemptions: 100, redemptionCount: 40 },
  });
  campaignId = campaign.id;
  await prisma.instructorCoupon.createMany({
    data: courseIds.map((courseId, index) => ({
      courseId, createdById: mentor.id, campaignId, code: campaign.code, label: campaign.label, percentOff: 100, maxRedemptions: 100, redemptionCount: index === 0 ? 30 : 10,
    })),
  });
});

afterAll(async () => {
  await prisma.courseDiscountCampaign.delete({ where: { id: campaignId } });
  await prisma.adminAuditLog.deleteMany({ where: { actorId: adminId } });
  await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: [adminId, mentorId] } } });
  await prisma.user.deleteMany({ where: { id: { in: [adminId, mentorId] } } });
});

describe("PATCH /api/v1/admin/discount-campaigns/:id/slots", () => {
  it("is limited to administrators", async () => {
    expect((await request(app).patch(url()).send({ maxRedemptions: 250 })).status).toBe(401);
    const res = await request(app).patch(url()).set({ Authorization: `Bearer ${mentorToken}` }).send({ maxRedemptions: 250 });
    expect(res.status).toBe(403);
    expect((await prisma.courseDiscountCampaign.findUniqueOrThrow({ where: { id: campaignId } })).maxRedemptions).toBe(100);
  });

  it("raises the limit on the campaign and on every course coupon, and keeps the used counts", async () => {
    const res = await request(app).patch(url()).set(asAdmin()).send({ maxRedemptions: 250 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ maxRedemptions: 250, redemptionCount: 40, courseCoupons: 2 });
    const campaign = await prisma.courseDiscountCampaign.findUniqueOrThrow({ where: { id: campaignId } });
    expect([campaign.maxRedemptions, campaign.redemptionCount]).toEqual([250, 40]);
    const coupons = await prisma.instructorCoupon.findMany({ where: { campaignId }, orderBy: { redemptionCount: "desc" } });
    expect(coupons.map((c) => [c.maxRedemptions, c.redemptionCount])).toEqual([[250, 30], [250, 10]]);
  });

  it("lowers the limit down to the used count, and no further", async () => {
    const tooLow = await request(app).patch(url()).set(asAdmin()).send({ maxRedemptions: 39 });
    expect(tooLow.status).toBe(422);
    expect(tooLow.body.message).toMatch(/40 redemptions are already used/);
    expect((await prisma.courseDiscountCampaign.findUniqueOrThrow({ where: { id: campaignId } })).maxRedemptions).toBe(250);

    expect((await request(app).patch(url()).set(asAdmin()).send({ maxRedemptions: 40 })).status).toBe(200);
    expect((await prisma.instructorCoupon.findMany({ where: { campaignId } })).every((c) => c.maxRedemptions === 40)).toBe(true);
    await request(app).patch(url()).set(asAdmin()).send({ maxRedemptions: 250 }).expect(200);
  });

  it("rejects values that are not whole numbers from 1 to 100000, and an unknown campaign", async () => {
    for (const bad of [0, -5, 1.5, "abc", 100001, null]) {
      expect((await request(app).patch(url()).set(asAdmin()).send({ maxRedemptions: bad })).status, String(bad)).toBe(400);
    }
    expect((await request(app).patch(url()).set(asAdmin()).send({})).status).toBe(400);
    const missing = await request(app).patch("/api/v1/admin/discount-campaigns/does-not-exist/slots").set(asAdmin()).send({ maxRedemptions: 250 });
    expect(missing.status).toBe(404);
    expect((await prisma.courseDiscountCampaign.findUniqueOrThrow({ where: { id: campaignId } })).maxRedemptions).toBe(250);
  });

  it("writes an audit entry with the old and new limit, and a learner can redeem up to the new limit", async () => {
    const entries = await prisma.adminAuditLog.findMany({ where: { actorId: adminId, action: "discount-campaign.set-slots", targetId: campaignId }, orderBy: { createdAt: "asc" } });
    expect(entries.length).toBeGreaterThanOrEqual(3);
    expect(entries[0]!.metadata).toMatchObject({ from: 100, to: 250, used: 40 });

    // The same conditional update that checkout uses now succeeds past the old limit of 100.
    await prisma.courseDiscountCampaign.update({ where: { id: campaignId }, data: { redemptionCount: 100 } });
    const reserved = await prisma.courseDiscountCampaign.updateMany({
      where: { id: campaignId, redemptionCount: { lt: (await prisma.courseDiscountCampaign.findUniqueOrThrow({ where: { id: campaignId } })).maxRedemptions } },
      data: { redemptionCount: { increment: 1 } },
    });
    expect(reserved.count).toBe(1);
  });
});
