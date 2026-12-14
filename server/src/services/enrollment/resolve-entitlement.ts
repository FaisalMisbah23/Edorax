import { prisma } from "../../db/prisma.js";
import { CONFIRMED_ENROLLMENT_WHERE } from "./lifecycle.js";

export type EntitlementSource = "personal_purchase" | "free_class" | "organization_seat" | "free_for_organization";
export type CourseEntitlement = { granted: true; source: EntitlementSource; organizationId: string | null } | { granted: false; source: null; organizationId: null };

/** Single source of truth for learner course entitlements, independent of enrollment creation. */
export async function resolveCourseEntitlement(userId: string, courseId: string): Promise<CourseEntitlement> {
  const personal = await prisma.enrollment.findFirst({ where: { userId, courseId, ...CONFIRMED_ENROLLMENT_WHERE }, select: { id: true } });
  if (personal) return { granted: true, source: "personal_purchase", organizationId: null };

  const course = await prisma.course.findUnique({ where: { id: courseId }, select: { pricingType: true } });
  if (!course) return { granted: false, source: null, organizationId: null };
  const classMembership = await prisma.teachingClassMember.findFirst({
    where: { userId, class: { courses: { some: { courseId } }, archivedAt: null } },
    select: { class: { select: { organizationId: true } } },
  });
  if (course.pricingType === "FREE" && classMembership) return { granted: true, source: "free_class", organizationId: classMembership.class.organizationId };

  const seat = await prisma.organizationSeatAssignment.findFirst({
    where: { courseId, OR: [
      { userId },
      { class: { members: { some: { userId } }, archivedAt: null } },
    ] }, select: { organizationId: true },
  });
  if (seat) return { granted: true, source: "organization_seat", organizationId: seat.organizationId };

  const organizationIds = (await prisma.organizationMember.findMany({ where: { userId }, select: { organizationId: true } })).map((row) => row.organizationId);
  if (!organizationIds.length) return { granted: false, source: null, organizationId: null };
  const freeGrant = await prisma.courseOrganizationAccess.findFirst({ where: { courseId, organizationId: { in: organizationIds } }, select: { organizationId: true } });
  if (freeGrant) return { granted: true, source: "free_for_organization", organizationId: freeGrant.organizationId };
  return { granted: false, source: null, organizationId: null };
}
