import type { PrismaClient } from "../../generated/prisma/index.js";

type PricedCourse = {
  organizationId: string | null;
  visibility: "PUBLIC" | "ORGANIZATION";
  pricingType: "FREE" | "PAID";
  priceCents: number;
  internalPricingType: "FREE" | "PAID" | null;
  internalPriceCents: number | null;
};

/**
 * What this learner pays. An organization course sold both internally and externally has two prices:
 * members of the owning organization pay the internal one, everyone else the regular (external) one.
 * Internal-only courses and every other course use the regular price.
 */
export async function priceForLearner(
  db: Pick<PrismaClient, "organizationMember">,
  course: PricedCourse,
  userId: string,
): Promise<{ pricingType: "FREE" | "PAID"; priceCents: number; internal: boolean }> {
  const regular = { pricingType: course.pricingType, priceCents: course.priceCents, internal: false };
  if (!course.organizationId || course.visibility !== "PUBLIC" || !course.internalPricingType) return regular;
  const member = await db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId: course.organizationId, userId } },
    select: { userId: true },
  });
  if (!member) return regular;
  return {
    pricingType: course.internalPricingType,
    priceCents: course.internalPricingType === "PAID" ? course.internalPriceCents ?? course.priceCents : 0,
    internal: true,
  };
}
