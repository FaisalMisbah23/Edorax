"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { countLabel, organizationClassHref } from "@/lib/organizations";
import { Dot } from "@/components/brand/dot";
import type { OrganizationDetail } from "@/shared/api/organizations";
import type { CompanyOrgDashboardView } from "@/shared/api/org-company-dashboard";

function formatShortDate(iso: string | null): string {
  if (!iso) return "No upcoming deadline";
  return `Due ${new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

function formatHours(hours: number): string {
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

type LoadState = {
  orgId: string;
  data: CompanyOrgDashboardView | null;
  error: string | null;
};

export function CompanyOverviewDashboard({ detail }: { detail: OrganizationDetail }) {
  const [state, setState] = useState<LoadState | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<CompanyOrgDashboardView>(
      `/api/v1/organizations/${encodeURIComponent(detail.id)}/company-dashboard`,
    )
      .then((view) => {
        if (active) setState({ orgId: detail.id, data: view, error: null });
      })
      .catch((err) => {
        if (active) {
          setState({
            orgId: detail.id,
            data: null,
            error: err instanceof Error ? err.message : "Could not load training overview.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [detail.id]);

  const loading = state === null || state.orgId !== detail.id;
  const data = loading ? null : state.data;
  const error = loading ? null : state.error;

  if (loading) {
    return (
      <div className="space-y-8" aria-busy="true" aria-label="Loading corporate training overview">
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
      <div role="alert" className="rounded-2xl border border-border bg-card p-6 text-sm text-destructive">
        {error ?? "Could not load training overview."}
      </div>
    );
  }

  const { kpis, seats, teams } = data;
  const orgHref = `/organizations/${encodeURIComponent(detail.id)}`;

  const hero = teams.length === 0
    ? {
        eyebrow: "Next step",
        title: "Create your first team to launch employee training",
        body: "Group employees by department or role, assign courses, and set clear module deadlines.",
        primaryLabel: "Create a team",
        primaryHref: `${orgHref}?tab=classes`,
        secondaryLabel: "Invite people",
        secondaryHref: `${orgHref}?tab=invites`,
      }
    : kpis.overdueEmployeeCount > 0
      ? {
          eyebrow: "Action needed",
          title: `${countLabel(kpis.overdueEmployeeCount, "employee is", "employees are")} behind on a deadline`,
          body: `${kpis.onTimeEmployeeCount} of ${kpis.totalEmployees} assigned employees are on schedule across ${countLabel(teams.length, "active team", "active teams")}.`,
          primaryLabel: "Review overdue training",
          primaryHref: `${orgHref}?tab=compliance`,
          secondaryLabel: "Open reports",
          secondaryHref: `${orgHref}?tab=reports`,
        }
      : {
          eyebrow: "Training status",
          title: "Your teams are on track",
          body: `${kpis.overallCompletionPercent}% average completion across ${countLabel(teams.length, "active team", "active teams")} with ${formatHours(kpis.learningHours30d)} studied in the last 30 days.`,
          primaryLabel: "View teams",
          primaryHref: `${orgHref}?tab=classes`,
          secondaryLabel: "Open compliance",
          secondaryHref: `${orgHref}?tab=compliance`,
        };

  return (
    <div className="space-y-8">
      <section
        aria-label="Training status overview"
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
              src="/images/org/corporate-training-hero.jpg"
              alt="Engineering team reviewing hands-on training progress together"
              className="aspect-[16/10] w-full object-cover"
            />
          </div>
        </div>
      </section>

      <section aria-label="Key takeaways" className="grid gap-4 md:grid-cols-3">
        <Link
          href={`${orgHref}?tab=reports`}
          className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
        >
          <div>
            <p className="text-xs font-medium text-muted-foreground">Training progress</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-foreground">
              {kpis.overallCompletionPercent}%
            </p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {countLabel(kpis.activeEmployees7d, "employee", "employees")} active this week · {formatHours(kpis.learningHours30d)} studied in 30d
              {kpis.averageAssessmentScorePercent !== null ? ` · ${kpis.averageAssessmentScorePercent}% avg score` : ""}
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:underline">
            View reports <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </Link>

        <Link
          href={`${orgHref}?tab=compliance`}
          className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
        >
          <div>
            <p className="text-xs font-medium text-muted-foreground">Deadline compliance</p>
            <p className={`mt-2 text-3xl font-semibold tabular-nums tracking-tight ${kpis.overdueEmployeeCount > 0 ? "text-destructive" : "text-foreground"}`}>
              {kpis.overdueEmployeeCount > 0 ? `${kpis.overdueEmployeeCount} overdue` : "All on time"}
            </p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {kpis.totalEmployees > 0
                ? `${kpis.onTimeEmployeeCount} of ${kpis.totalEmployees} assigned employees are on schedule.`
                : "Assign employees to a team with due dates to track compliance."}
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:underline">
            Open compliance <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </Link>

        <Link
          href={`${orgHref}?tab=billing`}
          className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
        >
          <div>
            <p className="text-xs font-medium text-muted-foreground">Course seats</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-foreground">
              {seats.totalSeats > 0 ? `${seats.assignedSeats} / ${seats.totalSeats}` : "No seats"}
            </p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {seats.totalSeats > 0
                ? `${seats.utilizationPercent}% used · ${countLabel(seats.remainingSeats, "seat", "seats")} available to assign.`
                : "Purchase course seats to enroll employees across teams."}
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:underline">
            Manage seats <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </Link>
      </section>

      <section aria-label="Teams snapshot" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-foreground">Teams</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Open a team to manage members, assigned courses, and deadlines.
            </p>
          </div>
          <Link href={`${orgHref}?tab=classes`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            {teams.length > 2 ? `See all ${teams.length} teams` : "Manage teams"}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        {teams.length > 0 ? (
          <ul className="grid gap-4 md:grid-cols-2">
            {teams.slice(0, 2).map((team) => (
              <li key={team.id}>
                <Link
                  href={organizationClassHref(detail.id, team.id)}
                  className="block rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-foreground">{team.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Lead: {team.teacherName} · {countLabel(team.memberCount, "employee", "employees")} · {countLabel(team.courseCount, "course", "courses")}
                      </p>
                    </div>
                    <span className="shrink-0 text-base font-semibold tabular-nums text-foreground">
                      {team.avgProgressPercent}%
                    </span>
                  </div>
                  <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${team.avgProgressPercent}%` }} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                    <span className={team.overdueCount > 0 ? "font-medium text-destructive tabular-nums" : ""}>
                      {team.overdueCount > 0 ? `${countLabel(team.overdueCount, "employee", "employees")} overdue` : "On track"}
                    </span>
                    <span>{formatShortDate(team.nextDueAt)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center">
            <Dot mood="sleep" size={72} />
            <p className="mt-3 text-sm font-semibold text-foreground">No teams created yet</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              Create a team to group employees, assign courses in bulk, and track training deadlines.
            </p>
            <Link
              href={`${orgHref}?tab=classes`}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Create your first team
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
