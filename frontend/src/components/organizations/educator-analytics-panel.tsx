"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { countLabel, organizationClassHref, organizationHref } from "@/lib/organizations";
import { Dot } from "@/components/brand/dot";
import type { EducatorOrgDashboardView } from "@/shared/api/org-educator-dashboard";
import type { OrganizationDetail } from "@/shared/api/organizations";

export function EducatorAnalyticsPanel({ detail }: { detail: OrganizationDetail }) {
  const [state, setState] = useState<{
    orgId: string | null;
    data: EducatorOrgDashboardView | null;
    error: string | null;
  }>({ orgId: null, data: null, error: null });

  useEffect(() => {
    let active = true;
    apiFetch<EducatorOrgDashboardView>(
      `/api/v1/organizations/${encodeURIComponent(detail.id)}/educator-dashboard`,
    )
      .then((view) => {
        if (active) setState({ orgId: detail.id, data: view, error: null });
      })
      .catch((err: unknown) => {
        if (active) {
          setState({
            orgId: detail.id,
            data: null,
            error: err instanceof Error ? err.message : "Could not load academy analytics.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [detail.id]);

  const loading = state.orgId !== detail.id;
  const { data, error } = state;
  const baseHref = organizationHref(detail.id);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading academy analytics">
        <div className="h-24 rounded-2xl border border-border bg-card" />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-64 rounded-2xl border border-border bg-card" />
          <div className="h-64 rounded-2xl border border-border bg-card" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <p role="alert" className="rounded-2xl border border-border bg-card p-6 text-sm text-destructive">
        {error ?? "Could not load academy analytics."}
      </p>
    );
  }

  const { kpis, cohorts, instructors, courses } = data;
  const sortedCohorts = [...cohorts].sort((a, b) => b.avgProgressPercent - a.avgProgressPercent);
  const sortedCourses = [...courses].sort((a, b) => b.avgProgressPercent - a.avgProgressPercent);
  const maxWorkload = Math.max(
    1,
    ...instructors.map((inst) => inst.pendingReviews + inst.openHelpThreads),
  );

  const summaryCells = [
    { label: "Completion rate", value: `${kpis.completionRatePercent}%` },
    { label: "Active learners (7d)", value: `${kpis.activeLearners7d} / ${kpis.totalLearners}` },
    { label: "Certificates issued", value: `${kpis.certificatesTotal} (${kpis.certificates30d} in 30d)` },
    { label: "Open instructor queue", value: `${kpis.pendingReviews + kpis.openHelpThreads}` },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Academy analytics</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Visual comparison of cohort progress, course completion, and instructor workload.
          </p>
        </div>
        <Link href={`${baseHref}?tab=reports`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          Open full reports <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card lg:grid-cols-4">
        {summaryCells.map((cell) => (
          <div key={cell.label} className="border-b border-r border-border p-5 last:border-r-0 lg:border-b-0">
            <dt className="text-xs font-medium text-muted-foreground">{cell.label}</dt>
            <dd className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-foreground">{cell.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label="Cohort progress bar chart" className="rounded-2xl border border-border bg-card p-6">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Class progress comparison</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">Average learner completion across active cohorts.</p>
            </div>
            <Link href={`${baseHref}?tab=classes`} className="text-xs font-medium text-primary hover:underline">
              All classes
            </Link>
          </div>

          {sortedCohorts.length > 0 ? (
            <ul className="mt-5 space-y-4">
              {sortedCohorts.map((cohort) => (
                <li key={cohort.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <Link
                      href={organizationClassHref(detail.id, cohort.id)}
                      className="truncate font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {cohort.name}
                    </Link>
                    <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                      {cohort.overdueCount > 0 ? (
                        <span className="text-destructive">{cohort.overdueCount} overdue</span>
                      ) : null}
                      <span className="font-semibold text-foreground">{cohort.avgProgressPercent}%</span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div
                      className="h-full rounded-full bg-primary transition-[width]"
                      style={{ width: `${Math.min(100, Math.max(0, cohort.avgProgressPercent))}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {cohort.teacherName} · {countLabel(cohort.memberCount, "learner", "learners")}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-5 flex flex-col items-center rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <Dot mood="sleep" size={60} />
              <p className="mt-2 text-xs text-muted-foreground">Create classes to compare cohort progress.</p>
            </div>
          )}
        </section>

        <section aria-label="Course outcomes bar chart" className="rounded-2xl border border-border bg-card p-6">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Course progress & certificates</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">Average progress and completions per course.</p>
            </div>
            <Link href={`${baseHref}?tab=courses`} className="text-xs font-medium text-primary hover:underline">
              All courses
            </Link>
          </div>

          {sortedCourses.length > 0 ? (
            <ul className="mt-5 space-y-4">
              {sortedCourses.map((course) => (
                <li key={course.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-foreground">{course.title}</span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                      {course.avgProgressPercent}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div
                      className="h-full rounded-full bg-primary transition-[width]"
                      style={{ width: `${Math.min(100, Math.max(0, course.avgProgressPercent))}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {course.enrolledCount} enrolled · {course.completedCount} completed · {countLabel(course.certificatesCount, "certificate", "certificates")}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-5 flex flex-col items-center rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <Dot mood="sleep" size={60} />
              <p className="mt-2 text-xs text-muted-foreground">Add organization courses to see outcomes here.</p>
            </div>
          )}
        </section>
      </div>

      <section aria-label="Instructor workload bar chart" className="rounded-2xl border border-border bg-card p-6">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Instructor queue distribution</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Open reviews and learner questions waiting on each instructor.
            </p>
          </div>
          <Link href={`${baseHref}?tab=instructors`} className="text-xs font-medium text-primary hover:underline">
            View instructor table
          </Link>
        </div>

        {instructors.length > 0 ? (
          <ul className="mt-5 space-y-4">
            {instructors.map((inst) => {
              const total = inst.pendingReviews + inst.openHelpThreads;
              const widthPct = total > 0 ? Math.max(6, Math.round((total / maxWorkload) * 100)) : 0;
              return (
                <li key={inst.userId} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-foreground">{inst.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {countLabel(inst.pendingReviews, "review", "reviews")} · {countLabel(inst.openHelpThreads, "question", "questions")}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${widthPct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-5 flex items-center gap-4 rounded-xl border border-dashed border-border p-4">
            <Dot mood="wave" size={48} />
            <p className="text-xs text-muted-foreground">Invite instructors to see queue distribution here.</p>
          </div>
        )}
      </section>
    </div>
  );
}
