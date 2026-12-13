import type { CourseDiagnosticsView } from "@/shared/api/teach-diagnostics";
import { requireTeachSurface } from "@/server/auth/guards";
import { serverApiFetchOrNotFound } from "@/lib/api-server";
import { CourseInsightsTabs } from "@/components/teach/course-insights-tabs";
import { CourseDiagnosticsPanel } from "@/components/teach/diagnostics/course-diagnostics-panel";

export default async function CourseDiagnosticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseSlug: string }>;
  searchParams: Promise<{ classId?: string }>;
}) {
  const { courseSlug } = await params;
  const { classId } = await searchParams;
  await requireTeachSurface();

  const query = classId ? `?classId=${encodeURIComponent(classId)}` : "";
  const diagnostics = await serverApiFetchOrNotFound<CourseDiagnosticsView>(
    `/api/v1/teach/courses/${encodeURIComponent(courseSlug)}/diagnostics${query}`,
  );

  return (
    <div className="space-y-7 pb-12">
      <header className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {diagnostics.course.title} · Insights
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">Diagnostics</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Pinpoint which chapters and blocks cause drop-offs, repeated attempts, and help requests.
        </p>
      </header>

      <CourseInsightsTabs courseSlug={diagnostics.course.slug} active="diagnostics" />
      <CourseDiagnosticsPanel diagnostics={diagnostics} />
    </div>
  );
}
