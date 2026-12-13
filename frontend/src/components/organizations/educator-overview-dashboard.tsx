"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  BookOpen,
  CheckCircle2,
  CircleHelp,
  GraduationCap,
  MessageSquareText,
  Radio,
  Users,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { countLabel, organizationClassHref, organizationHref } from "@/lib/organizations";
import type { EducatorOrgDashboardView } from "@/shared/api/org-educator-dashboard";
import type { OrganizationDetail } from "@/shared/api/organizations";

function formatShortDate(iso: string | null): string {
  if (!iso) return "No upcoming due date";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "No upcoming due date";
  return `Next due ${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

export function EducatorOverviewDashboard({ detail }: { detail: OrganizationDetail }) {
  const [state, setState] = useState<{
    orgId: string | null;
    data: EducatorOrgDashboardView | null;
    error: string | null;
  }>({ orgId: null, data: null, error: null });

  useEffect(() => {
    let active = true;
    apiFetch<EducatorOrgDashboardView>(
      `/api/v1/organizations/${encodeURIComponent(detail.id)}/educator-dashboard`
    )
      .then((view) => {
        if (active) setState({ orgId: detail.id, data: view, error: null });
      })
      .catch((err: unknown) => {
        if (active) {
          setState({
            orgId: detail.id,
            data: null,
            error: err instanceof Error ? err.message : "Could not load educator dashboard.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [detail.id]);

  const loading = state.orgId !== detail.id;
  const { data, error } = state;

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading educator dashboard">
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card sm:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="border-b border-r border-border p-4 last:border-r-0">
              <div className="h-3 w-20 animate-pulse rounded bg-muted" />
              <div className="mt-3 h-7 w-14 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
        <div className="h-44 animate-pulse rounded-2xl border border-border bg-card" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <p
        role="alert"
        className="rounded-2xl border border-border bg-card p-4 text-sm text-destructive"
      >
        {error ?? "Could not load educator dashboard."}
      </p>
    );
  }

  const { kpis, cohorts, instructors, courses } = data;
  const baseHref = organizationHref(detail.id);

  const metrics = [
    { label: "Active classes", value: String(kpis.activeCohorts), icon: GraduationCap, note: null, alert: false },
    { label: "Learners", value: String(kpis.totalLearners), icon: Users, note: null, alert: false },
    { label: "Active 7 days", value: String(kpis.activeLearners7d), icon: Radio, note: null, alert: false },
    { label: "Completion rate", value: `${kpis.completionRatePercent}%`, icon: CheckCircle2, note: null, alert: false },
    {
      label: "Certificates",
      value: String(kpis.certificatesTotal),
      icon: Award,
      note: kpis.certificates30d > 0 ? `${kpis.certificates30d} in 30d` : null,
      alert: false,
    },
    {
      label: "Pending reviews",
      value: String(kpis.pendingReviews),
      icon: MessageSquareText,
      note: null,
      alert: kpis.pendingReviews > 0,
    },
    {
      label: "Open help",
      value: String(kpis.openHelpThreads),
      icon: CircleHelp,
      note: null,
      alert: kpis.openHelpThreads > 0,
    },
    { label: "Courses", value: String(courses.length), icon: BookOpen, note: null, alert: false },
  ];

  return (
    <div className="space-y-6">
      <section
        aria-label="Academic summary"
        className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card sm:grid-cols-4"
      >
        {metrics.map(({ label, value, icon: Icon, note, alert }) => (
          <div
            key={label}
            className="border-b border-r border-border p-4 last:border-r-0"
          >
            <div className="flex items-center gap-2 text-muted-foreground">
              <Icon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate text-[11px] font-medium">{label}</span>
              {alert ? (
                <span className="ml-auto size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
              ) : null}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <p className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                {value}
              </p>
              {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
            </div>
          </div>
        ))}
      </section>

      <section aria-label="Class health" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-foreground">Class health</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {countLabel(cohorts.length, "active class", "active classes")} across your organization.
            </p>
          </div>
          <Link
            href={`${baseHref}?tab=classes`}
            className="text-sm font-medium text-primary hover:underline"
          >
            Manage classes
          </Link>
        </div>

        {cohorts.length > 0 ? (
          <ul className="grid gap-3 xl:grid-cols-2">
            {cohorts.map((cohort) => (
              <li key={cohort.id}>
                <Link
                  href={organizationClassHref(detail.id, cohort.id)}
                  className="block rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-muted/30"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold text-foreground">{cohort.name}</h3>
                      <p className="mt-0.5 truncate text-sm text-muted-foreground">
                        {cohort.teacherName} · {countLabel(cohort.memberCount, "learner", "learners")} ·{" "}
                        {countLabel(cohort.courseCount, "course", "courses")}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                      {cohort.avgProgressPercent}%
                    </span>
                  </div>

                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, Math.max(0, cohort.avgProgressPercent))}%` }}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">{formatShortDate(cohort.nextDueAt)}</span>
                    {cohort.overdueCount > 0 ? (
                      <span className="font-medium tabular-nums text-destructive">
                        {cohort.overdueCount} overdue
                      </span>
                    ) : (
                      <span className="text-muted-foreground">0 overdue</span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
            No active classes yet. Create a class to track cohort progress and due dates.
          </p>
        )}
      </section>

      <section aria-label="Instructor workload" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Instructor workload
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Classes, learners, pending reviews, and open help threads per instructor.
            </p>
          </div>
          <Link
            href={`${baseHref}?tab=people`}
            className="text-sm font-medium text-primary hover:underline"
          >
            Manage people
          </Link>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Instructor</th>
                <th className="px-4 py-3 text-right font-medium">Classes</th>
                <th className="px-4 py-3 text-right font-medium">Learners</th>
                <th className="px-4 py-3 text-right font-medium">Pending reviews</th>
                <th className="px-4 py-3 text-right font-medium">Open help</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {instructors.length > 0 ? (
                instructors.map((instructor) => (
                  <tr key={instructor.userId} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3 align-middle">
                      <span className="block font-medium text-foreground">{instructor.name}</span>
                      <span className="block text-xs text-muted-foreground">{instructor.email}</span>
                    </td>
                    <td className="px-4 py-3 text-right align-middle tabular-nums">
                      {instructor.classCount}
                    </td>
                    <td className="px-4 py-3 text-right align-middle tabular-nums">
                      {instructor.learnerCount}
                    </td>
                    <td className="px-4 py-3 text-right align-middle tabular-nums">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        {instructor.pendingReviews > 0 ? (
                          <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                        ) : null}
                        {instructor.pendingReviews}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right align-middle tabular-nums">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        {instructor.openHelpThreads > 0 ? (
                          <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                        ) : null}
                        {instructor.openHelpThreads}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No instructors assigned yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Courses snapshot" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-foreground">Top courses</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Enrollment, completion, average progress, and certificates issued.
            </p>
          </div>
          <Link
            href={`${baseHref}?tab=courses`}
            className="text-sm font-medium text-primary hover:underline"
          >
            Manage courses
          </Link>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Course</th>
                <th className="px-4 py-3 text-right font-medium">Enrolled</th>
                <th className="px-4 py-3 text-right font-medium">Completed</th>
                <th className="px-4 py-3 text-right font-medium">Avg progress</th>
                <th className="px-4 py-3 text-right font-medium">Certificates</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {courses.length > 0 ? (
                courses.map((course) => (
                  <tr key={course.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3 align-middle font-medium text-foreground">
                      {course.title}
                    </td>
                    <td className="px-4 py-3 text-right align-middle tabular-nums">
                      {course.enrolledCount}
                    </td>
                    <td className="px-4 py-3 text-right align-middle tabular-nums">
                      {course.completedCount}
                    </td>
                    <td className="px-4 py-3 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${Math.min(100, Math.max(0, course.avgProgressPercent))}%` }}
                          />
                        </div>
                        <span className="w-9 text-right tabular-nums">
                          {course.avgProgressPercent}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right align-middle tabular-nums">
                      {course.certificatesCount}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No organization courses yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
