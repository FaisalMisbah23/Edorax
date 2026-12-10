import type { Prisma } from "../../generated/prisma/index.js";
import { prisma } from "../../db/prisma.js";
import type { CreateDiscountCampaignBody } from "../../validations/admin.js";
import { ConflictError, NotFoundError, UnprocessableError } from "../../utils/errors.js";
import { ADMIN_AUDIT_ACTIONS, recordAdminAction, type AdminActor } from "./audit.js";

function courseWhere(input: CreateDiscountCampaignBody): Prisma.CourseWhereInput {
  switch (input.scope) {
    case "CATEGORY": return { category: input.category };
    case "SUBCATEGORY": return { subcategory: { equals: input.subcategory, mode: "insensitive" } };
    case "TAG": return { tags: { has: input.tag!.toLowerCase() } };
    default: return {};
  }
}

export async function listDiscountCampaigns() {
  const [campaigns, courses] = await Promise.all([
    prisma.courseDiscountCampaign.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { coupons: { select: { redemptionCount: true, active: true } } },
    }),
    prisma.course.findMany({
      where: { status: "PUBLISHED", pricingType: "PAID" },
      orderBy: { title: "asc" },
      select: { id: true, title: true, slug: true, category: true, subcategory: true, tags: true, coverUrl: true, priceCents: true, currency: true },
    }),
  ]);
  return {
    campaigns: campaigns.map(({ coupons, ...campaign }) => ({
      ...campaign,
      redemptionCount: coupons.reduce((sum, coupon) => sum + coupon.redemptionCount, 0),
      courseCount: coupons.filter((coupon) => coupon.active).length,
      expiresAt: campaign.expiresAt?.toISOString() ?? null,
      createdAt: campaign.createdAt.toISOString(),
    })),
    courses,
    subcategories: [...new Set(courses.map((course) => course.subcategory).filter((value): value is string => Boolean(value)))].sort(),
    tags: [...new Set(courses.flatMap((course) => course.tags))].sort(),
  };
}

export async function createDiscountCampaign(actor: AdminActor, input: CreateDiscountCampaignBody) {
  const code = input.code?.trim().toUpperCase() || null;
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  if (expiresAt && expiresAt <= new Date()) throw new UnprocessableError("The expiration must be in the future.", "VALIDATION_ERROR");
  const courses = await prisma.course.findMany({
    where: { ...courseWhere(input), status: "PUBLISHED", pricingType: "PAID" },
    select: { id: true },
  });
  if (!courses.length) throw new UnprocessableError("No published paid courses match this campaign.", "DISCOUNT_SCOPE_EMPTY");
  const courseIds = courses.map((course) => course.id);
  try {
    return await prisma.$transaction(async (tx) => {
      const campaign = await tx.courseDiscountCampaign.create({
        data: {
          createdById: actor.id,
          label: input.label,
          code,
          scope: input.scope,
          category: input.scope === "CATEGORY" ? input.category : null,
          subcategory: input.scope === "SUBCATEGORY" ? input.subcategory : null,
          tag: input.scope === "TAG" ? input.tag!.toLowerCase() : null,
          courseIds: [],
          percentOff: input.percentOff,
          maxRedemptions: input.maxRedemptions,
          autoApply: input.autoApply,
          expiresAt,
        },
      });
      await recordAdminAction(tx, {
        actor,
        action: ADMIN_AUDIT_ACTIONS.DISCOUNT_CAMPAIGN_CREATE,
        targetType: "CourseDiscountCampaign",
        targetId: campaign.id,
        summary: `Created ${input.percentOff}% discount campaign "${input.label}"`,
        metadata: { scope: input.scope, category: input.category ?? null, subcategory: input.subcategory ?? null, tag: input.tag ?? null, courseCount: courseIds.length, code, autoApply: input.autoApply },
      });
      return { ...campaign, courseCount: 0, expiresAt: campaign.expiresAt?.toISOString() ?? null, createdAt: campaign.createdAt.toISOString() };
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") throw new ConflictError("That coupon code is already in use.", "COUPON_CODE_TAKEN");
    throw error;
  }
}

export async function setDiscountCampaignActive(actor: AdminActor, campaignId: string, active: boolean) {
  const campaign = await prisma.courseDiscountCampaign.findUnique({ where: { id: campaignId }, select: { id: true, label: true, active: true } });
  if (!campaign) throw new NotFoundError("Discount campaign not found.");
  await prisma.$transaction(async (tx) => {
    await tx.courseDiscountCampaign.update({ where: { id: campaignId }, data: { active } });
    await recordAdminAction(tx, {
      actor,
      action: ADMIN_AUDIT_ACTIONS.DISCOUNT_CAMPAIGN_SET_ACTIVE,
      targetType: "CourseDiscountCampaign",
      targetId: campaignId,
      summary: `${active ? "Activated" : "Paused"} discount campaign "${campaign.label}"`,
      metadata: { from: campaign.active, to: active },
    });
  });
}

/**
 * Set the total number of redemptions a campaign allows, at any time. The number can go up or
 * down, but never below the redemptions already used. Each participating course holds its own
 * copy of the limit (InstructorCoupon.maxRedemptions) and checkout tests both, so both change
 * in one transaction. The campaign row is locked first: a learner redeeming at the same moment
 * either counts before this change or sees the new limit, never a half-updated one.
 */
export async function setDiscountCampaignSlots(actor: AdminActor, campaignId: string, maxRedemptions: number) {
  return prisma.$transaction(async (tx) => {
    const [campaign] = await tx.$queryRaw<{ id: string; label: string; maxRedemptions: number; redemptionCount: number }[]>`
      SELECT "id", "label", "maxRedemptions", "redemptionCount" FROM "CourseDiscountCampaign" WHERE "id" = ${campaignId} FOR UPDATE`;
    if (!campaign) throw new NotFoundError("Discount campaign not found.");
    if (maxRedemptions < campaign.redemptionCount) {
      throw new UnprocessableError(`${campaign.redemptionCount} redemptions are already used. The limit cannot be lower than that.`, "VALIDATION_ERROR");
    }
    await tx.courseDiscountCampaign.update({ where: { id: campaignId }, data: { maxRedemptions } });
    const { count } = await tx.instructorCoupon.updateMany({ where: { campaignId }, data: { maxRedemptions } });
    await recordAdminAction(tx, {
      actor,
      action: ADMIN_AUDIT_ACTIONS.DISCOUNT_CAMPAIGN_SET_SLOTS,
      targetType: "CourseDiscountCampaign",
      targetId: campaignId,
      summary: `Changed the redemption limit of discount campaign "${campaign.label}" from ${campaign.maxRedemptions} to ${maxRedemptions}`,
      metadata: { from: campaign.maxRedemptions, to: maxRedemptions, used: campaign.redemptionCount, courseCoupons: count },
    });
    return { id: campaignId, maxRedemptions, redemptionCount: campaign.redemptionCount, courseCoupons: count };
  });
}
