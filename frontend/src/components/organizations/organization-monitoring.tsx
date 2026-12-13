"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, ClipboardCheck, GraduationCap, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { countLabel, organizationErrorText } from "@/lib/organizations";
import { cn } from "@/lib/utils";
import type { OrganizationDetail } from "@/shared/api/organizations";
import type {
  OrgMentorMonitoringView,
  OrgMonitoringAttentionReason,
  OrgMonitoringClassSummary,
  OrgMonitoringLearnerAttention,
} from "@/shared/api/org-mentor-monitoring";

type AttentionFilter = "all" | "waiting" | "overdue" | "quiet";

const ACTION_LINK_CLASS =
  "inline-flex h-8 items-center justify-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const PRIMARY_ACTION_LINK_CLASS =
  "inline-flex h-8 items-center justify-center gap-1 rounded-md border border-primary bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const HEADER_LINK_CLASS =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function ProgressBar({ percent, size = "md" }: { percent: number; size?: "sm" | "md" }) {
  const safe = clampPercent(percent);
  return (
    <div
      className={cn(
        "w-full overflow-hidden rounded-full bg-muted",
        size === "sm" ? "h-1.5" : "h-2",
      )}
      role="progressbar"
      aria-valuenow={safe}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-300"
        style={{ width: `${safe}%` }}
      />
    </div>
  );
}

function StatusDot({
  tone,
  children,
}: {
  tone: "primary" | "danger" | "warning" | "success" | "muted";
  children: React.ReactNode;
}) {
  const dotClass =
    tone === "primary"
      ? "bg-primary"
      : tone === "danger"
        ? "bg-rose-600 dark:bg-rose-400"
        : tone === "warning"
          ? "bg-amber-500 dark:bg-amber-400"
          : tone === "success"
            ? "bg-emerald-600 dark:bg-emerald-400"
            : "bg-muted-foreground/60";

  const textClass =
    tone === "danger"
      ? "text-rose-700 dark:text-rose-300"
      : tone === "warning"
        ? "text-amber-700 dark:text-amber-300"
        : tone === "primary"
          ? "text-primary"
          : tone === "success"
            ? "text-emerald-700 dark:text-emerald-300"
            : "text-muted-foreground";

  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", textClass)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", dotClass)} aria-hidden />
      <span>{children}</span>
    </span>
  );
}

function describeReason(
  reason: OrgMonitoringAttentionReason,
  learner: OrgMonitoringLearnerAttention,
): { label: string; tone: "primary" | "danger" | "warning" | "muted" } {
  switch (reason) {
    case "pending_review":
      return {
        label:
          learner.pendingReviews > 1
            ? `${learner.pendingReviews} pending reviews`
            : "Pending review",
        tone: "primary",
      };
    case "open_help":
      return {
        label:
          learner.openHelpThreads > 1
            ? `${learner.openHelpThreads} open help threads`
            : "Open help thread",
        tone: "primary",
      };
    case "overdue":
      return {
        label: learner.overdueCount > 1 ? `${learner.overdueCount} overdue` : "Overdue",
        tone: "danger",
      };
    case "inactive_7d":
      return {
        label:
          learner.inactiveDays !== null ? `Quiet ${learner.inactiveDays}d` : "Quiet 7d+",
        tone: "warning",
      };
    case "never_started":
      return {
        label: "Not started",
        tone: "muted",
      };
  }
}

function matchesAttentionFilter(
  learner: OrgMonitoringLearnerAttention,
  filter: AttentionFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "waiting") {
    return learner.pendingReviews > 0 || learner.openHelpThreads > 0;
  }
  if (filter === "overdue") {
    return learner.overdueCount > 0;
  }
  return (
    learner.reasons.includes("inactive_7d") || learner.reasons.includes("never_started")
  );
}

