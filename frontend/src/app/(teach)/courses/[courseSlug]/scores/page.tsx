import type { CourseScoreReport } from "@/shared/api/course-scores";
import { requireTeachSurface } from "@/server/auth/guards";
import { serverApiFetchOrNotFound } from "@/lib/api-server";
import { CourseInsightsTabs } from "@/components/teach/course-insights-tabs";
import { CourseScoreReportView } from "@/components/reports/course-score-report";

// The instructor's view of what learners privately scored for their course. Learners never see it.

export default async function CourseLearnerScoresPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseSlug: string }>;
  searchParams: Promise<{ chapters?: string }>;
}) {
  const { courseSlug } = await params;
  const { chapters } = await searchParams;
  await requireTeachSurface();
  const report = await serverApiFetchOrNotFound<CourseScoreReport>(`/api/v1/teach/courses/${encodeURIComponent(courseSlug)}/scores`);
  const chapterSort = chapters === "worst" ? "worst" : "course";

  return (
    <div className="space-y-7 pb-12">
      <header className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{report.course.title} · Insights</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">Learner scores</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          What learners privately scored: the course, each chapter and their reasons. Use it to see which chapters to fix first.
        </p>
      </header>
      <CourseInsightsTabs courseSlug={report.course.slug} active="scores" />
      <CourseScoreReportView
        report={report}
        chapterSort={chapterSort}
        sortHref={(next) => `/courses/${report.course.slug}/scores${next === "worst" ? "?chapters=worst" : ""}`}
      />
    </div>
  );
}
