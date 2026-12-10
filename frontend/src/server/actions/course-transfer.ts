"use server";

import { revalidatePath } from "next/cache";
import type { CourseTransferAcceptance, CourseTransferResult } from "@/shared/api/teach";
import { teachCall } from "./teach-call";

function refresh(courseSlug: string) {
  revalidatePath("/courses");
  revalidatePath("/workspace");
  revalidatePath(`/courses/${courseSlug}/settings`);
}

export async function transferCourseToOrganization(input: { courseId: string; courseSlug: string; organizationId: string }) {
  const result = await teachCall<void>(`/api/v1/teach/courses/${encodeURIComponent(input.courseId)}/transfer/organization`, { method: "POST", json: { organizationId: input.organizationId } });
  if (!result.ok) return result;
  refresh(input.courseSlug);
  return { ok: true as const };
}

export async function inviteCourseTransfer(input: { courseId: string; courseSlug: string; email: string }) {
  const result = await teachCall<CourseTransferResult>(`/api/v1/teach/courses/${encodeURIComponent(input.courseId)}/transfer/email`, { method: "POST", json: { email: input.email } });
  if (!result.ok) return result;
  refresh(input.courseSlug);
  return { ok: true as const, ...result.data };
}

export async function revokeCourseTransfer(input: { courseId: string; courseSlug: string; transferId: string }) {
  const result = await teachCall<void>(`/api/v1/teach/courses/${encodeURIComponent(input.courseId)}/transfer/${encodeURIComponent(input.transferId)}`, { method: "DELETE" });
  if (!result.ok) return result;
  refresh(input.courseSlug);
  return { ok: true as const };
}

export async function acceptCourseTransfer(token: string) {
  const result = await teachCall<CourseTransferAcceptance>(`/api/v1/teach/course-transfers/${encodeURIComponent(token)}/accept`, { method: "POST" });
  if (!result.ok) return result;
  revalidatePath("/courses");
  revalidatePath("/workspace");
  return { ok: true as const, courseSlug: result.data.courseSlug };
}
