import type { CourseScoreReport } from "@/shared/api/course-scores";
import { serverApiFetchOrNotFound } from "@/lib/api-server";
import { requireRole } from "@/server/auth/guards";
import { AdminBackLink, AdminPageHeader } from "@/components/admin/admin-ui";
import { CourseScoreReportView } from "@/components/reports/course-score-report";

// One course's private learner scores: the course score, each chapter and the written reasons.
// For any course; instructors see the same report for their own courses under Learner scores.

export default async function AdminCourseReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ chapters?: string }>;
}) {
  await requireRole("ADMIN");
  const { courseId } = await params;
  const { chapters } = await searchParams;
  const report = await serverApiFetchOrNotFound<CourseScoreReport>(`/api/v1/admin/course-scores/${encodeURIComponent(courseId)}`);
  const chapterSort = chapters === "worst" ? "worst" : "course";

  return (
    <div className="space-y-6">
      <AdminBackLink href="/admin/course-scores">All course scores</AdminBackLink>
      <AdminPageHeader
        eyebrow="Reports"
        title={report.course.title}
        description="What learners privately scored for this course. Nothing here is shown to learners."
      />
      <CourseScoreReportView
        report={report}
        chapterSort={chapterSort}
        sortHref={(next) => `/admin/courses/${courseId}/reports${next === "worst" ? "?chapters=worst" : ""}`}
      />
    </div>
  );
}
