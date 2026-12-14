import type { Prisma } from "../../generated/prisma/index.js";
import { prisma } from "../../db/prisma.js";
import { displayLabelForPool, findAvailableCouponPool } from "./pools.js";

export class CouponIssueError extends Error {
  readonly code: "NO_POOL" | "CAPACITY";
  constructor(code: CouponIssueError["code"], message: string) {
    super(message);
    this.name = "CouponIssueError";
    this.code = code;
  }
}

export type IssueCouponInput = {
  organizationId: string;
  courseId: string;
  enrollmentId: string;
  userId?: string | null;
  learnerEmail?: string | null;
  assignedById?: string | null;
};

async function consumePoolSeat(tx: Prisma.TransactionClient, poolId: string, spendCents: number) {
  const updated = await tx.$executeRaw`
    UPDATE "OrganizationCouponPool"
    SET "redemptionCount" = "redemptionCount" + 1, "spentCents" = "spentCents" + ${spendCents}, "updatedAt" = NOW()
    WHERE "id" = ${poolId}
      AND "active" = true
      AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
      AND "redemptionCount" < "maxRedemptions"
      AND ("maxSpendCents" IS NULL OR "spentCents" + ${spendCents} <= "maxSpendCents")
  `;
  if (updated !== 1) {
    throw new CouponIssueError("CAPACITY", "Coupon pool has no remaining seats");
  }
}

/**
 * Reserve one coupon seat for an enrollment. Idempotent when the enrollment already has a usage.
 * Returns null when the org has no matching pool (caller keeps normal paid/free behavior).
 * Must run inside the caller's transaction.
 */
export async function issueCouponForEnrollment(tx: Prisma.TransactionClient, input: IssueCouponInput) {
  const existing = await tx.couponUsage.findUnique({
    where: { enrollmentId: input.enrollmentId },
  });
  if (existing) return existing;

  const [pool, course] = await Promise.all([
    findAvailableCouponPool(tx, input.organizationId, input.courseId),
    tx.course.findUnique({ where: { id: input.courseId }, select: { priceCents: true } }),
  ]);
  if (!pool) return null;
  const spendCents = Math.round((course?.priceCents ?? 0) * pool.percentOff / 100);
  await consumePoolSeat(tx, pool.id, spendCents);

  const usage = await tx.couponUsage.create({
    data: {
      poolId: pool.id,
      organizationId: input.organizationId,
      courseId: input.courseId,
      enrollmentId: input.enrollmentId,
      userId: input.userId ?? null,
      learnerEmail: input.learnerEmail?.trim().toLowerCase() || null,
      percentOff: pool.percentOff,
      spendCents,
      displayLabel: displayLabelForPool(pool.label, pool.percentOff),
      assignedById: input.assignedById ?? null,
      status: "ISSUED",
    },
  });
  await tx.organizationAuditEvent.create({ data: { organizationId: input.organizationId, actorId: input.assignedById ?? null, action: "coupon.spend_reserved", summary: `Reserved $${(spendCents / 100).toFixed(2)} under an organization coupon.`, metadata: { poolId: pool.id, courseId: input.courseId, enrollmentId: input.enrollmentId, spendCents } } });
  return usage;
}

/** Same as issueCouponForEnrollment, for callers outside an open transaction. */
export async function issueCouponForEnrollmentStandalone(input: IssueCouponInput) {
  return prisma.$transaction((tx) => issueCouponForEnrollment(tx, input));
}

/** True when a coupon fully covers payment for a paid course. */
export function couponUnlocksContent(percentOff: number) {
  return percentOff >= 100;
}

export function discountedAmountCents(amountCents: number, percentOff: number) {
  return Math.max(0, Math.round(amountCents * (100 - percentOff) / 100));
}

/** Return an unused reservation when an assignment is cancelled before access is granted. */
export async function cancelIssuedCouponUsage(tx: Prisma.TransactionClient, enrollmentId: string) {
  const usage = await tx.couponUsage.findUnique({ where: { enrollmentId } });
  if (!usage || usage.status !== "ISSUED") return false;
  const cancelled = await tx.couponUsage.updateMany({
    where: { id: usage.id, status: "ISSUED" },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });
  if (!cancelled.count) return false;
  await tx.organizationCouponPool.updateMany({
    where: { id: usage.poolId, redemptionCount: { gt: 0 } },
    data: { redemptionCount: { decrement: 1 } },
  });
  await tx.organizationCouponPool.update({ where: { id: usage.poolId }, data: { spentCents: { decrement: usage.spendCents } } });
  return true;
}

/** A coupon reservation becomes consumed once manual payment/access is approved. */
export async function redeemCouponUsage(tx: Prisma.TransactionClient, enrollmentId: string) {
  await tx.couponUsage.updateMany({
    where: { enrollmentId, status: "ISSUED" },
    data: { status: "REDEEMED", redeemedAt: new Date() },
  });
}
