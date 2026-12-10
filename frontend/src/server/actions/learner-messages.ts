"use server";

import type { SendLearnerMessagesResult } from "@/shared/api/teach";
import { teachCall } from "./teach-call";

/** One private message to each learner, in their conversation with you. */
export async function sendLearnerMessagesAction(input: { enrollmentIds: string[]; body: string; attachmentIds?: string[] }) {
  const result = await teachCall<SendLearnerMessagesResult>("/api/v1/teach/messages", { method: "POST", json: input });
  if (!result.ok) return { ok: false as const, error: result.errors.join(" ") };
  return { ok: true as const, ...result.data };
}
