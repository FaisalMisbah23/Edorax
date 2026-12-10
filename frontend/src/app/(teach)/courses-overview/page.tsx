import type { Metadata } from "next";
import { Gauge } from "lucide-react";
import type { CoursesOverviewView } from "@/shared/api/teach";
import { requireTeachSurface } from "@/server/auth/guards";
import { serverApiFetch } from "@/lib/api-server";
import { CoursesOverviewTable } from "@/components/teach/courses/courses-overview-table";

export const metadata: Metadata = { title: "Courses overview" };

// Every course you teach in one table: learners, activity, completions, certificates and the
// private 1 to 10 scores, with the weakest chapters. Open a course's learners or its scores.

export default async function CoursesOverviewPage() {
  await requireTeachSurface();
  const view = await serverApiFetch<CoursesOverviewView>("/api/v1/teach/courses/overview");
  const { totals } = view;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Courses overview</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Every course you teach, with its learners and the private 1 to 10 scores learners give. A course is ready to market with {view.thresholds.readyMinScores} or more
          scores averaging {view.thresholds.readyMinAverage} or higher. Chapters below {view.thresholds.attentionBelow} need a look.
        </p>
      </div>

      <section aria-label="Totals" className="grid grid-cols-2 overflow-hidden rounded-2xl border bg-card sm:grid-cols-5">
        {[
          { label: "Courses", value: view.courses.length },
          { label: "Learners enrolled", value: totals.enrolled },
          { label: "Active 7 days", value: totals.active },
          { label: "Completions", value: `${totals.completions} · ${totals.certificates} certificates` },
          { label: "Average course score", value: totals.courseScoreAverage === null ? "No scores yet" : `${totals.courseScoreAverage.toFixed(1)} (${totals.courseScoreCount})` },
        ].map((metric) => (
          <div key={metric.label} className="border-b border-r p-4 last:col-span-2 sm:border-b-0 sm:last:col-span-1">
            <p className="text-[11px] font-medium text-muted-foreground">{metric.label}</p>
            <p className="mt-1.5 text-lg font-semibold tabular-nums">{metric.value}</p>
          </div>
        ))}
      </section>

      {view.courses.length ? (
        <CoursesOverviewTable courses={view.courses} attentionBelow={view.thresholds.attentionBelow} />
      ) : (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card/50 px-6 py-16 text-center">
          <span className="grid size-12 place-items-center rounded-2xl border bg-background">
            <Gauge className="size-5 text-muted-foreground" />
          </span>
          <h2 className="mt-4 text-base font-semibold">No courses yet</h2>
          <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">Courses you teach show up here with their learners and scores.</p>
        </div>
      )}
    </div>
  );
}
