"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { organizationHref } from "@/lib/organizations";
import { Dot } from "@/components/brand/dot";
import type { EducatorOrgDashboardView } from "@/shared/api/org-educator-dashboard";
import type { OrganizationDetail } from "@/shared/api/organizations";

export function EducatorInstructorsPanel({ detail }: { detail: OrganizationDetail }) {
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
            error: err instanceof Error ? err.message : "Could not load instructor workload.",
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
      <div className="space-y-6" aria-busy="true" aria-label="Loading instructor workload">
        <div className="h-44 rounded-2xl border border-border bg-card p-6" />
        <div className="h-44 rounded-2xl border border-border bg-card p-6" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <p role="alert" className="rounded-2xl border border-border bg-card p-6 text-sm text-destructive">
        {error ?? "Could not load instructor workload."}
      </p>
    );
  }

  const { instructors, courses } = data;

  return (
    <div className="space-y-8">
      <section aria-label="Instructor workload" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Instructor workload</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              See which mentors have pending reviews or open student questions so no cohort stalls.
            </p>
          </div>
          <Link href={`${baseHref}?tab=invites`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Invite instructor <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        {instructors.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Instructor</th>
                  <th className="px-5 py-3.5 text-right font-medium">Classes</th>
                  <th className="px-5 py-3.5 text-right font-medium">Learners</th>
                  <th className="px-5 py-3.5 text-right font-medium">Pending reviews</th>
                  <th className="px-5 py-3.5 text-right font-medium">Open help</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {instructors.map((inst) => (
                  <tr key={inst.userId} className="transition-colors hover:bg-muted/30">
                    <td className="px-5 py-3.5">
                      <span className="block font-medium text-foreground">{inst.name}</span>
                      <span className="block text-xs text-muted-foreground">{inst.email}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-foreground">{inst.classCount}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-foreground">{inst.learnerCount}</td>
                    <td className={`px-5 py-3.5 text-right tabular-nums ${inst.pendingReviews > 0 ? "font-medium text-foreground" : "text-muted-foreground"}`}>
                      {inst.pendingReviews}
                    </td>
                    <td className={`px-5 py-3.5 text-right tabular-nums ${inst.openHelpThreads > 0 ? "font-medium text-foreground" : "text-muted-foreground"}`}>
                      {inst.openHelpThreads}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
            <Dot mood="wave" size={76} />
            <p className="mt-3 text-sm font-semibold text-foreground">No instructors yet</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              Invite mentors to teach cohorts, review student answers, and respond to questions.
            </p>
            <Link
              href={`${baseHref}?tab=invites`}
              className="mt-4 inline-flex h-9 items-center rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Invite an instructor
            </Link>
          </div>
        )}
      </section>

      <section aria-label="Course outcomes" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Course outcomes</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Enrollment, completion progress, and certificates issued across your organization courses.
            </p>
          </div>
          <Link href={`${baseHref}?tab=courses`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Manage courses <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        {courses.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Course</th>
                  <th className="px-5 py-3.5 text-right font-medium">Enrolled</th>
                  <th className="px-5 py-3.5 text-right font-medium">Completed</th>
                  <th className="px-5 py-3.5 font-medium">Avg progress</th>
                  <th className="px-5 py-3.5 text-right font-medium">Certificates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {courses.map((course) => (
                  <tr key={course.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-5 py-3.5 font-medium text-foreground">{course.title}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-foreground">{course.enrolledCount}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-foreground">{course.completedCount}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <div className="h-full rounded-full bg-primary" style={{ width: `${course.avgProgressPercent}%` }} />
                        </div>
                        <span className="text-xs tabular-nums text-muted-foreground">{course.avgProgressPercent}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-foreground">{course.certificatesCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center">
            <Dot mood="sleep" size={72} />
            <p className="mt-3 text-sm font-semibold text-foreground">No organization courses yet</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              Add a course to your organization so instructors can assign it to classes.
            </p>
            <Link
              href={`${baseHref}?tab=courses`}
              className="mt-4 inline-flex h-9 items-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground hover:bg-muted/50"
            >
              Go to courses
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
