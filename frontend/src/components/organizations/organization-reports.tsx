"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Download, Search } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import type {
  OrganizationDetail,
  OrganizationReportRow,
  OrganizationReportStatus,
} from "@/shared/api/organizations";

const STATUS_OPTIONS: Array<{ value: "" | OrganizationReportStatus; label: string }> = [
  { value: "", label: "All statuses" },
  { value: "overdue", label: "Overdue" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "not_started", label: "Not started" },
];

const FALLBACK_ENROLLMENT_LABELS: Record<string, string> = {
  ACTIVE: "In progress",
  COMPLETED: "Completed",
  NOT_ENROLLED: "Not started",
  PAYMENT_REQUIRED: "Awaiting payment",
  PENDING_ACCOUNT: "Pending account",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

type RowVisualState = {
  bucket: "completed" | "overdue" | "in_progress" | "not_started";
  label: string;
  dotClass: string;
  textClass: string;
};

function classifyRow(row: OrganizationReportRow): RowVisualState {
  if (row.completedAt !== null || row.enrollment === "COMPLETED") {
    return {
      bucket: "completed",
      label: "Completed",
      dotClass: "bg-emerald-600",
      textClass: "text-foreground",
    };
  }
  if (row.overdueModules > 0) {
    return {
      bucket: "overdue",
      label: "Overdue",
      dotClass: "bg-destructive",
      textClass: "text-destructive",
    };
  }
  if (
    row.enrollment === "NOT_ENROLLED" ||
    (row.progressPercent === 0 && !row.lastActiveAt && row.enrollment === "ACTIVE")
  ) {
    return {
      bucket: "not_started",
      label: "Not started",
      dotClass: "bg-muted-foreground/50",
      textClass: "text-muted-foreground",
    };
  }
  if (row.enrollment === "ACTIVE") {
    return {
      bucket: "in_progress",
      label: "In progress",
      dotClass: "bg-[#2434E0]",
      textClass: "text-foreground",
    };
  }
  return {
    bucket: "not_started",
    label: FALLBACK_ENROLLMENT_LABELS[row.enrollment] ?? "Not started",
    dotClass: "bg-muted-foreground/50",
    textClass: "text-muted-foreground",
  };
}

function buildReportQueryString(filters: {
  teamId: string;
  courseId: string;
  status: "" | OrganizationReportStatus;
  search: string;
}): string {
  const params = new URLSearchParams();
  if (filters.teamId) params.set("teamId", filters.teamId);
  if (filters.courseId) params.set("courseId", filters.courseId);
  if (filters.status) params.set("status", filters.status);
  if (filters.search.trim()) params.set("search", filters.search.trim());
  const query = params.toString();
  return query ? `?${query}` : "";
}

function formatDate(iso: string | null): string {
  return iso ? DATE_FORMATTER.format(new Date(iso)) : "-";
}

function formatStudyTime(seconds: number): string {
  if (seconds <= 0) return "0m";
  if (seconds < 60) return "<1m";
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${totalMinutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

const CONTROL_CLASS =
  "block h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground outline-none transition-colors focus-visible:border-[#2434E0]";

export function OrganizationReports({ detail }: { detail: OrganizationDetail }) {
  const [rows, setRows] = useState<OrganizationReportRow[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<{ key: string; message: string } | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const [teamId, setTeamId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [status, setStatus] = useState<"" | OrganizationReportStatus>("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [email, setEmail] = useState(detail.billingEmail ?? "");
  const [dayOfWeek, setDayOfWeek] = useState("1");
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const queryString = useMemo(
    () => buildReportQueryString({ teamId, courseId, status, search: debouncedSearch }),
    [teamId, courseId, status, debouncedSearch],
  );

  const csvQueryString = useMemo(
    () => buildReportQueryString({ teamId, courseId, status, search }),
    [teamId, courseId, status, search],
  );

  const requestKey = `${detail.id}|${queryString}`;
  const loading = loadedKey !== requestKey;
  const error = (fetchError?.key === requestKey ? fetchError.message : null) ?? scheduleError;

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<OrganizationReportRow[]>(
      `/api/v1/organizations/${encodeURIComponent(detail.id)}/reports${queryString}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setRows(data);
          setFetchError(null);
          setLoadedKey(requestKey);
        }
      })
      .catch((e) => {
        if (controller.signal.aborted || (e instanceof Error && e.name === "AbortError")) return;
        setFetchError({
          key: requestKey,
          message: e instanceof Error ? e.message : "Could not load reports.",
        });
        setLoadedKey(requestKey);
      });
    return () => {
      controller.abort();
    };
  }, [detail.id, queryString, requestKey]);

  const accessibleClasses = useMemo(
    () => detail.classes.filter((c) => detail.viewerRole === "ADMIN" || c.canOpen),
    [detail.classes, detail.viewerRole],
  );

  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of accessibleClasses) {
      for (const course of c.courses) {
        map.set(course.id, course.title);
      }
    }
    return [...map.entries()]
      .map(([id, title]) => ({ id, title }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [accessibleClasses]);

  const summary = useMemo(() => {
    let completed = 0;
    let overdue = 0;
    let inProgress = 0;
    let notStarted = 0;
    let certificates = 0;
    let progressSum = 0;
    let scoreSum = 0;
    let scoredCount = 0;

    for (const row of rows) {
      const state = classifyRow(row);
      if (state.bucket === "completed") completed += 1;
      else if (state.bucket === "overdue") overdue += 1;
      else if (state.bucket === "in_progress") inProgress += 1;
      else notStarted += 1;

      if (row.certificateIssued) certificates += 1;
      progressSum += clampPercent(row.progressPercent);
      if (row.scorePercent !== null) {
        scoreSum += clampPercent(row.scorePercent);
        scoredCount += 1;
      }
    }

    const total = rows.length;
    return {
      total,
      completed,
      overdue,
      inProgress,
      notStarted,
      certificates,
      avgProgress: total ? Math.round(progressSum / total) : 0,
      avgScore: scoredCount ? Math.round(scoreSum / scoredCount) : null,
    };
  }, [rows]);

  const csvHref = `/api/v1/organizations/${encodeURIComponent(detail.id)}/reports.csv${csvQueryString}`;
  const hasFilters = Boolean(teamId || courseId || status || search.trim());
  const isCompany = detail.type === "COMPANY";
  const groupLabel = isCompany ? "Team" : "Class";
  const groupLabelPlural = isCompany ? "teams" : "classes";

  function clearFilters() {
    setTeamId("");
    setCourseId("");
    setStatus("");
    setSearch("");
    setDebouncedSearch("");
  }

  async function schedule() {
    setScheduleError(null);
    setSaved(false);
    setSavingSchedule(true);
    try {
      await apiFetch(`/api/v1/organizations/${encodeURIComponent(detail.id)}/reports/schedule`, {
        method: "POST",
        json: { email, dayOfWeek: Number(dayOfWeek) },
      });
      setSaved(true);
    } catch (e) {
      setScheduleError(e instanceof Error ? e.message : "Could not schedule report.");
    } finally {
      setSavingSchedule(false);
    }
  }

  const segmentWidth = (count: number) =>
    summary.total > 0 ? `${(count / summary.total) * 100}%` : "0%";

  return (
    <section aria-label="Reports" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {isCompany ? "Team training reports" : "Learner reports"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Progress, scores, overdue modules, and study time by{" "}
            {isCompany ? "employee, team, and" : "learner, class, and"} course.
            {detail.viewerRole === "MENTOR"
              ? ` Showing only ${groupLabelPlural} you ${isCompany ? "lead" : "teach"}.`
              : ""}
          </p>
        </div>
        <a
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2434E0] bg-[#2434E0] px-3 text-sm font-medium text-white transition-colors hover:bg-[#1d2bc2]"
          href={csvHref}
        >
          <Download className="size-3.5" aria-hidden />
          Download CSV
        </a>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:grid sm:grid-cols-2 lg:flex lg:flex-row lg:items-end">
        <label className="min-w-0 flex-1 space-y-1 text-xs font-medium text-muted-foreground">
          <span>Search</span>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name or email"
              className={`${CONTROL_CLASS} pl-8`}
            />
          </div>
        </label>
        <label className="min-w-0 space-y-1 text-xs font-medium text-muted-foreground lg:w-44">
          <span>{groupLabel}</span>
          <select
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className={CONTROL_CLASS}
          >
            <option value="">All {groupLabelPlural}</option>
            {accessibleClasses.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 space-y-1 text-xs font-medium text-muted-foreground lg:w-48">
          <span>Course</span>
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className={CONTROL_CLASS}
          >
            <option value="">All courses</option>
            {courseOptions.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 space-y-1 text-xs font-medium text-muted-foreground lg:w-40">
          <span>Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as "" | OrganizationReportStatus)}
            className={CONTROL_CLASS}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value || "all"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        {hasFilters ? (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            Clear
          </button>
        ) : null}
      </div>

      <div
        aria-label="Report summary"
        className="space-y-3 rounded-xl border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-semibold tabular-nums text-foreground">
              {summary.total}
            </span>
            <span className="text-sm text-muted-foreground">
              {summary.total === 1 ? "enrollment" : "enrollments"}
              {hasFilters ? " matching filters" : ""}
            </span>
            {summary.certificates > 0 ? (
              <span className="ml-2 text-xs text-muted-foreground tabular-nums">
                {summary.certificates}{" "}
                {summary.certificates === 1 ? "certificate" : "certificates"}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-muted-foreground">Avg progress</span>
              <div
                className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"
                aria-hidden
              >
                <div
                  className="h-full rounded-full bg-[#2434E0] transition-all"
                  style={{ width: `${summary.avgProgress}%` }}
                />
              </div>
              <span className="w-9 text-right text-sm font-semibold tabular-nums text-foreground">
                {summary.total > 0 ? `${summary.avgProgress}%` : "-"}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-muted-foreground">Avg score</span>
              {summary.avgScore !== null ? (
                <div
                  className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"
                  aria-hidden
                >
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all"
                    style={{ width: `${summary.avgScore}%` }}
                  />
                </div>
              ) : null}
              <span className="w-9 text-right text-sm font-semibold tabular-nums text-foreground">
                {summary.avgScore !== null ? `${summary.avgScore}%` : "-"}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={
              summary.total > 0
                ? `${summary.completed} completed, ${summary.inProgress} in progress, ${summary.overdue} overdue, ${summary.notStarted} not started`
                : "No enrollments"
            }
          >
            {summary.completed > 0 ? (
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{ width: segmentWidth(summary.completed) }}
              />
            ) : null}
            {summary.inProgress > 0 ? (
              <div
                className="h-full bg-[#2434E0] transition-all"
                style={{ width: segmentWidth(summary.inProgress) }}
              />
            ) : null}
            {summary.overdue > 0 ? (
              <div
                className="h-full bg-destructive transition-all"
                style={{ width: segmentWidth(summary.overdue) }}
              />
            ) : null}
            {summary.notStarted > 0 ? (
              <div
                className="h-full bg-muted-foreground/30 transition-all"
                style={{ width: segmentWidth(summary.notStarted) }}
              />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-emerald-600" aria-hidden />
              <span>Completed</span>
              <span className="font-medium tabular-nums text-foreground">
                {summary.completed}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[#2434E0]" aria-hidden />
              <span>In progress</span>
              <span className="font-medium tabular-nums text-foreground">
                {summary.inProgress}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-destructive" aria-hidden />
              <span>Overdue</span>
              <span
                className={`font-medium tabular-nums ${
                  summary.overdue > 0 ? "text-destructive" : "text-foreground"
                }`}
              >
                {summary.overdue}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-muted-foreground/40" aria-hidden />
              <span>Not started</span>
              <span className="font-medium tabular-nums text-foreground">
                {summary.notStarted}
              </span>
            </span>
          </div>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-semibold">Member</th>
              <th className="px-4 py-3 text-left font-semibold">{groupLabel}</th>
              <th className="px-4 py-3 text-left font-semibold">Course</th>
              <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Status</th>
              <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Progress</th>
              <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Score</th>
              <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Overdue</th>
              <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Last active</th>
              <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Completed</th>
              <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Study time</th>
            </tr>
          </thead>
          <tbody className={`divide-y divide-border transition-opacity ${loading && rows.length > 0 ? "opacity-60" : ""}`}>
            {rows.map((row) => {
              const state = classifyRow(row);
              const progress = clampPercent(row.progressPercent);
              return (
                <tr
                  key={`${row.memberId}:${row.courseId}`}
                  className="transition-colors hover:bg-muted/30"
                >
                  <td className="px-4 py-3 align-middle">
                    <div className="font-medium text-foreground">{row.memberName}</div>
                    {row.email && row.email !== row.memberName ? (
                      <div className="text-xs text-muted-foreground">{row.email}</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 align-middle text-muted-foreground">{row.team}</td>
                  <td className="px-4 py-3 align-middle">
                    <div className="text-foreground">{row.course}</div>
                    {row.certificateIssued ? (
                      <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-[#2434E0]">
                        <Check className="size-3" aria-hidden />
                        <span>Certified</span>
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 align-middle whitespace-nowrap">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${state.textClass}`}>
                      <span className={`size-2 rounded-full ${state.dotClass}`} aria-hidden />
                      <span>{state.label}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 align-middle whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <div
                        className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"
                        aria-hidden
                      >
                        <div
                          className={`h-full rounded-full ${
                            progress === 100 ? "bg-emerald-600" : "bg-[#2434E0]"
                          }`}
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <span className="w-9 text-right text-xs font-medium tabular-nums text-foreground">
                        {progress}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right align-middle tabular-nums text-foreground">
                    {row.scorePercent !== null ? `${row.scorePercent}%` : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right align-middle tabular-nums">
                    {row.overdueModules > 0 ? (
                      <span className="font-medium text-destructive">{row.overdueModules}</span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right align-middle whitespace-nowrap tabular-nums text-muted-foreground">
                    {formatDate(row.lastActiveAt)}
                  </td>
                  <td className="px-4 py-3 text-right align-middle whitespace-nowrap tabular-nums text-muted-foreground">
                    {formatDate(row.completedAt)}
                  </td>
                  <td className="px-4 py-3 text-right align-middle whitespace-nowrap tabular-nums text-muted-foreground">
                    {formatStudyTime(row.timeSpentSeconds)}
                  </td>
                </tr>
              );
            })}
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                  Loading reports...
                </td>
              </tr>
            ) : null}
            {!loading && !rows.length && !error ? (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                  {hasFilters
                    ? "No report rows match the current filters."
                    : "No class enrollment data yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {detail.viewerRole === "ADMIN" ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            <span>Weekly email</span>
            <input
              className={`${CONTROL_CLASS} w-60`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="reports@company.com"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            <span>Send on</span>
            <select
              className={`${CONTROL_CLASS} w-36`}
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value)}
            >
              {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
                (day, index) => (
                  <option key={day} value={index}>
                    {day}
                  </option>
                ),
              )}
            </select>
          </label>
          <button
            type="button"
            disabled={!email || savingSchedule}
            onClick={() => void schedule()}
            className="inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
          >
            {savingSchedule ? "Saving..." : "Schedule weekly report"}
          </button>
          {saved ? (
            <span role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Weekly report scheduled.
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
