import type { SessionUser } from "../../types/auth.js";
import { prisma } from "../../db/prisma.js";
import { NotFoundError } from "../../utils/errors.js";
import type { CreateInstructorCouponBody } from "../../validations/teach.js";
import { createCourseCoupon, setCourseCouponActive } from "../teach/course-coupons.js";
import { requireOrganizationAdmin } from "./members.js";
import { recordOrganizationEvent } from "./audit.js";

// Discount coupons on an organization's own courses. Organization admins run them; the instructor who built the course does not.

async function requireOrganizationCourse(organizationId: string, courseId: string) {
  const course = await prisma.course.findFirst({ where: { id: courseId, organizationId }, select: { id: true, slug: true, title: true } });
  if (!course) throw new NotFoundError("Organization course not found.");
  return course;
}

export async function listOrganizationCourseCoupons(user: SessionUser, organizationId: string) {
  await requireOrganizationAdmin(user, organizationId);
  const courses = await prisma.course.findMany({
    where: { organizationId, pricingType: "PAID", status: "PUBLISHED" },
    orderBy: { title: "asc" },
    select: {
      id: true, title: true, priceCents: true, currency: true,
      // Campaign coupons are managed on the Campaigns screen; these are the organization's own codes.
      instructorCoupons: { where: { campaignId: null }, orderBy: { createdAt: "desc" }, select: { id: true, code: true, label: true, percentOff: true, maxRedemptions: true, redemptionCount: true, active: true, autoApply: true, expiresAt: true, createdAt: true } },
    },
  });
  return courses.map((course) => ({
    id: course.id, title: course.title, priceCents: course.priceCents, currency: course.currency,
    coupons: course.instructorCoupons.map((coupon) => ({ ...coupon, remaining: Math.max(0, coupon.maxRedemptions - coupon.redemptionCount), expiresAt: coupon.expiresAt?.toISOString() ?? null, createdAt: coupon.createdAt.toISOString() })),
  }));
}

export async function createOrganizationCourseCoupon(user: SessionUser, organizationId: string, courseId: string, input: CreateInstructorCouponBody) {
  await requireOrganizationAdmin(user, organizationId);
  const course = await requireOrganizationCourse(organizationId, courseId);
  const coupon = await createCourseCoupon(user, course.id, input);
  await recordOrganizationEvent({ organizationId, actorId: user.id, action: "coupon.created", summary: `Created ${input.percentOff}% coupon "${input.label}" for ${course.title}.`, metadata: { courseId, couponId: coupon.id } });
  return coupon;
}

export async function setOrganizationCourseCouponActive(user: SessionUser, organizationId: string, courseId: string, couponId: string, active: boolean) {
  await requireOrganizationAdmin(user, organizationId);
  const course = await requireOrganizationCourse(organizationId, courseId);
  await setCourseCouponActive(user, course.id, couponId, active);
  await recordOrganizationEvent({ organizationId, actorId: user.id, action: active ? "coupon.activated" : "coupon.deactivated", summary: `${active ? "Turned on" : "Turned off"} a coupon for ${course.title}.`, metadata: { courseId, couponId } });
}
