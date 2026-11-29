import { z } from "zod";
import { id } from "./common.js";
import { params } from "./common.js";
import { MODULE_VERSION_NOTE_MAX } from "../shared/api/module-versions.js";
import {
  COURSE_SCORE_COMMENT_MAX,
  COURSE_SCORE_COMMENT_MIN,
  COURSE_SCORE_MAX,
  COURSE_SCORE_MIN,
} from "../shared/api/course-scores.js";

export const courseSlugParams = params("courseSlug");

export const chapterPathParams = z.object({ courseSlug: id, chapterSlug: id });

export const chooseVariantBody = z.object({ variantSlug: id });
export const chooseSpecialisationBody = z.object({ specialisationSlug: id });

export const courseRatingBody = z.object({
  /** 1–5 stars. */
  rating: z.number().int().min(1).max(5),
  /** Optional written review, shown publicly on the course page. */
  review: z.string().trim().max(1000).nullable().optional(),
});
export type CourseRatingBody = z.infer<typeof courseRatingBody>;

export const courseScoreBody = z.object({
  score: z.number().int().min(COURSE_SCORE_MIN).max(COURSE_SCORE_MAX),
  comment: z
    .string()
    .trim()
    .min(COURSE_SCORE_COMMENT_MIN, `Write at least ${COURSE_SCORE_COMMENT_MIN} characters so the instructor can act on it.`)
    .max(COURSE_SCORE_COMMENT_MAX),
});
export type CourseScoreBody = z.infer<typeof courseScoreBody>;

export const courseReviewsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(5),
});

export const modulePathParams = z.object({ courseSlug: id, moduleKey: id });
export const chooseModuleVersionBody = z.object({ versionKey: id });
export const moduleVersionFeedbackBody = z.object({
  /** The version the learner found better; `default` for the module's own lessons. */
  versionKey: id,
  note: z.string().trim().max(MODULE_VERSION_NOTE_MAX).nullable().optional(),
});
