import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { CourseTransferAcceptance, CourseTransferOptions, CourseTransferResult } from "../../shared/api/teach.js";
import type { SessionUser } from "../../types/auth.js";
import { prisma } from "../../db/prisma.js";
import { env } from "../../config/env.js";
import { ConflictError, ForbiddenError, NotFoundError, UnprocessableError } from "../../utils/errors.js";
import { sendEmail } from "../email/send.js";
import { requireCourseById } from "./access.js";

// Handing a course over. Moving it into an organization the owner belongs to happens at once. Handing it to
// another mentor goes by email and waits for them to accept. Either way sales after the move belong to the
// new owner, so a course with earnings the owner has not withdrawn yet cannot move until they have.

const TRANSFER_TTL_DAYS = 7;
const expiry = () => new Date(Date.now() + TRANSFER_TTL_DAYS * 24 * 60 * 60 * 1000);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

async function ownerCourse(user: SessionUser, courseId: string) {
  const course = await requireCourseById(user, courseId);
  const owns = course.mentorId === user.id && course.organizationId === null;
  return { course, owns };
}

async function blockedReasonFor(course: { id: string; mentorId: string; organizationId: string | null }, userId: string): Promise<string | null> {
  if (course.organizationId) return "This course belongs to an organization. Only a platform admin can move it.";
  if (course.mentorId !== userId) return "Only the course owner can hand it over.";
  const unpaid = await prisma.payment.count({
    where: { status: "SUCCEEDED", instructorShareCents: { gt: 0 }, instructorPayoutStatus: "PENDING", enrollment: { courseId: course.id } },
  });
  if (unpaid > 0) return "This course has earnings you have not been paid yet. Withdraw them from Wallet & Payouts and wait for the payout first, because sales after the move go to the new owner.";
  return null;
}

export async function loadCourseTransferOptions(user: SessionUser, courseId: string): Promise<CourseTransferOptions> {
  const { course, owns } = await ownerCourse(user, courseId);
  if (!owns) return { canTransfer: false, blockedReason: await blockedReasonFor(course, user.id), organizations: [], pending: [] };
  const [blockedReason, memberships, pending] = await Promise.all([
    blockedReasonFor(course, user.id),
    prisma.organizationMember.findMany({ where: { userId: user.id, role: { in: ["ADMIN", "MENTOR"] } }, select: { organization: { select: { id: true, name: true } } }, orderBy: { organization: { name: "asc" } } }),
    prisma.courseOwnershipTransfer.findMany({ where: { courseId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } }),
  ]);
  return {
    canTransfer: blockedReason === null,
    blockedReason,
    organizations: memberships.map((item) => item.organization),
    pending: pending.map((item) => ({ id: item.id, email: item.toEmail, expiresAt: item.expiresAt.toISOString(), url: `${env.APP_URL}/course-transfers/${item.token}` })),
  };
}

