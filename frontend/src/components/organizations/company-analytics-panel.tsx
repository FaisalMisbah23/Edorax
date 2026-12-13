"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { countLabel, organizationClassHref } from "@/lib/organizations";
import { Dot } from "@/components/brand/dot";
import type { OrganizationDetail } from "@/shared/api/organizations";
import type { CompanyOrgDashboardView } from "@/shared/api/org-company-dashboard";

function formatHours(hours: number): string {
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

type LoadState = {
  orgId: string;
  data: CompanyOrgDashboardView | null;
  error: string | null;
};

export function CompanyAnalyticsPanel({ detail }: { detail: OrganizationDetail }) {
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
            error: err instanceof Error ? err.message : "Could not load training analytics.",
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
  const orgHref = `/organizations/${encodeURIComponent(detail.id)}`;

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading corporate analytics">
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
      <div role="alert" className="rounded-2xl border border-border bg-card p-6 text-sm text-destructive">
        {error ?? "Could not load training analytics."}
      </div>
    );
  }

  const { kpis, seats, teams } = data;
  const totalTracked = kpis.onTimeEmployeeCount + kpis.overdueEmployeeCount;
  const onTimePct = totalTracked > 0 ? Math.round((kpis.onTimeEmployeeCount / totalTracked) * 100) : 0;
  const overduePct = totalTracked > 0 ? 100 - onTimePct : 0;
  const sortedTeams = [...teams].sort((a, b) => b.avgProgressPercent - a.avgProgressPercent);

  const summaryCells = [
    { label: "Overall completion", value: `${kpis.overallCompletionPercent}%` },
    { label: "Avg assessment score", value: kpis.averageAssessmentScorePercent !== null ? `${kpis.averageAssessmentScorePercent}%` : "N/A" },
    { label: "Study time (30d)", value: formatHours(kpis.learningHours30d) },
    { label: "Active employees (7d)", value: `${kpis.activeEmployees7d} / ${kpis.totalEmployees}` },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Training analytics</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Visual breakdown of completion, compliance, team progress, and seat capacity.
          </p>
        </div>
        <Link href={`${orgHref}?tab=reports`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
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

      <section aria-label="Deadline compliance split" className="rounded-2xl border border-border bg-card p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Employee deadline status</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Share of assigned employees currently on schedule vs. behind a module deadline.
            </p>
          </div>
          <Link href={`${orgHref}?tab=compliance`} className="text-xs font-medium text-primary hover:underline">
            View overdue list
          </Link>
        </div>

        {totalTracked > 0 ? (
          <div className="mt-5 space-y-3">
            <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${onTimePct}% on time, ${overduePct}% overdue`}>
              <div className="h-full bg-primary transition-[width]" style={{ width: `${onTimePct}%` }} />
              {overduePct > 0 ? (
                <div className="h-full bg-destructive/80 transition-[width]" style={{ width: `${overduePct}%` }} />
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-6 text-xs">
              <span className="inline-flex items-center gap-2 text-foreground">
                <span className="size-2.5 rounded-full bg-primary" aria-hidden />
                <span className="font-medium tabular-nums">{kpis.onTimeEmployeeCount} on time ({onTimePct}%)</span>
              </span>
              <span className="inline-flex items-center gap-2 text-foreground">
                <span className="size-2.5 rounded-full bg-destructive/80" aria-hidden />
                <span className="font-medium tabular-nums">{kpis.overdueEmployeeCount} overdue ({overduePct}%)</span>
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-4 rounded-xl border border-dashed border-border p-4">
            <Dot mood="sleep" size={48} />
            <p className="text-xs text-muted-foreground">
              Assign employees to a team with due dates to see the compliance split chart here.
            </p>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label="Team progress bar chart" className="rounded-2xl border border-border bg-card p-6">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Team progress comparison</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">Average completion percentage by team.</p>
            </div>
            <Link href={`${orgHref}?tab=classes`} className="text-xs font-medium text-primary hover:underline">
              All teams
            </Link>
          </div>

          {sortedTeams.length > 0 ? (
            <ul className="mt-5 space-y-4">
              {sortedTeams.map((team) => (
                <li key={team.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <Link
                      href={organizationClassHref(detail.id, team.id)}
                      className="truncate font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {team.name}
                    </Link>
                    <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                      {team.overdueCount > 0 ? (
                        <span className="text-destructive">{team.overdueCount} overdue</span>
                      ) : null}
                      <span className="font-semibold text-foreground">{team.avgProgressPercent}%</span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${team.avgProgressPercent}%` }} />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {countLabel(team.memberCount, "employee", "employees")} · Lead: {team.teacherName}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-5 flex flex-col items-center rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <Dot mood="sleep" size={60} />
              <p className="mt-2 text-xs text-muted-foreground">No teams yet to compare.</p>
            </div>
          )}
        </section>

        <section aria-label="Seat utilization bar chart" className="rounded-2xl border border-border bg-card p-6">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Seat usage by course</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {seats.totalSeats > 0
                  ? `${seats.assignedSeats} of ${seats.totalSeats} seats assigned (${seats.utilizationPercent}%)`
                  : "No course seat pools purchased yet."}
              </p>
            </div>
            <Link href={`${orgHref}?tab=billing`} className="text-xs font-medium text-primary hover:underline">
              Manage seats
            </Link>
          </div>

          {seats.pools.length > 0 ? (
            <ul className="mt-5 space-y-4">
              {seats.pools.map((pool) => (
                <li key={pool.courseId} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-foreground">{pool.courseTitle}</span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                      {pool.assignedSeats} / {pool.totalSeats} ({pool.utilizationPercent}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pool.utilizationPercent}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-5 flex flex-col items-center rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <Dot mood="sleep" size={60} />
              <p className="mt-2 text-xs text-muted-foreground">Purchase course seats in Billing to track capacity.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
