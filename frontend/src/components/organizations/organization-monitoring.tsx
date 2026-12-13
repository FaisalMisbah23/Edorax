"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, ClipboardCheck, RefreshCw } from "lucide-react";
import { Dot } from "@/components/brand/dot";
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

type MonitoringView = "attention" | "classes";
type AttentionFilter = "all" | "waiting" | "overdue" | "quiet";
type SignalTone = "primary" | "overdue" | "muted";

const BTN_SECONDARY =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const BTN_PRIMARY =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-primary bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const HEADER_BTN =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const ATTENTION_FILTERS: ReadonlyArray<{ value: AttentionFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "waiting", label: "Waiting" },
  { value: "overdue", label: "Overdue" },
  { value: "quiet", label: "Quiet 7d+" },
];

type OrgCopy = ReturnType<typeof getOrgCopy>;

function getOrgCopy(company: boolean) {
  return {
    title: company ? "Team monitoring" : "Class monitoring",
    groupOne: company ? "team" : "class",
    groupMany: company ? "teams" : "classes",
    GroupOne: company ? "Team" : "Class",
    GroupMany: company ? "Teams" : "Classes",
    personOne: company ? "employee" : "student",
    personMany: company ? "employees" : "students",
    PersonOne: company ? "Employee" : "Student",
    trainingLabel: company ? "training" : "courses",
  };
}

function clampPercent(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0;
}

function ProgressBar({ percent }: { percent: number }) {
  const safe = clampPercent(percent);
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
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

function SignalText({ tone, children }: { tone: SignalTone; children: ReactNode }) {
  if (tone === "primary") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
        <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
        <span>{children}</span>
      </span>
    );
  }
  return (
    <span className={cn("text-xs font-medium", tone === "overdue" ? "text-destructive" : "text-muted-foreground")}>
      {children}
    </span>
  );
}

