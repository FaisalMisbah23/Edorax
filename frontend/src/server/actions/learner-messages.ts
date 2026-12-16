"use server";

import { MESSAGE_RECIPIENTS_PER_REQUEST, type SendLearnerMessagesResult } from "@/shared/api/teach";
import { teachCall } from "./teach-call";

/**
 * One private message to each learner, in their conversation with you. Large selections go in
 * batches the API accepts; results are merged. A batch that fails as a whole marks its learners
 * failed, so the instructor can retry just those.
 */
export async function sendLearnerMessagesAction(input: { enrollmentIds: string[]; body: string; attachmentIds?: string[] }) {
  const merged: SendLearnerMessagesResult = { sent: [], skipped: [], failed: [] };
  let firstError: string | null = null;
  for (let start = 0; start < input.enrollmentIds.length; start += MESSAGE_RECIPIENTS_PER_REQUEST) {
    const batch = input.enrollmentIds.slice(start, start + MESSAGE_RECIPIENTS_PER_REQUEST);
    const result = await teachCall<SendLearnerMessagesResult>("/api/v1/teach/messages", { method: "POST", json: { ...input, enrollmentIds: batch } });
    if (!result.ok) {
      firstError ??= result.errors.join(" ");
      merged.failed.push(...batch.map((enrollmentId) => ({ enrollmentId })));
      continue;
    }
    merged.sent.push(...result.data.sent);
    merged.skipped.push(...result.data.skipped);
    merged.failed.push(...(result.data.failed ?? []));
  }
  if (firstError && merged.sent.length === 0) return { ok: false as const, error: firstError };
  return { ok: true as const, ...merged };
}