function ClassHealthCard({
  item,
  company,
  showTeacher,
  selected,
  onSelectClass,
}: {
  item: OrgMonitoringClassSummary;
  company: boolean;
  showTeacher: boolean;
  selected: boolean;
  onSelectClass: (classId: string) => void;
}) {
  const groupOne = company ? "team" : "class";
  const personOne = company ? "employee" : "student";
  const personMany = company ? "employees" : "students";
  const trainingLabel = company ? "training" : "courses";

  const hasSignals =
    item.overdueCount > 0 ||
    item.inactive7dCount > 0 ||
    item.pendingReviews > 0 ||
    item.openHelpThreads > 0;

  return (
    <li
      className={cn(
        "flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 transition-colors",
        selected ? "border-primary" : "border-border",
      )}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectClass(item.classId)}
                className="truncate text-left text-base font-semibold tracking-tight text-foreground hover:text-primary focus-visible:outline-none focus-visible:underline"
              >
                {item.className}
              </button>
              {item.archived ? (
                <span className="text-xs font-medium text-muted-foreground">Archived</span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {showTeacher ? `${item.teacherName} · ` : ""}
              {item.courses.length > 0
                ? item.courses.map((course) => course.title).join(", ")
                : `No ${trainingLabel} assigned`}
            </p>
          </div>
          <Link href={item.classHref} className={cn(ACTION_LINK_CLASS, "shrink-0")}>
            Open {groupOne}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              {countLabel(item.learnerCount, personOne, personMany)}
            </span>
            <span className="font-semibold tabular-nums text-foreground">
              {clampPercent(item.avgProgress)}% avg progress
            </span>
          </div>
          <ProgressBar percent={item.avgProgress} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-3">
        {item.overdueCount > 0 ? (
          <StatusDot tone="danger">{item.overdueCount} overdue</StatusDot>
        ) : null}
        {item.inactive7dCount > 0 ? (
          <StatusDot tone="warning">{item.inactive7dCount} quiet 7d+</StatusDot>
        ) : null}
        {item.pendingReviews > 0 ? (
          <StatusDot tone="primary">
            {countLabel(item.pendingReviews, "pending review", "pending reviews")}
          </StatusDot>
        ) : null}
        {item.openHelpThreads > 0 ? (
          <StatusDot tone="primary">
            {countLabel(item.openHelpThreads, "open help", "open help")}
          </StatusDot>
        ) : null}
        {!hasSignals ? (
          <StatusDot tone={item.learnerCount > 0 ? "success" : "muted"}>
            {item.learnerCount > 0 ? "On track" : `No ${personMany} enrolled yet`}
          </StatusDot>
        ) : null}
      </div>
    </li>
  );
}

export function OrganizationMonitoring({ detail }: { detail: OrganizationDetail }) {
  const [data, setData] = useState<OrgMentorMonitoringView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [classFilter, setClassFilter] = useState<string>("all");
  const [attentionFilter, setAttentionFilter] = useState<AttentionFilter>("all");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    apiFetch<OrgMentorMonitoringView>(
      `/api/v1/organizations/${encodeURIComponent(detail.id)}/monitoring`,
      { signal: controller.signal },
    )
      .then((result) => {
        if (!active) return;
        setData(result);
        setError(null);
      })
      .catch((reason) => {
        if (!active || (reason instanceof Error && reason.name === "AbortError")) return;
        setError(organizationErrorText(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [detail.id, reloadTick]);

  function handleRefresh() {
    setLoading(true);
    setError(null);
    setReloadTick((tick) => tick + 1);
  }

  const company = (data?.organizationType ?? detail.type) === "COMPANY";
  const groupOne = company ? "team" : "class";
  const groupMany = company ? "teams" : "classes";
  const GroupOne = company ? "Team" : "Class";
  const GroupMany = company ? "Teams" : "Classes";
  const personOne = company ? "employee" : "student";
  const personMany = company ? "employees" : "students";
  const PersonOne = company ? "Employee" : "Student";
  const PersonMany = company ? "Employees" : "Students";
  const trainingLabel = company ? "training" : "courses";

  const activeClasses = useMemo(
    () => (data?.classes ?? []).filter((item) => !item.archived),
    [data],
  );
  const archivedClasses = useMemo(
    () => (data?.classes ?? []).filter((item) => item.archived),
    [data],
  );

  const filteredLearners = useMemo(() => {
    if (!data) return [];
    return data.learners.filter((learner) => {
      if (
        classFilter !== "all" &&
        !learner.classes.some((cls) => cls.id === classFilter)
      ) {
        return false;
      }
      return matchesAttentionFilter(learner, attentionFilter);
    });
  }, [data, classFilter, attentionFilter]);

  const viewerRole = data?.viewerRole ?? (detail.viewerRole === "ADMIN" ? "ADMIN" : "MENTOR");
  const summary = data?.summary;
  const waitingTotal = (summary?.pendingReviews ?? 0) + (summary?.openHelpThreads ?? 0);

  function toggleClassFilter(classId: string) {
    setClassFilter((current) => (current === classId ? "all" : classId));
  }

  return (
    <section aria-label="Monitoring" className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {company ? "Team monitoring" : "Class monitoring"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {viewerRole === "ADMIN"
              ? `Track progress, overdue ${trainingLabel}, and waiting reviews across every ${groupOne} in your organization.`
              : `Track progress, overdue ${trainingLabel}, and waiting reviews across the ${groupMany} you lead.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/review" className={HEADER_LINK_CLASS}>
            <ClipboardCheck className="size-4 text-primary" aria-hidden />
            <span>Review queue</span>
            {summary && summary.pendingReviews > 0 ? (
              <span className="ml-0.5 font-semibold tabular-nums text-primary">
                ({summary.pendingReviews})
              </span>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className={cn(HEADER_LINK_CLASS, "disabled:opacity-50")}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <span>{error}</span>
          <button type="button" onClick={handleRefresh} className={ACTION_LINK_CLASS}>
            Try again
          </button>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-28 rounded-xl border border-border bg-card p-4">
                <div className="h-3 w-24 rounded bg-muted" />
                <div className="mt-4 h-7 w-16 rounded bg-muted" />
                <div className="mt-3 h-2 w-full rounded bg-muted" />
              </div>
            ))}
          </div>
          <div className="h-56 rounded-xl border border-border bg-card p-5" />
        </div>
      ) : null}

      {data && summary ? (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Average progress
              </dt>
              <dd className="mt-2 space-y-2">
                <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {clampPercent(summary.avgProgress)}%
                </div>
                <ProgressBar percent={summary.avgProgress} size="sm" />
                <p className="text-xs text-muted-foreground">
                  {countLabel(summary.learnerCount, personOne, personMany)} across{" "}
                  {countLabel(summary.classCount, groupOne, groupMany)}
                </p>
              </dd>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Waiting on mentor
              </dt>
              <dd className="mt-2 space-y-2">
                <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {waitingTotal}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {waitingTotal > 0 ? (
                    <>
                      {summary.pendingReviews > 0 ? (
                        <StatusDot tone="primary">
                          {countLabel(summary.pendingReviews, "review", "reviews")}
                        </StatusDot>
                      ) : null}
                      {summary.openHelpThreads > 0 ? (
                        <StatusDot tone="primary">
                          {countLabel(summary.openHelpThreads, "help thread", "help threads")}
                        </StatusDot>
                      ) : null}
                    </>
                  ) : (
                    <StatusDot tone="success">All caught up</StatusDot>
                  )}
                </div>
              </dd>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Overdue {trainingLabel}
              </dt>
              <dd className="mt-2 space-y-2">
                <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {summary.overdueCount}
                </div>
                <div>
                  {summary.overdueCount > 0 ? (
                    <StatusDot tone="danger">
                      {countLabel(summary.overdueCount, personOne, personMany)} overdue
                    </StatusDot>
                  ) : (
                    <StatusDot tone="success">No overdue deadlines</StatusDot>
                  )}
                </div>
              </dd>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Quiet 7d+
              </dt>
              <dd className="mt-2 space-y-2">
                <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {summary.inactive7dCount}
                </div>
                <div>
                  {summary.inactive7dCount > 0 ? (
                    <StatusDot tone="warning">
                      {countLabel(summary.inactive7dCount, personOne, personMany)} inactive
                    </StatusDot>
                  ) : (
                    <StatusDot tone="success">Active recently</StatusDot>
                  )}
                </div>
              </dd>
            </div>
          </dl>

          {data.classes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center">
              <GraduationCap className="mx-auto size-8 text-muted-foreground" aria-hidden />
              <h3 className="mt-3 text-base font-semibold text-foreground">
                No {groupMany} to monitor yet
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {viewerRole === "ADMIN"
                  ? `Create a ${groupOne} and enroll ${personMany} to see health metrics and alerts here.`
                  : `You are not leading any ${groupMany} in this organization yet.`}
              </p>
              <div className="mt-4">
                <Link
                  href={`/organizations/${encodeURIComponent(detail.id)}?tab=classes`}
                  className={HEADER_LINK_CLASS}
                >
                  Open {GroupMany}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <section aria-labelledby="monitoring-classes-heading" className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3
                      id="monitoring-classes-heading"
                      className="text-base font-semibold tracking-tight text-foreground"
                    >
                      {company ? "Team health" : "Class health"}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Select a {groupOne} card to filter the {personOne} list below.
                    </p>
                  </div>
                  {classFilter !== "all" ? (
                    <button
                      type="button"
                      onClick={() => setClassFilter("all")}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Show all {groupMany}
                    </button>
                  ) : null}
                </div>

                {activeClasses.length > 0 ? (
                  <ul className="grid gap-3 md:grid-cols-2">
                    {activeClasses.map((item) => (
                      <ClassHealthCard
                        key={item.classId}
                        item={item}
                        company={company}
                        showTeacher={viewerRole === "ADMIN"}
                        selected={classFilter === item.classId}
                        onSelectClass={toggleClassFilter}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed border-border bg-card p-5 text-sm text-muted-foreground">
                    No active {groupMany}. Archived {groupMany} are listed below.
                  </p>
                )}

                {archivedClasses.length > 0 ? (
                  <details className="rounded-xl border border-border bg-card">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-foreground">
                      Archived {groupMany} ({archivedClasses.length})
                    </summary>
                    <ul className="grid gap-3 border-t border-border p-4 md:grid-cols-2">
                      {archivedClasses.map((item) => (
                        <ClassHealthCard
                          key={item.classId}
                          item={item}
                          company={company}
                          showTeacher={viewerRole === "ADMIN"}
                          selected={classFilter === item.classId}
                          onSelectClass={toggleClassFilter}
                        />
                      ))}
                    </ul>
                  </details>
                ) : null}
              </section>

              <section aria-labelledby="monitoring-attention-heading" className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3
                      id="monitoring-attention-heading"
                      className="text-base font-semibold tracking-tight text-foreground"
                    >
                      {PersonMany} needing attention
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Ordered by waiting work first, then overdue deadlines and inactivity.
                    </p>
                  </div>

                  {data.learners.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {data.classes.length > 1 ? (
                        <select
                          aria-label={`Filter by ${groupOne}`}
                          value={classFilter}
                          onChange={(event) => setClassFilter(event.target.value)}
                          className="h-8 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <option value="all">All {groupMany}</option>
                          {data.classes.map((cls) => (
                            <option key={cls.classId} value={cls.classId}>
                              {cls.className}
                            </option>
                          ))}
                        </select>
                      ) : null}

                      <div
                        role="group"
                        aria-label="Filter attention reasons"
                        className="inline-flex overflow-hidden rounded-md border border-border bg-card"
                      >
                        {(
                          [
                            { value: "all", label: "All" },
                            { value: "waiting", label: "Waiting" },
                            { value: "overdue", label: "Overdue" },
                            { value: "quiet", label: "Quiet 7d+" },
                          ] as const
                        ).map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => setAttentionFilter(option.value)}
                            aria-pressed={attentionFilter === option.value}
                            className={cn(
                              "h-8 px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              attentionFilter === option.value
                                ? "bg-primary text-primary-foreground"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                {data.learners.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-5 py-6">
                    <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-hidden />
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        All {personMany} are on track
                      </p>
                      <p className="text-xs text-muted-foreground">
                        No overdue {trainingLabel}, waiting reviews, open help threads, or
                        extended inactivity right now.
                      </p>
                    </div>
                  </div>
                ) : filteredLearners.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-card px-5 py-6 text-sm text-muted-foreground">
                    <span>No {personMany} match the current filter.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setClassFilter("all");
                        setAttentionFilter("all");
                      }}
                      className={ACTION_LINK_CLASS}
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-border bg-card">
                    <table className="w-full min-w-[720px] border-collapse text-sm">
                      <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                        <tr>
                          <th scope="col" className="px-4 py-3 text-left font-semibold">
                            {PersonOne}
                          </th>
                          <th scope="col" className="px-4 py-3 text-left font-semibold">
                            {GroupOne}
                          </th>
                          <th scope="col" className="w-40 px-4 py-3 text-left font-semibold">
                            Progress
                          </th>
                          <th scope="col" className="px-4 py-3 text-left font-semibold">
                            Needs attention
                          </th>
                          <th scope="col" className="px-4 py-3 text-right font-semibold">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filteredLearners.map((learner) => {
                          const extraClasses = Math.max(0, learner.classes.length - 1);
                          return (
                            <tr
                              key={learner.userId}
                              className="transition-colors hover:bg-primary/[0.02]"
                            >
                              <td className="px-4 py-3 text-left align-middle">
                                <Link
                                  href={learner.links.learnerHref}
                                  className="font-medium text-foreground hover:text-primary hover:underline"
                                >
                                  {learner.name}
                                </Link>
                                {learner.email ? (
                                  <p className="mt-0.5 text-xs text-muted-foreground">
                                    {learner.email}
                                  </p>
                                ) : null}
                              </td>

                              <td className="px-4 py-3 text-left align-middle">
                                <Link
                                  href={learner.links.classHref}
                                  className="text-sm font-medium text-foreground hover:text-primary hover:underline"
                                >
                                  {learner.className}
                                </Link>
                                {extraClasses > 0 ? (
                                  <p className="mt-0.5 text-xs text-muted-foreground">
                                    +{extraClasses} more
                                  </p>
                                ) : null}
                              </td>

                              <td className="px-4 py-3 text-left align-middle">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-20 shrink-0">
                                    <ProgressBar percent={learner.avgProgress} size="sm" />
                                  </div>
                                  <span className="w-9 shrink-0 text-right text-xs font-semibold tabular-nums text-foreground">
                                    {clampPercent(learner.avgProgress)}%
                                  </span>
                                </div>
                              </td>

                              <td className="px-4 py-3 text-left align-middle">
                                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                                  {learner.reasons.map((reason) => {
                                    const info = describeReason(reason, learner);
                                    return (
                                      <StatusDot key={reason} tone={info.tone}>
                                        {info.label}
                                      </StatusDot>
                                    );
                                  })}
                                </div>
                              </td>

                              <td className="px-4 py-3 text-right align-middle">
                                <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                                  <Link
                                    href={learner.links.learnerHref}
                                    className={ACTION_LINK_CLASS}
                                  >
                                    {PersonOne}
                                  </Link>
                                  <Link
                                    href={learner.links.classHref}
                                    className={ACTION_LINK_CLASS}
                                  >
                                    {GroupOne}
                                  </Link>
                                  <Link
                                    href={learner.links.reviewHref}
                                    className={
                                      learner.pendingReviews > 0
                                        ? PRIMARY_ACTION_LINK_CLASS
                                        : ACTION_LINK_CLASS
                                    }
                                  >
                                    Review
                                  </Link>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      ) : null}
    </section>
  );
}