function EmptyPanel({
  mood,
  title,
  description,
  action,
}: {
  mood: "cheer" | "sleep";
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-border bg-card px-6 py-10 text-center">
      <Dot mood={mood} size={64} />
      <h3 className="mt-4 text-base font-semibold text-foreground">{title}</h3>
      {description ? <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

function SummaryCell({ label, value, children }: { label: string; value: string | number; children: ReactNode }) {
  return (
    <div className="flex flex-col justify-between gap-2 bg-card p-4">
      <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</dt>
      <dd className="space-y-1.5">
        <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">{value}</div>
        {children}
      </dd>
    </div>
  );
}

function describeReason(
  reason: OrgMonitoringAttentionReason,
  learner: OrgMonitoringLearnerAttention,
): { label: string; tone: SignalTone } {
  switch (reason) {
    case "pending_review":
      return {
        label: learner.pendingReviews > 1 ? `${learner.pendingReviews} pending reviews` : "Pending review",
        tone: "primary",
      };
    case "open_help":
      return {
        label: learner.openHelpThreads > 1 ? `${learner.openHelpThreads} open help threads` : "Open help thread",
        tone: "primary",
      };
    case "overdue":
      return { label: learner.overdueCount > 1 ? `${learner.overdueCount} overdue` : "Overdue", tone: "overdue" };
    case "inactive_7d":
      return { label: learner.inactiveDays !== null ? `Quiet ${learner.inactiveDays}d` : "Quiet 7d+", tone: "muted" };
    case "never_started":
      return { label: "Not started", tone: "muted" };
  }
}

function matchesAttentionFilter(learner: OrgMonitoringLearnerAttention, filter: AttentionFilter): boolean {
  if (filter === "all") return true;
  if (filter === "waiting") return learner.pendingReviews > 0 || learner.openHelpThreads > 0;
  if (filter === "overdue") return learner.overdueCount > 0;
  return learner.reasons.includes("inactive_7d") || learner.reasons.includes("never_started");
}

function ClassHealthCard({
  item,
  copy,
  showTeacher,
  selected,
  onSelectClass,
}: {
  item: OrgMonitoringClassSummary;
  copy: OrgCopy;
  showTeacher: boolean;
  selected: boolean;
  onSelectClass: (classId: string) => void;
}) {
  const hasSignals =
    item.overdueCount > 0 || item.inactive7dCount > 0 || item.pendingReviews > 0 || item.openHelpThreads > 0;

  return (
    <li
      className={cn(
        "flex flex-col justify-between gap-4 rounded-lg border bg-card p-4 transition-colors",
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
                className="truncate text-left text-sm font-semibold tracking-tight text-foreground hover:text-primary focus-visible:outline-none focus-visible:underline"
              >
                {item.className}
              </button>
              {item.archived ? <span className="text-xs text-muted-foreground">Archived</span> : null}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {showTeacher ? `${item.teacherName} · ` : ""}
              {item.courses.length > 0
                ? item.courses.map((course) => course.title).join(", ")
                : `No ${copy.trainingLabel} assigned`}
            </p>
          </div>
          <Link href={item.classHref} className={cn(BTN_SECONDARY, "shrink-0")}>
            Open {copy.groupOne}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              {countLabel(item.learnerCount, copy.personOne, copy.personMany)}
            </span>
            <span className="font-semibold tabular-nums text-foreground">
              {clampPercent(item.avgProgress)}% avg progress
            </span>
          </div>
          <ProgressBar percent={item.avgProgress} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-3">
        {item.pendingReviews > 0 ? (
          <SignalText tone="primary">{countLabel(item.pendingReviews, "pending review", "pending reviews")}</SignalText>
        ) : null}
        {item.openHelpThreads > 0 ? (
          <SignalText tone="primary">{countLabel(item.openHelpThreads, "open help", "open help")}</SignalText>
        ) : null}
        {item.overdueCount > 0 ? <SignalText tone="overdue">{item.overdueCount} overdue</SignalText> : null}
        {item.inactive7dCount > 0 ? <SignalText tone="muted">{item.inactive7dCount} quiet 7d+</SignalText> : null}
        {!hasSignals ? (
          <SignalText tone="muted">
            {item.learnerCount > 0 ? "On track" : `No ${copy.personMany} enrolled yet`}
          </SignalText>
        ) : null}
      </div>
    </li>
  );
}

function AttentionTable({ learners, copy }: { learners: OrgMonitoringLearnerAttention[]; copy: OrgCopy }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-[700px] border-collapse text-sm">
        <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          <tr>
            <th scope="col" className="px-4 py-3 text-left font-semibold">{copy.PersonOne}</th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">{copy.GroupOne}</th>
            <th scope="col" className="w-36 px-4 py-3 text-left font-semibold">Progress</th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">Needs attention</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {learners.map((learner) => {
            const extraClasses = Math.max(0, learner.classes.length - 1);
            return (
              <tr key={learner.userId} className="transition-colors hover:bg-muted/30">
                <td className="px-4 py-3 align-middle">
                  <Link href={learner.links.learnerHref} className="font-medium text-foreground hover:text-primary hover:underline">
                    {learner.name}
                  </Link>
                  {learner.email ? <p className="mt-0.5 text-xs text-muted-foreground">{learner.email}</p> : null}
                </td>
                <td className="px-4 py-3 align-middle">
                  <Link href={learner.links.classHref} className="font-medium text-foreground hover:text-primary hover:underline">
                    {learner.className}
                  </Link>
                  {extraClasses > 0 ? <p className="mt-0.5 text-xs text-muted-foreground">+{extraClasses} more</p> : null}
                </td>
                <td className="px-4 py-3 align-middle">
                  <div className="flex items-center gap-2.5">
                    <div className="w-16 shrink-0"><ProgressBar percent={learner.avgProgress} /></div>
                    <span className="w-9 shrink-0 text-right text-xs font-semibold tabular-nums text-foreground">
                      {clampPercent(learner.avgProgress)}%
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 align-middle">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                    {learner.reasons.map((reason) => {
                      const info = describeReason(reason, learner);
                      return <SignalText key={reason} tone={info.tone}>{info.label}</SignalText>;
                    })}
                  </div>
                </td>
                <td className="px-4 py-3 text-right align-middle">
                  <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                    <Link href={learner.links.learnerHref} className={BTN_SECONDARY}>{copy.PersonOne}</Link>
                    <Link href={learner.links.classHref} className={BTN_SECONDARY}>{copy.GroupOne}</Link>
                    <Link
                      href={learner.links.reviewHref}
                      className={learner.pendingReviews > 0 ? BTN_PRIMARY : BTN_SECONDARY}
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
  );
}

export function OrganizationMonitoring({ detail }: { detail: OrganizationDetail }) {
  const [data, setData] = useState<OrgMentorMonitoringView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [activeView, setActiveView] = useState<MonitoringView>("attention");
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

  function handleSelectClass(classId: string) {
    setClassFilter(classId);
    setActiveView("attention");
  }

  const copy = getOrgCopy((data?.organizationType ?? detail.type) === "COMPANY");
  const activeClasses = useMemo(() => (data?.classes ?? []).filter((item) => !item.archived), [data]);
  const archivedClasses = useMemo(() => (data?.classes ?? []).filter((item) => item.archived), [data]);
  const filteredLearners = useMemo(() => {
    if (!data) return [];
    return data.learners.filter((learner) => {
      if (classFilter !== "all" && !learner.classes.some((cls) => cls.id === classFilter)) return false;
      return matchesAttentionFilter(learner, attentionFilter);
    });
  }, [data, classFilter, attentionFilter]);

  const viewerRole = data?.viewerRole ?? (detail.viewerRole === "ADMIN" ? "ADMIN" : "MENTOR");
  const summary = data?.summary;
  const waitingTotal = (summary?.pendingReviews ?? 0) + (summary?.openHelpThreads ?? 0);
  const classesTabHref = `/organizations/${encodeURIComponent(detail.id)}?tab=classes`;

  return (
    <section aria-label="Monitoring" className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">{copy.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {viewerRole === "ADMIN"
              ? `Track progress, overdue ${copy.trainingLabel}, and waiting reviews across every ${copy.groupOne} in your organization.`
              : `Track progress, overdue ${copy.trainingLabel}, and waiting reviews across the ${copy.groupMany} you lead.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/review" className={HEADER_BTN}>
            <ClipboardCheck className="size-4 text-primary" aria-hidden />
            <span>Review queue</span>
            {summary && summary.pendingReviews > 0 ? (
              <span className="font-semibold tabular-nums text-primary">({summary.pendingReviews})</span>
            ) : null}
          </Link>
          <button type="button" onClick={handleRefresh} disabled={loading} className={cn(HEADER_BTN, "disabled:opacity-50")}>
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card px-4 py-3 text-sm text-destructive">
          <span>{error}</span>
          <button type="button" onClick={handleRefresh} className={BTN_SECONDARY}>Try again</button>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-24 bg-card p-4">
                <div className="h-3 w-20 rounded bg-muted" />
                <div className="mt-3 h-6 w-14 rounded bg-muted" />
              </div>
            ))}
          </div>
          <div className="h-56 rounded-lg border border-border bg-card p-5" />
        </div>
      ) : null}

      {data && summary ? (
        <>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
            <SummaryCell label="Average progress" value={`${clampPercent(summary.avgProgress)}%`}>
              <ProgressBar percent={summary.avgProgress} />
              <p className="text-xs text-muted-foreground">
                {countLabel(summary.learnerCount, copy.personOne, copy.personMany)} across{" "}
                {countLabel(summary.classCount, copy.groupOne, copy.groupMany)}
              </p>
            </SummaryCell>

            <SummaryCell label="Waiting on mentor" value={waitingTotal}>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {waitingTotal > 0 ? (
                  <>
                    {summary.pendingReviews > 0 ? (
                      <SignalText tone="primary">{countLabel(summary.pendingReviews, "review", "reviews")}</SignalText>
                    ) : null}
                    {summary.openHelpThreads > 0 ? (
                      <SignalText tone="primary">{countLabel(summary.openHelpThreads, "help thread", "help threads")}</SignalText>
                    ) : null}
                  </>
                ) : (
                  <SignalText tone="muted">All caught up</SignalText>
                )}
              </div>
            </SummaryCell>

            <SummaryCell label={`Overdue ${copy.trainingLabel}`} value={summary.overdueCount}>
              {summary.overdueCount > 0 ? (
                <SignalText tone="overdue">{countLabel(summary.overdueCount, copy.personOne, copy.personMany)} overdue</SignalText>
              ) : (
                <SignalText tone="muted">No overdue deadlines</SignalText>
              )}
            </SummaryCell>

            <SummaryCell label="Quiet 7d+" value={summary.inactive7dCount}>
              <SignalText tone="muted">
                {summary.inactive7dCount > 0
                  ? `${countLabel(summary.inactive7dCount, copy.personOne, copy.personMany)} inactive`
                  : "Active recently"}
              </SignalText>
            </SummaryCell>
          </dl>

          {data.classes.length === 0 ? (
            <EmptyPanel
              mood="sleep"
              title={`No ${copy.groupMany} to monitor yet`}
              description={
                viewerRole === "ADMIN"
                  ? `Create a ${copy.groupOne} and enroll ${copy.personMany} to see health metrics and alerts here.`
                  : `You are not leading any ${copy.groupMany} in this organization yet.`
              }
              action={
                <Link href={classesTabHref} className={cn(BTN_PRIMARY, "h-9 px-4 text-sm")}>
                  Open {copy.GroupMany}
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div role="tablist" aria-label="Monitoring view" className="inline-flex overflow-hidden rounded-md border border-border bg-card">
                  {(
                    [
                      { id: "attention", label: "Needs attention", count: data.learners.length },
                      { id: "classes", label: copy.GroupMany, count: data.classes.length },
                    ] as const
                  ).map((tab, idx) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activeView === tab.id}
                      onClick={() => setActiveView(tab.id)}
                      className={cn(
                        "inline-flex h-9 items-center gap-1.5 px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        idx > 0 && "border-l border-border",
                        activeView === tab.id
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      <span>{tab.label}</span>
                      <span className="tabular-nums opacity-80">({tab.count})</span>
                    </button>
                  ))}
                </div>

                {activeView === "attention" && data.learners.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {data.classes.length > 1 ? (
                      <select
                        aria-label={`Filter by ${copy.groupOne}`}
                        value={classFilter}
                        onChange={(event) => setClassFilter(event.target.value)}
                        className="h-8 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="all">All {copy.groupMany}</option>
                        {data.classes.map((cls) => (
                          <option key={cls.classId} value={cls.classId}>{cls.className}</option>
                        ))}
                      </select>
                    ) : null}

                    <div role="group" aria-label="Filter attention reasons" className="inline-flex overflow-hidden rounded-md border border-border bg-card">
                      {ATTENTION_FILTERS.map((option, idx) => (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setAttentionFilter(option.value)}
                          aria-pressed={attentionFilter === option.value}
                          className={cn(
                            "h-8 px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            idx > 0 && "border-l border-border",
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
                ) : activeView === "classes" && classFilter !== "all" ? (
                  <button type="button" onClick={() => setClassFilter("all")} className="text-xs font-medium text-primary hover:underline">
                    Clear {copy.groupOne} filter
                  </button>
                ) : null}
              </div>

              {activeView === "attention" ? (
                data.learners.length === 0 ? (
                  <EmptyPanel
                    mood="cheer"
                    title={`All ${copy.personMany} are on track`}
                    description={`No overdue ${copy.trainingLabel}, waiting reviews, open help threads, or extended inactivity right now.`}
                    action={
                      <button type="button" onClick={() => setActiveView("classes")} className={cn(BTN_SECONDARY, "h-9 px-4 text-sm")}>
                        View {copy.groupMany}
                      </button>
                    }
                  />
                ) : filteredLearners.length === 0 ? (
                  <EmptyPanel
                    mood="sleep"
                    title={`No ${copy.personMany} match this filter`}
                    description={`Try showing all ${copy.groupMany} or clearing the attention filter.`}
                    action={
                      <button
                        type="button"
                        onClick={() => {
                          setClassFilter("all");
                          setAttentionFilter("all");
                        }}
                        className={cn(BTN_SECONDARY, "h-9 px-4 text-sm")}
                      >
                        Clear filters
                      </button>
                    }
                  />
                ) : (
                  <AttentionTable learners={filteredLearners} copy={copy} />
                )
              ) : (
                <div className="space-y-4">
                  {activeClasses.length > 0 ? (
                    <ul className="grid gap-3 md:grid-cols-2">
                      {activeClasses.map((item) => (
                        <ClassHealthCard
                          key={item.classId}
                          item={item}
                          copy={copy}
                          showTeacher={viewerRole === "ADMIN"}
                          selected={classFilter === item.classId}
                          onSelectClass={handleSelectClass}
                        />
                      ))}
                    </ul>
                  ) : (
                    <EmptyPanel
                      mood="sleep"
                      title={`No active ${copy.groupMany}`}
                      description={`Archived ${copy.groupMany} are listed below.`}
                      action={
                        <Link href={classesTabHref} className={cn(BTN_SECONDARY, "h-9 px-4 text-sm")}>
                          Open {copy.GroupMany}
                        </Link>
                      }
                    />
                  )}

                  {archivedClasses.length > 0 ? (
                    <details open={activeClasses.length === 0} className="rounded-lg border border-border bg-card">
                      <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-foreground">
                        Archived {copy.groupMany} ({archivedClasses.length})
                      </summary>
                      <ul className="grid gap-3 border-t border-border p-4 md:grid-cols-2">
                        {archivedClasses.map((item) => (
                          <ClassHealthCard
                            key={item.classId}
                            item={item}
                            copy={copy}
                            showTeacher={viewerRole === "ADMIN"}
                            selected={classFilter === item.classId}
                            onSelectClass={handleSelectClass}
                          />
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </div>
              )}
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
