"use server";

import { KUDOS_RECIPIENTS_PER_REQUEST, type GiveKudosResult } from "@/shared/api/kudos";
import { teachCall } from "./teach-call";

/**
 * One-click kudos with an optional note, to one learner or many. Large selections go in batches the
 * API accepts; a batch that fails as a whole marks its learners failed, so they can be retried.
 */
export async function giveKudosAction(input: { enrollmentIds: string[]; note?: string }) {
  const merged: GiveKudosResult = { given: [], skipped: [], failed: [] };
  let firstError: string | null = null;
  for (let start = 0; start < input.enrollmentIds.length; start += KUDOS_RECIPIENTS_PER_REQUEST) {
    const batch = input.enrollmentIds.slice(start, start + KUDOS_RECIPIENTS_PER_REQUEST);
    const result = await teachCall<GiveKudosResult>("/api/v1/teach/kudos", { method: "POST", json: { ...input, enrollmentIds: batch } });
    if (!result.ok) {
      firstError ??= result.errors.join(" ");
      merged.failed.push(...batch.map((enrollmentId) => ({ enrollmentId })));
      continue;
    }
    merged.given.push(...result.data.given);
    merged.skipped.push(...result.data.skipped);
    merged.failed.push(...(result.data.failed ?? []));
  }
  if (firstError && merged.given.length === 0) return { ok: false as const, error: firstError };
  return { ok: true as const, ...merged };
}
