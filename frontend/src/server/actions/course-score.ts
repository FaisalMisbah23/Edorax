"use server";

import { ApiError } from "@/lib/api-client";
import { serverApiFetch } from "@/lib/api-server";
import type { CourseScoreView } from "@/shared/api/course-scores";

/** Save or update the learner's required 1 to 10 score and written comment for a course. */
export async function saveCourseScoreAction(raw: { courseSlug: string; score: number; comment: string }) {
  try {
    const data = await serverApiFetch<CourseScoreView>(`/api/v1/courses/${encodeURIComponent(raw.courseSlug)}/score`, {
      method: "PUT",
      json: { score: raw.score, comment: raw.comment },
    });
    return { ok: true as const, data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false as const, error: error.message };
    throw error;
  }
}
