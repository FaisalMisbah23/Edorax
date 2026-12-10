"use server";

import type { GiveKudosResult } from "@/shared/api/kudos";
import { teachCall } from "./teach-call";

/** One-click kudos with an optional note, to one learner or many. */
export async function giveKudosAction(input: { enrollmentIds: string[]; note?: string }) {
  const result = await teachCall<GiveKudosResult>("/api/v1/teach/kudos", { method: "POST", json: input });
  if (!result.ok) return { ok: false as const, error: result.errors.join(" ") };
  return { ok: true as const, ...result.data };
}
