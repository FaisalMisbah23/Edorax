import { prisma } from "../../db/prisma.js";
import { NotFoundError } from "../../utils/errors.js";
import type { AuthenticatedOrganization } from "../../types/auth.js";

type Through = "THIS_ORGANIZATION" | "ANOTHER_ORGANIZATION" | "DIRECT";

/**
 * Where one learner stands on one course anywhere on Edorax, for an organisation about to assign it.
 *
 * `/progress` answers for the asking organisation's own seat only. Edorax is one platform, though:
 * a learner who finished the course on their own, or through another organisation, has finished it,
 * and the assigner should know that before giving it again. This says so without saying anything
 * else — never which organisation, who assigned it, or any score.
 *
 * Only for a course the organisation itself has an allocation of, so it cannot be used to probe the
 * catalogue. Cancelled and dropped enrollments count as nothing.
 */
export async function getLearnerCourseStatus(
  org: AuthenticatedOrganization,
  input: { courseId: string; learnerEmail: string }
) {
  const courseId = input.courseId;
  const learnerEmail = input.learnerEmail.trim().toLowerCase();

  const allocation = await prisma.organizationCourse.findUnique({
    where: { organizationId_courseId: { organizationId: org.id, courseId } },
    select: { id: true },
  });
  if (!allocation) throw new NotFoundError("Course not found");

  const rows = await prisma.enrollment.findMany({
    where: {
      courseId,
      lifecycle: { not: "CANCELLED" },
      status: { not: "DROPPED" },
      OR: [{ learnerProfile: { email: learnerEmail } }, { user: { email: learnerEmail } }],
    },
    select: { organizationId: true, lifecycle: true, status: true, percentComplete: true, completedAt: true },
  });

  const through = (organizationId: string | null): Through =>
    organizationId === org.id ? "THIS_ORGANIZATION" : organizationId ? "ANOTHER_ORGANIZATION" : "DIRECT";
  const isDone = (r: (typeof rows)[number]) => r.lifecycle === "COMPLETED" || r.status === "COMPLETED";

  // Finished anywhere beats under way anywhere; then the furthest along.
  const best = [...rows].sort((a, b) => Number(isDone(b)) - Number(isDone(a)) || b.percentComplete - a.percentComplete)[0];
  if (!best) {
    return { course_id: courseId, learner_email: learnerEmail, state: "NONE", lifecycle: null, percent_complete: 0, completed_at: null, through: null };
  }
  const done = isDone(best);
  return {
    course_id: courseId,
    learner_email: learnerEmail,
    state: done ? "COMPLETED" : best.percentComplete > 0 ? "IN_PROGRESS" : "ENROLLED",
    lifecycle: done ? "COMPLETED" : best.lifecycle,
    percent_complete: done ? 100 : best.percentComplete,
    completed_at: best.completedAt?.toISOString() ?? null,
    through: through(best.organizationId),
  };
}
