"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { countLabel } from "@/lib/organizations";
import { Dot } from "@/components/brand/dot";
import type { OrganizationDetail } from "@/shared/api/organizations";
import type { CompanyOrgDashboardView } from "@/shared/api/org-company-dashboard";

function formatShortDate(iso: string | null): string {
  if (!iso) return "Not active yet";
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

type LoadState = {
  orgId: string;
  data: CompanyOrgDashboardView | null;
  error: string | null;
};

export function CompanyCompliancePanel({ detail }: { detail: OrganizationDetail }) {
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
            error: err instanceof Error ? err.message : "Could not load compliance view.",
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
      <div className="space-y-6" aria-busy="true" aria-label="Loading compliance details">
        <div className="h-44 rounded-2xl border border-border bg-card p-6" />
        <div className="h-44 rounded-2xl border border-border bg-card p-6" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div role="alert" className="rounded-2xl border border-border bg-card p-6 text-sm text-destructive">
        {error ?? "Could not load compliance details."}
      </div>
    );
  }

  const { overdueEmployees, seats } = data;

  return (
    <div className="space-y-8">
      <section aria-label="Overdue training" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Overdue training</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Employees who have passed a module deadline without finishing the required chapters.
            </p>
          </div>
          <Link href={`${orgHref}?tab=reports`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Export full report <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        {overdueEmployees.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Employee</th>
                  <th className="px-5 py-3.5 font-medium">Team</th>
                  <th className="px-5 py-3.5 font-medium">Course</th>
                  <th className="px-5 py-3.5 font-medium">Behind by</th>
                  <th className="px-5 py-3.5 font-medium">Progress</th>
                  <th className="px-5 py-3.5 font-medium">Last active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {overdueEmployees.map((emp) => (
                  <tr key={`${emp.userId}:${emp.courseId}:${emp.teamName}`} className="transition-colors hover:bg-muted/30">
                    <td className="px-5 py-3.5">
                      <span className="block font-medium text-foreground">{emp.name}</span>
                      {emp.email ? <span className="block text-xs text-muted-foreground">{emp.email}</span> : null}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">{emp.teamName}</td>
                    <td className="px-5 py-3.5 text-foreground">{emp.courseTitle}</td>
                    <td className="px-5 py-3.5 font-medium tabular-nums text-destructive">
                      {countLabel(emp.overdueModules, "module", "modules")}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <div className="h-full rounded-full bg-primary" style={{ width: `${emp.percentComplete}%` }} />
                        </div>
                        <span className="text-xs tabular-nums text-muted-foreground">{emp.percentComplete}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-muted-foreground">{formatShortDate(emp.lastActiveAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
            <Dot mood="cheer" size={76} />
            <p className="mt-3 text-sm font-semibold text-foreground">Everyone is on schedule</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              No employees have missed a module deadline. You can set or adjust due dates inside any team.
            </p>
          </div>
        )}
      </section>

      <section aria-label="Seat utilization" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Seat utilization</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {seats.totalSeats > 0
                ? `${seats.assignedSeats} of ${seats.totalSeats} seats assigned (${seats.utilizationPercent}%) · ${countLabel(seats.remainingSeats, "seat", "seats")} available`
                : "No seat pools purchased yet."}
            </p>
          </div>
          <Link href={`${orgHref}?tab=billing`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Manage billing & seats <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        {seats.pools.length > 0 ? (
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {seats.pools.map((pool) => (
              <li key={pool.courseId} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <span className="font-medium text-foreground">{pool.courseTitle}</span>
                <div className="flex items-center gap-4">
                  <div className="h-1.5 w-32 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pool.utilizationPercent}%` }} />
                  </div>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {pool.assignedSeats} / {pool.totalSeats} ({pool.utilizationPercent}%)
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center">
            <Dot mood="sleep" size={72} />
            <p className="mt-3 text-sm font-semibold text-foreground">No course seats yet</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              Purchase seats in Billing to assign paid courses to employees and teams.
            </p>
            <Link
              href={`${orgHref}?tab=billing`}
              className="mt-4 inline-flex h-9 items-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground hover:bg-muted/50"
            >
              Go to billing
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
