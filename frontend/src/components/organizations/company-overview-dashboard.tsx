"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock3,
  Gauge,
  Radio,
  Ticket,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { countLabel, organizationClassHref } from "@/lib/organizations";
import type { OrganizationDetail } from "@/shared/api/organizations";
import type { CompanyOrgDashboardView } from "@/shared/api/org-company-dashboard";

function formatShortDate(iso: string | null): string {
  if (!iso) return "None";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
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
      <div className="space-y-6" aria-busy="true" aria-label="Loading corporate training dashboard">
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card sm:grid-cols-4 lg:grid-cols-7">
          {Array.from({ length: 7 }).map((_, index) => (
            <div key={index} className="border-b border-r border-border p-4 last:border-r-0 lg:border-b-0">
              <div className="h-3 w-20 rounded bg-muted" />
              <div className="mt-3 h-6 w-14 rounded bg-muted" />
            </div>
          ))}
        </div>
        <div className="h-40 rounded-2xl border border-border bg-card p-5">
          <div className="h-4 w-40 rounded bg-muted" />
          <div className="mt-4 h-3 w-full rounded bg-muted" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div role="alert" className="rounded-2xl border border-border bg-card p-5 text-sm text-destructive">
        {error ?? "Could not load training overview."}
      </div>
    );
  }

  const { kpis, seats, teams, overdueEmployees } = data;
  const orgHref = `/organizations/${encodeURIComponent(detail.id)}`;

  const kpiItems = [
    { label: "Completion", value: `${kpis.overallCompletionPercent}%`, icon: Gauge, destructive: false },
    { label: "On-time", value: kpis.onTimeEmployeeCount, icon: CheckCircle2, destructive: false },
    { label: "Overdue", value: kpis.overdueEmployeeCount, icon: AlertCircle, destructive: kpis.overdueEmployeeCount > 0 },
    { label: "Active 7d", value: kpis.activeEmployees7d, icon: Radio, destructive: false },
    { label: "Study (30d)", value: formatHours(kpis.learningHours30d), icon: Clock3, destructive: false },
    {
      label: "Avg score",
      value: kpis.averageAssessmentScorePercent !== null ? `${kpis.averageAssessmentScorePercent}%` : "N/A",
      icon: Award,
      destructive: false,
    },
    {
      label: "Seats used",
      value: seats.totalSeats > 0 ? `${seats.assignedSeats}/${seats.totalSeats}` : "0",
      icon: Ticket,
      destructive: false,
    },
  ];

  return (
    <div className="space-y-6">
      <section
        aria-label="Training summary"
        className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card sm:grid-cols-4 lg:grid-cols-7"
      >
        {kpiItems.map(({ label, value, icon: Icon, destructive }) => (
          <div key={label} className="border-b border-r border-border p-4 last:border-r-0 lg:border-b-0">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Icon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate text-[11px] font-medium">{label}</span>
            </div>
            <p
              className={`mt-2 text-xl font-semibold tabular-nums tracking-tight ${
                destructive ? "text-destructive" : "text-foreground"
              }`}
            >
              {value}
            </p>
          </div>
        ))}
      </section>

      <section aria-label="Seat utilization" className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-foreground">Seat utilization</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {seats.totalSeats > 0
                ? `${seats.assignedSeats} of ${seats.totalSeats} seats assigned (${seats.utilizationPercent}%) · ${countLabel(seats.remainingSeats, "seat", "seats")} remaining`
                : "No course seats purchased yet."}
            </p>
          </div>
          <Link href={`${orgHref}?tab=billing`} className="text-sm font-medium text-primary hover:underline">
            Manage seats
          </Link>
        </div>

        {seats.totalSeats > 0 ? (
          <div className="mt-4 space-y-4">
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className="h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${seats.utilizationPercent}%` }}
              />
            </div>

            {seats.pools.length > 0 ? (
              <ul className="divide-y divide-border border-t border-border">
                {seats.pools.map((pool) => (
                  <li key={pool.courseId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <span className="font-medium text-foreground">{pool.courseTitle}</span>
                    <div className="flex items-center gap-4">
                      <div className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-muted sm:block" aria-hidden>
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${pool.utilizationPercent}%` }}
                        />
                      </div>
                      <span className="tabular-nums text-muted-foreground">
                        {pool.assignedSeats}/{pool.totalSeats} ({pool.utilizationPercent}%)
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      <section aria-label="Team progress" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-foreground">Team health</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {countLabel(teams.length, "active team", "active teams")} ·{" "}
              {countLabel(kpis.totalEmployees, "assigned employee", "assigned employees")}
            </p>
          </div>
          <Link href={`${orgHref}?tab=classes`} className="text-sm font-medium text-primary hover:underline">
            Manage teams
          </Link>
        </div>

        {teams.length > 0 ? (
          <ul className="grid gap-3 xl:grid-cols-2">
            {teams.map((team) => (
              <li key={team.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`size-1.5 shrink-0 rounded-full ${
                          team.overdueCount > 0 ? "bg-destructive" : "bg-primary"
                        }`}
                        aria-hidden
                      />
                      <Link
                        href={organizationClassHref(detail.id, team.id)}
                        className="truncate font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {team.name}
                      </Link>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {team.teacherName} · {countLabel(team.memberCount, "employee", "employees")} ·{" "}
                      {countLabel(team.courseCount, "course", "courses")}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                    {team.avgProgressPercent}%
                  </span>
                </div>

                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div
                    className="h-full rounded-full bg-primary transition-[width]"
                    style={{ width: `${team.avgProgressPercent}%` }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className={team.overdueCount > 0 ? "font-medium text-destructive tabular-nums" : ""}>
                    {team.overdueCount > 0
                      ? `${countLabel(team.overdueCount, "employee", "employees")} overdue`
                      : "On track"}
                  </span>
                  <span>Next due: {formatShortDate(team.nextDueAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
            No teams yet. Create a team to assign courses and track progress.
          </p>
        )}
      </section>

      <section aria-label="Overdue compliance" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-foreground">Overdue training</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Employees with past-due modules that are not yet completed.
            </p>
          </div>
          <Link href={`${orgHref}?tab=reports`} className="text-sm font-medium text-primary hover:underline">
            View full reports
          </Link>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Employee</th>
                <th className="px-4 py-3 font-medium">Team</th>
                <th className="px-4 py-3 font-medium">Course</th>
                <th className="px-4 py-3 font-medium">Overdue modules</th>
                <th className="px-4 py-3 font-medium">Progress</th>
                <th className="px-4 py-3 font-medium">Last active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {overdueEmployees.length > 0 ? (
                overdueEmployees.map((row) => (
                  <tr key={`${row.userId}:${row.teamId}:${row.courseId}`} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3 align-middle">
                      <span className="block font-medium text-foreground">{row.name}</span>
                      {row.email && row.email !== row.name ? (
                        <span className="block text-xs text-muted-foreground">{row.email}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 align-middle text-muted-foreground">{row.teamName}</td>
                    <td className="px-4 py-3 align-middle text-foreground">{row.courseTitle}</td>
                    <td className="px-4 py-3 align-middle font-medium tabular-nums text-destructive">
                      {row.overdueModules}
                    </td>
                    <td className="px-4 py-3 align-middle tabular-nums text-foreground">{row.percentComplete}%</td>
                    <td className="px-4 py-3 align-middle text-muted-foreground">
                      {row.lastActiveAt ? formatShortDate(row.lastActiveAt) : "Never"}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    All assigned employees are on schedule.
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