/** The owner moves their individual course into an organization they are an admin or mentor of. */
export async function transferCourseToOrganization(user: SessionUser, courseId: string, organizationId: string): Promise<void> {
  const { course, owns } = await ownerCourse(user, courseId);
  if (!owns) throw new ForbiddenError("Only the owner of an individual course can move it into an organization.", "NOT_COURSE_OWNER");
  const blocked = await blockedReasonFor(course, user.id);
  if (blocked) throw new ConflictError(blocked, "COURSE_TRANSFER_BLOCKED");
  const membership = await prisma.organizationMember.findUnique({ where: { organizationId_userId: { organizationId, userId: user.id } }, select: { role: true } });
  if (!membership || (membership.role !== "ADMIN" && membership.role !== "MENTOR")) {
    throw new ForbiddenError("You can only move a course into an organization where you are an admin or mentor.", "NOT_ORGANIZATION_TEACHER");
  }
  // A company organization trains its own people only, so a course moved there stops being sold to the public.
  const target = await prisma.organization.findUnique({ where: { id: organizationId }, select: { type: true } });
  await prisma.$transaction([
    prisma.course.update({ where: { id: course.id }, data: { organizationId, ...(target?.type === "COMPANY" ? { visibility: "ORGANIZATION" as const } : {}) } }),
    prisma.courseOwnershipTransfer.updateMany({ where: { courseId: course.id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
}

/** The owner offers the course to another mentor by email. It moves only when they accept. */
export async function inviteCourseTransfer(user: SessionUser, courseId: string, rawEmail: string): Promise<CourseTransferResult> {
  const { course, owns } = await ownerCourse(user, courseId);
  if (!owns) throw new ForbiddenError("Only the owner of an individual course can hand it over.", "NOT_COURSE_OWNER");
  const blocked = await blockedReasonFor(course, user.id);
  if (blocked) throw new ConflictError(blocked, "COURSE_TRANSFER_BLOCKED");
  const email = rawEmail.trim().toLowerCase();
  if (!z.string().email().safeParse(email).success) throw new UnprocessableError("Enter a valid email address.", "VALIDATION_ERROR", ["Enter a valid email address."]);
  if (email === user.email.toLowerCase()) throw new UnprocessableError("You already own this course.", "INVALID_COURSE_TRANSFER");
  const target = await prisma.user.findUnique({ where: { email }, select: { role: true } });
  if (target && target.role !== "MENTOR" && target.role !== "ADMIN") throw new UnprocessableError("This account does not have instructor access yet.", "INSTRUCTOR_ACCESS_REQUIRED");

  // One live offer per course: a new one replaces the old.
  await prisma.courseOwnershipTransfer.updateMany({ where: { courseId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  const transfer = await prisma.courseOwnershipTransfer.create({
    data: { courseId, fromUserId: user.id, toEmail: email, token: randomBytes(24).toString("base64url"), expiresAt: expiry() },
    select: { token: true },
  });
  const url = `${env.APP_URL}/course-transfers/${transfer.token}`;
  const sender = user.name ?? user.email;
  const sent = await sendEmail({
    to: email,
    subject: `${sender} wants to hand you the course "${course.title}"`,
    text: `${sender} wants to hand over the course "${course.title}" on Edorax to you. After you accept, you own it and receive its earnings. They keep access as a course creator.\n\nReview and accept here:\n${url}\n\nThe offer expires in ${TRANSFER_TTL_DAYS} days.`,
    html: `<h2>${escapeHtml(sender)} wants to hand you a course</h2><p>${escapeHtml(sender)} wants to hand over <strong>${escapeHtml(course.title)}</strong> to you. After you accept, you own the course and receive its earnings. They keep access as a course creator.</p><p><a href="${url}">Review and accept</a></p><p>The offer expires in ${TRANSFER_TTL_DAYS} days.</p>`,
  });
  return { url, emailSent: sent.sent };
}

export async function revokeCourseTransfer(user: SessionUser, courseId: string, transferId: string): Promise<void> {
  const { owns } = await ownerCourse(user, courseId);
  if (!owns) throw new ForbiddenError("Only the course owner can cancel a handover.", "NOT_COURSE_OWNER");
  const revoked = await prisma.courseOwnershipTransfer.updateMany({ where: { id: transferId, courseId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!revoked.count) throw new NotFoundError("Pending handover not found.");
}

export async function acceptCourseTransfer(user: SessionUser, token: string): Promise<CourseTransferAcceptance> {
  if (user.role !== "MENTOR" && user.role !== "ADMIN") throw new ForbiddenError("Instructor access is required to accept a course.", "INSTRUCTOR_REQUIRED");
  const transfer = await prisma.courseOwnershipTransfer.findUnique({ where: { token }, include: { course: { select: { id: true, slug: true, mentorId: true, organizationId: true } } } });
  if (!transfer || transfer.acceptedAt || transfer.revokedAt || transfer.expiresAt <= new Date()) throw new NotFoundError("This handover is invalid or has expired.");
  if (transfer.toEmail.toLowerCase() !== user.email.toLowerCase()) throw new ForbiddenError("Sign in with the email address this offer was sent to.", "COURSE_TRANSFER_EMAIL_MISMATCH");
  const { course } = transfer;
  if (course.mentorId !== transfer.fromUserId || course.organizationId) throw new ConflictError("This course has changed hands since the offer was sent.", "COURSE_TRANSFER_STALE");
  const blocked = await blockedReasonFor(course, transfer.fromUserId);
  if (blocked) throw new ConflictError("The sender still has earnings to withdraw from this course. Ask them to finish that first.", "COURSE_TRANSFER_BLOCKED");

  await prisma.$transaction([
    prisma.course.update({ where: { id: course.id }, data: { mentorId: user.id } }),
    // The new owner no longer needs a team seat; the previous owner keeps editing access.
    prisma.courseInstructor.deleteMany({ where: { courseId: course.id, userId: user.id } }),
    prisma.courseInstructor.upsert({
      where: { courseId_userId: { courseId: course.id, userId: transfer.fromUserId } },
      update: { role: "COURSE_CREATOR" },
      create: { courseId: course.id, userId: transfer.fromUserId, role: "COURSE_CREATOR" },
    }),
    prisma.courseOwnershipTransfer.update({ where: { id: transfer.id }, data: { acceptedAt: new Date() } }),
    prisma.courseOwnershipTransfer.updateMany({ where: { courseId: course.id, id: { not: transfer.id }, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  return { courseSlug: course.slug };
}
