import type { SessionUser } from "../../types/auth.js";
import { prisma } from "../../db/prisma.js";
import type { Prisma } from "../../generated/prisma/index.js";
import { requireOrganizationAdmin } from "./members.js";

export type OrganizationEnrollmentFilters = { courseId?: string; audience?: "MEMBER" | "EXTERNAL"; status?: "ACTIVE" | "COMPLETED" | "PAYMENT_REQUIRED" | "CANCELLED"; q?: string; page?: number };

const PAGE_SIZE = 25;

/**
 * Everyone enrolled in the organization's own courses. A "member" belongs to the organization;
 * "external" learners found the course in the public catalog or through another organization.
 */
export async function listOrganizationEnrollments(user: SessionUser, organizationId: string, filters: OrganizationEnrollmentFilters) {
  await requireOrganizationAdmin(user, organizationId);
  const members = await prisma.organizationMember.findMany({ where: { organizationId }, select: { userId: true, user: { select: { email: true } } } });
  const memberIds = members.map((member) => member.userId);
  const memberEmails = members.map((member) => member.user.email.toLowerCase());

  const base: Prisma.EnrollmentWhereInput = { course: { organizationId } };
  const where: Prisma.EnrollmentWhereInput = {
    AND: [
      base,
      filters.courseId ? { courseId: filters.courseId } : {},
      filters.audience === "MEMBER" ? { OR: [{ userId: { in: memberIds } }, { userId: null, learnerProfile: { email: { in: memberEmails } } }] } : filters.audience === "EXTERNAL" ? { AND: [{ OR: [{ userId: null }, { userId: { notIn: memberIds } }] }, { NOT: { userId: null, learnerProfile: { email: { in: memberEmails } } } }] } : {},
      filters.status ? { lifecycle: filters.status } : {},
      filters.q?.trim() ? { OR: [{ user: { OR: [{ name: { contains: filters.q.trim(), mode: "insensitive" } }, { email: { contains: filters.q.trim(), mode: "insensitive" } }] } }, { learnerProfile: { email: { contains: filters.q.trim(), mode: "insensitive" } } }] } : {},
    ],
  };
  const page = Math.max(1, filters.page ?? 1);

  const [total, rows, all, memberCount, completed, paid] = await Promise.all([
    prisma.enrollment.count({ where }),
    prisma.enrollment.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      select: {
        id: true, userId: true, lifecycle: true, source: true, percentComplete: true, createdAt: true, completedAt: true,
        user: { select: { name: true, email: true } },
        learnerProfile: { select: { email: true, userId: true, user: { select: { name: true, email: true } } } },
        course: { select: { id: true, title: true } },
        payment: { select: { amountCents: true, currency: true, status: true } },
      },
    }),
    prisma.enrollment.count({ where: base }),
    prisma.enrollment.count({ where: { AND: [base, { OR: [{ userId: { in: memberIds } }, { userId: null, learnerProfile: { email: { in: memberEmails } } }] }] } }),
    prisma.enrollment.count({ where: { AND: [base, { lifecycle: "COMPLETED" }] } }),
    prisma.payment.aggregate({ where: { status: "SUCCEEDED", enrollment: base }, _sum: { amountCents: true } }),
  ]);
  const memberSet = new Set(memberIds);
  const memberEmailSet = new Set(memberEmails);

  return {
    summary: { total: all, members: memberCount, external: all - memberCount, completed, paidCents: paid._sum.amountCents ?? 0 },
    page, pageSize: PAGE_SIZE, total,
    rows: rows.map((row) => ({
      id: row.id, learner: (row.user ?? row.learnerProfile?.user)?.name ?? (row.user ?? row.learnerProfile?.user)?.email ?? row.learnerProfile?.email ?? "Unknown learner", email: (row.user ?? row.learnerProfile?.user)?.email ?? row.learnerProfile?.email ?? null,
      /** Enrolled by email before the person created an account. */
      signedUp: Boolean(row.user ?? row.learnerProfile?.user),
      /** Progress with no account found means the enrollment was never linked to the person; worth a look. */
      unlinked: !(row.user ?? row.learnerProfile?.user) && row.percentComplete > 0,
      audience: (row.userId && memberSet.has(row.userId)) || (!row.userId && row.learnerProfile && memberEmailSet.has(row.learnerProfile.email.toLowerCase())) ? "MEMBER" as const : "EXTERNAL" as const,
      course: row.course, lifecycle: row.lifecycle, source: row.source, progressPercent: row.percentComplete,
      enrolledAt: row.createdAt.toISOString(), completedAt: row.completedAt?.toISOString() ?? null,
      amountCents: row.payment?.status === "SUCCEEDED" ? row.payment.amountCents : 0,
      dueCents: row.payment && row.payment.status !== "SUCCEEDED" && row.lifecycle === "PAYMENT_REQUIRED" ? row.payment.amountCents : 0, currency: row.payment?.currency ?? "USD",
    })),
  };
}
