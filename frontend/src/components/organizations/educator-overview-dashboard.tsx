"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { countLabel, organizationClassHref, organizationHref } from "@/lib/organizations";
import { Dot } from "@/components/brand/dot";
import type { EducatorOrgDashboardView } from "@/shared/api/org-educator-dashboard";
import type { OrganizationDetail } from "@/shared/api/organizations";

function formatShortDate(iso: string | null): string {
  if (!iso) return "No upcoming due date";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "No upcoming due date";
  return `Due ${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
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
            error: err instanceof Error ? err.message : "Could not load educator overview.",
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
      <div className="space-y-8" aria-busy="true" aria-label="Loading educator overview">
        <div className="h-44 rounded-2xl border border-border bg-card p-6" />
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-28 rounded-2xl border border-border bg-card p-5" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <p role="alert" className="rounded-2xl border border-border bg-card p-6 text-sm text-destructive">
        {error ?? "Could not load educator overview."}
      </p>
    );
  }

  const { kpis, cohorts, instructors, courses } = data;
  const baseHref = organizationHref(detail.id);
  const waitingTotal = kpis.pendingReviews + kpis.openHelpThreads;

  const hero = cohorts.length === 0
    ? {
        eyebrow: "Next step",
        title: "Create your first class to welcome learners",
        body: "Set up a cohort, assign an instructor and courses, and share a join link with your students.",
        primaryLabel: "Create a class",
        primaryHref: `${baseHref}?tab=classes`,
        secondaryLabel: "Invite instructors",
        secondaryHref: `${baseHref}?tab=invites`,
      }
    : waitingTotal > 0
      ? {
          eyebrow: "Instructor attention",
          title: `${countLabel(kpis.pendingReviews, "review", "reviews")} and ${countLabel(kpis.openHelpThreads, "learner question", "learner questions")} are waiting`,
          body: `Check workload across ${countLabel(instructors.length, "instructor", "instructors")} so students stay unblocked in ${countLabel(cohorts.length, "active class", "active classes")}.`,
          primaryLabel: "Check instructor workload",
          primaryHref: `${baseHref}?tab=instructors`,
          secondaryLabel: "Manage classes",
          secondaryHref: `${baseHref}?tab=classes`,
        }
      : {
          eyebrow: "Academy status",
          title: "All cohorts are running smoothly",
          body: `${kpis.completionRatePercent}% course completion across ${countLabel(kpis.totalLearners, "learner", "learners")} with ${countLabel(kpis.certificatesTotal, "certificate", "certificates")} issued.`,
          primaryLabel: "Manage classes",
          primaryHref: `${baseHref}?tab=classes`,
          secondaryLabel: "View instructors",
          secondaryHref: `${baseHref}?tab=instructors`,
        };

  return (
    <div className="space-y-8">
      <section
        aria-label="Academy status overview"
        className="grid items-center gap-6 overflow-hidden rounded-2xl border border-border bg-card p-6 lg:grid-cols-12 lg:p-7"
      >
        <div className="space-y-4 lg:col-span-7">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
            {hero.eyebrow}
          </p>
          <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            {hero.title}
          </h2>
          <p className="max-w-xl text-sm leading-6 text-muted-foreground">
            {hero.body}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href={hero.primaryHref}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              {hero.primaryLabel}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link
              href={hero.secondaryHref}
              className="inline-flex h-10 items-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted/50"
            >
              {hero.secondaryLabel}
            </Link>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="overflow-hidden rounded-xl border border-border bg-[#F6F7FB]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/org/educator-academy-hero.jpg"
              alt="Instructor teaching a technical cohort with laptops and course diagrams"
              className="aspect-[16/10] w-full object-cover"
            />
          </div>
        </div>
      </section>

      <section aria-label="Key takeaways" className="grid gap-4 md:grid-cols-3">
        <Link
          href={`${baseHref}?tab=classes`}
          className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
        >
          <div>
            <p className="text-xs font-medium text-muted-foreground">Active cohorts</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-foreground">
              {countLabel(kpis.activeCohorts, "class", "classes")}
            </p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {countLabel(kpis.totalLearners, "learner", "learners")} enrolled · {kpis.activeLearners7d} active this week
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:underline">
            Manage classes <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </Link>

        <Link
          href={`${baseHref}?tab=instructors`}
          className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
        >
          <div>
            <p className="text-xs font-medium text-muted-foreground">Instructor queue</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-foreground">
              {waitingTotal > 0 ? `${waitingTotal} waiting` : "All caught up"}
            </p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {countLabel(kpis.pendingReviews, "pending review", "pending reviews")} · {countLabel(kpis.openHelpThreads, "open question", "open questions")} across {countLabel(instructors.length, "instructor", "instructors")}
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:underline">
            View instructors <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </Link>

        <Link
          href={`${baseHref}?tab=courses`}
          className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
        >
          <div>
            <p className="text-xs font-medium text-muted-foreground">Student outcomes</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-foreground">
              {kpis.completionRatePercent}%
            </p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {countLabel(kpis.certificatesTotal, "certificate", "certificates")} issued ({kpis.certificates30d} in 30d) · {countLabel(courses.length, "course", "courses")}
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:underline">
            View courses <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </Link>
      </section>

      <section aria-label="Active cohorts snapshot" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-foreground">Active classes</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Open a class to view its gradebook, due dates, and learner roster.
            </p>
          </div>
          <Link href={`${baseHref}?tab=classes`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            {cohorts.length > 2 ? `See all ${cohorts.length} classes` : "Manage classes"}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        {cohorts.length > 0 ? (
          <ul className="grid gap-4 md:grid-cols-2">
            {cohorts.slice(0, 2).map((cohort) => (
              <li key={cohort.id}>
                <Link
                  href={organizationClassHref(detail.id, cohort.id)}
                  className="block rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-foreground">{cohort.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {cohort.teacherName} · {countLabel(cohort.memberCount, "learner", "learners")} · {countLabel(cohort.courseCount, "course", "courses")}
                      </p>
                    </div>
                    <span className="shrink-0 text-base font-semibold tabular-nums text-foreground">
                      {cohort.avgProgressPercent}%
                    </span>
                  </div>
                  <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, Math.max(0, cohort.avgProgressPercent))}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                    <span className={cohort.overdueCount > 0 ? "font-medium text-destructive tabular-nums" : ""}>
                      {cohort.overdueCount > 0 ? `${cohort.overdueCount} overdue` : "On track"}
                    </span>
                    <span>{formatShortDate(cohort.nextDueAt)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center">
            <Dot mood="sleep" size={72} />
            <p className="mt-3 text-sm font-semibold text-foreground">No active classes yet</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              Create your first class to organize students into cohorts and track progress together.
            </p>
            <Link
              href={`${baseHref}?tab=classes`}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Create your first class
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
