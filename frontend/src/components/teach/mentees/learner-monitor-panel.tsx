"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BellRing, ChevronRight } from "lucide-react";
import { Dot } from "@/components/brand/dot";
import type {
  LearnerDeadlineItem,
  LearnerDeadlineStatus,
  LearnerEnrollmentHealth,
  LearnerMonitorView,
  LearnerTimelineEvent,
} from "@/shared/api/teach-learner-monitor";
import { nudgeMenteeAction } from "@/server/actions/nudge-mentee";
import { formatStudyAmount } from "@/lib/format-study-duration";
import { cn } from "@/lib/utils";

const INITIAL_TIMELINE_COUNT = 8;

type MonitorTab = "study" | "timeline";

function formatShortDay(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDueDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatBlockType(type: string): string {
  return type
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatAxisValue(seconds: number, useHours: boolean): string {
  if (seconds <= 0) return useHours ? "0h" : "0m";
  if (useHours) return `${(seconds / 3600).toFixed(1)}h`;
  return `${Math.round(seconds / 60)}m`;
}

function formatBarLabel(seconds: number, useHours: boolean): string {
  const mins = Math.round(seconds / 60);
  if (!useHours || mins < 60) return `${Math.max(1, mins)}m`;
  return `${(seconds / 3600).toFixed(1)}h`;
}

function normalizeDetail(detail: string | null): string | null {
  if (!detail) return null;
  return detail
    .replace(/\bFAILED\b/g, "Failed")
    .replace(/\bDONE\b/g, "Done")
    .replace(/\bQUEUED\b/g, "Queued")
    .replace(/\bRUNNING\b/g, "Running");
}

const DEADLINE_STATUS: Record<
  LearnerDeadlineStatus,
  { label: string; textClass: string; barClass: string }
> = {
  overdue: { label: "Overdue", textClass: "text-destructive", barClass: "bg-destructive" },
  due_soon: { label: "Due soon", textClass: "text-foreground", barClass: "bg-primary" },
  upcoming: { label: "Upcoming", textClass: "text-muted-foreground", barClass: "bg-primary" },
  completed_late: { label: "Done late", textClass: "text-muted-foreground", barClass: "bg-primary" },
  completed_on_time: { label: "On time", textClass: "text-foreground", barClass: "bg-primary" },
};

const TIMELINE_DOT: Record<LearnerTimelineEvent["tone"], string> = {
  default: "bg-muted-foreground/50",
  positive: "bg-primary",
  warning: "bg-foreground/60",
  danger: "bg-destructive",
};

type StuckRow = {
  id: string;
  title: string;
  subtitle: string;
  issue: string;
  scorePercent: number | null;
  isDanger: boolean;
  href: string;
};

/** Compact one-click nudge button placed directly in the learner page header. */
export function QuickNudgeButton({
  learnerName,
  hasEmail,
  enrollments,
}: {
  learnerName: string;
  hasEmail: boolean;
  enrollments: LearnerEnrollmentHealth[];
}) {
  const router = useRouter();
  const [nudgedIds, setNudgedIds] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [selectedId, setSelectedId] = useState<string>(
    () => (enrollments.find((item) => item.canNudge) ?? enrollments[0])?.enrollmentId ?? "",
  );

  const target = enrollments.find((item) => item.enrollmentId === selectedId) ?? enrollments[0];
  if (!target) return null;

  const alreadyNudged = target.nudgedRecently || nudgedIds.has(target.enrollmentId);
  const enabled = target.canNudge && !nudgedIds.has(target.enrollmentId);

  function send() {
    if (!target) return;
    setNotice(null);
    startTransition(async () => {
      const result = await nudgeMenteeAction({ enrollmentId: target.enrollmentId });
      if (!result.ok) {
        setNotice({ kind: "error", text: result.error || "Could not send nudge." });
        return;
      }
      setNudgedIds((prev) => new Set(prev).add(target.enrollmentId));
      setNotice({ kind: "ok", text: `Nudge sent to ${learnerName}.` });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        {enrollments.length > 1 ? (
          <select
            aria-label="Course to nudge about"
            value={target.enrollmentId}
            onChange={(event) => setSelectedId(event.target.value)}
            className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground outline-none focus-visible:border-ring"
          >
            {enrollments.map((item) => (
              <option key={item.enrollmentId} value={item.enrollmentId}>
                {item.courseTitle}
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          disabled={pending || !enabled}
          title={
            !hasEmail
              ? "No email on file"
              : target.status === "COMPLETED"
                ? "Course already completed"
                : alreadyNudged
                  ? "Already nudged in the last 24 hours"
                  : `Send a reminder email for ${target.courseTitle}`
          }
          onClick={send}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60 disabled:pointer-events-none disabled:opacity-45"
        >
          <BellRing
            className={cn("size-4", enabled ? "text-primary" : "text-muted-foreground")}
            aria-hidden
          />
          {pending ? "Sending..." : alreadyNudged ? "Nudged" : "Send nudge"}
        </button>
      </div>
      {notice ? (
        <p
          role="status"
          className={cn(
            "text-xs font-medium",
            notice.kind === "ok" ? "text-primary" : "text-destructive",
          )}
        >
          {notice.text}
        </p>
      ) : null}
    </div>
  );
}

export function LearnerMonitorPanel({ monitor }: { monitor: LearnerMonitorView }) {
  const [activeTab, setActiveTab] = useState<MonitorTab>("study");
  const [showAllActivity, setShowAllActivity] = useState(false);

  const stuckRows: StuckRow[] = [
    ...monitor.weakAreas.capstones.map((item) => ({
      id: `cap:${item.checkId}`,
      title: item.chapterTitle,
      subtitle: item.error ? item.error : `${item.courseTitle} · Attempt #${item.attempt}`,
      issue: item.percent !== null ? `${item.percent}%` : "Failed",
      scorePercent: item.percent,
      isDanger: true,
      href: item.evaluationHref,
    })),
    ...monitor.weakAreas.chapters.map((chapter) => ({
      id: `ch:${chapter.enrollmentId}:${chapter.chapterId}`,
      title: chapter.chapterTitle,
      subtitle: `${chapter.courseTitle} · ${chapter.score}/${chapter.maxScore} points`,
      issue: `${chapter.scorePercent ?? 0}%`,
      scorePercent: chapter.scorePercent ?? 0,
      isDanger: (chapter.scorePercent ?? 0) < 50,
      href: chapter.evaluationHref,
    })),
    ...monitor.weakAreas.blocks.map((block) => ({
      id: `blk:${block.enrollmentId}:${block.blockId}`,
      title: `${formatBlockType(block.blockType)} · ${block.chapterTitle}`,
      subtitle: `${block.courseTitle} · ${block.attempts} ${block.attempts === 1 ? "attempt" : "attempts"}`,
      issue: block.latestStatus === "NEEDS_REVISION" ? "Needs revision" : "Incorrect",
      scorePercent:
        block.score !== null && block.maxScore !== null && block.maxScore > 1
          ? Math.round((block.score / block.maxScore) * 100)
          : null,
      isDanger: block.latestStatus !== "NEEDS_REVISION",
      href: block.evaluationHref,
    })),
  ];

  const visibleTimeline = showAllActivity
    ? monitor.timeline
    : monitor.timeline.slice(0, INITIAL_TIMELINE_COUNT);

  const peakSeconds = Math.max(0, ...monitor.studySeries.days.map((d) => d.activeSeconds));
  const useHoursAxis = peakSeconds >= 5400;
  const axisMaxSeconds =
    peakSeconds <= 0
      ? 3600
      : useHoursAxis
        ? Math.ceil(peakSeconds / 1800) * 1800
        : Math.ceil(peakSeconds / 600) * 600;
  const dailyAvgSeconds = Math.round(monitor.studySeries.totalSeconds / 14);
  const singleCourseHref =
    monitor.enrollments.length === 1 ? monitor.enrollments[0]!.evaluationHref : null;

  return (
    <section aria-label="Learner diagnostics" className="overflow-hidden rounded-2xl border border-border bg-card">
      {/* Clean 2-tab navigation */}
      <div
        role="tablist"
        aria-label="Learner diagnostic views"
        className="flex items-center gap-6 border-b border-border px-5"
      >
        <button
          id="tab-study"
          type="button"
          role="tab"
          aria-selected={activeTab === "study"}
          aria-controls="panel-study"
          onClick={() => setActiveTab("study")}
          className={cn(
            "relative -mb-px flex items-center gap-2 border-b-2 py-3.5 text-sm font-medium transition-colors",
            activeTab === "study"
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          Study &amp; Weak Areas
          {stuckRows.length > 0 ? (
            <span className="text-xs tabular-nums text-muted-foreground">({stuckRows.length})</span>
          ) : null}
        </button>

        <button
          id="tab-timeline"
          type="button"
          role="tab"
          aria-selected={activeTab === "timeline"}
          aria-controls="panel-timeline"
          onClick={() => setActiveTab("timeline")}
          className={cn(
            "relative -mb-px flex items-center gap-2 border-b-2 py-3.5 text-sm font-medium transition-colors",
            activeTab === "timeline"
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          Deadlines &amp; Timeline
          {monitor.summary.overdueDeadlines > 0 ? (
            <span className="text-xs font-semibold tabular-nums text-destructive">
              {monitor.summary.overdueDeadlines} overdue
            </span>
          ) : monitor.deadlines.length > 0 ? (
            <span className="text-xs tabular-nums text-muted-foreground">
              ({monitor.deadlines.length})
            </span>
          ) : null}
        </button>
      </div>

      {activeTab === "study" ? (
        <div id="panel-study" role="tabpanel" aria-labelledby="tab-study" className="divide-y divide-border">
          {/* 14-day study bar chart */}
          <div className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-foreground">Study time (last 14 days)</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatStudyAmount(monitor.studySeries.totalSeconds)} total ·{" "}
                  {monitor.summary.activeDays14d} of 14 days active
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs tabular-nums text-muted-foreground">
                <span>
                  Daily avg:{" "}
                  <strong className="font-semibold text-foreground">
                    {formatStudyAmount(dailyAvgSeconds)}
                  </strong>
                </span>
                {peakSeconds > 0 ? (
                  <span>
                    Peak:{" "}
                    <strong className="font-semibold text-foreground">
                      {formatStudyAmount(peakSeconds)}
                    </strong>
                  </span>
                ) : null}
              </div>
            </div>

            <div
              className="mt-5 flex gap-3"
              role="img"
              aria-label={`14-day study bar chart totaling ${formatStudyAmount(monitor.studySeries.totalSeconds)}`}
            >
              <div className="flex h-36 flex-col justify-between pt-5 text-right text-[11px] tabular-nums text-muted-foreground">
                <span>{formatAxisValue(axisMaxSeconds, useHoursAxis)}</span>
                <span>{formatAxisValue(Math.round(axisMaxSeconds / 2), useHoursAxis)}</span>
                <span>{formatAxisValue(0, useHoursAxis)}</span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="pt-5">
                  <div className="relative grid h-[124px] grid-cols-14 items-end gap-1.5 border-b border-border">
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border/80"
                      aria-hidden
                    />
                    <span
                      className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border/80"
                      aria-hidden
                    />

                    {monitor.studySeries.days.map((entry) => {
                      const pct =
                        entry.activeSeconds > 0
                          ? Math.max(5, Math.min(100, Math.round((entry.activeSeconds / axisMaxSeconds) * 100)))
                          : 0;
                      return (
                        <div
                          key={entry.day}
                          className="relative z-10 flex h-full items-end justify-center"
                          title={`${formatShortDay(entry.day)}: ${formatStudyAmount(entry.activeSeconds)}`}
                        >
                          {entry.activeSeconds > 0 ? (
                            <div
                              className="relative w-full max-w-8 rounded-t-sm bg-primary transition-colors hover:bg-primary/85"
                              style={{ height: `${pct}%` }}
                            >
                              <span className="pointer-events-none absolute -top-4 left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-[10px] font-medium tabular-nums text-muted-foreground sm:block">
                                {formatBarLabel(entry.activeSeconds, useHoursAxis)}
                              </span>
                            </div>
                          ) : (
                            <div className="h-0.5 w-3 rounded-full bg-border" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-2 grid grid-cols-14 gap-1.5 text-center text-[10px] tabular-nums text-muted-foreground">
                  {monitor.studySeries.days.map((entry, idx) => (
                    <span key={entry.day} className="truncate">
                      {idx % 2 === 0 || idx === monitor.studySeries.days.length - 1
                        ? formatShortDay(entry.day)
                        : ""}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Weak areas */}
          <div className="p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">Weak areas</h2>
              <span className="text-xs tabular-nums text-muted-foreground">
                {stuckRows.length === 0
                  ? "None"
                  : `${stuckRows.length} ${stuckRows.length === 1 ? "item" : "items"}`}
              </span>
            </div>

            {stuckRows.length === 0 ? (
              <div className="mt-4 flex flex-col items-center py-6 text-center">
                <Dot mood="cheer" size={60} />
                <p className="mt-3 text-sm font-medium text-foreground">No weak areas detected</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  No failed capstones, low-scoring chapters, or missed exercises.
                </p>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {stuckRows.map((row) => (
                  <li key={row.id}>
                    <Link
                      href={row.href}
                      className="group -mx-2 flex items-start justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-muted/40"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="truncate text-sm font-medium text-foreground group-hover:text-primary">
                            {row.title}
                          </p>
                          <span
                            className={cn(
                              "shrink-0 text-xs font-semibold tabular-nums",
                              row.isDanger ? "text-destructive" : "text-muted-foreground",
                            )}
                          >
                            {row.issue}
                          </span>
                        </div>
                        {row.scorePercent !== null ? (
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                            <div
                              className={cn(
                                "h-full rounded-full",
                                row.isDanger ? "bg-destructive" : "bg-primary",
                              )}
                              style={{ width: `${Math.max(4, Math.min(100, row.scorePercent))}%` }}
                            />
                          </div>
                        ) : null}
                        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          {row.subtitle}
                        </p>
                      </div>
                      <ChevronRight
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                        aria-hidden
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div
          id="panel-timeline"
          role="tabpanel"
          aria-labelledby="tab-timeline"
          className="divide-y divide-border"
        >
          {/* Class deadlines */}
          <div className="p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">Class deadlines</h2>
              <span
                className={cn(
                  "text-xs tabular-nums",
                  monitor.summary.overdueDeadlines > 0
                    ? "font-medium text-destructive"
                    : "text-muted-foreground",
                )}
              >
                {monitor.summary.overdueDeadlines > 0
                  ? `${monitor.summary.overdueDeadlines} overdue`
                  : monitor.deadlines.length === 0
                    ? "None"
                    : "On track"}
              </span>
            </div>

            {monitor.deadlines.length === 0 ? (
              <div className="mt-4 flex flex-col items-center py-6 text-center">
                <Dot mood="sleep" size={60} />
                <p className="mt-3 text-sm font-medium text-foreground">No upcoming deadlines</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  No class due dates assigned for this learner.
                </p>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {monitor.deadlines.map((item) => (
                  <DeadlineRow key={item.id} item={item} />
                ))}
              </ul>
            )}
          </div>

          {/* Connected vertical activity timeline */}
          <div className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">Recent activity</h2>
              <div className="flex items-center gap-4 text-xs">
                {monitor.timeline.length > INITIAL_TIMELINE_COUNT ? (
                  <button
                    type="button"
                    onClick={() => setShowAllActivity((open) => !open)}
                    className="font-medium text-primary hover:underline"
                  >
                    {showAllActivity ? "Show less" : `Show all (${monitor.timeline.length})`}
                  </button>
                ) : null}
                {singleCourseHref ? (
                  <Link
                    href={singleCourseHref}
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    Full evaluation <ArrowRight className="size-3" aria-hidden />
                  </Link>
                ) : null}
              </div>
            </div>

            {visibleTimeline.length === 0 ? (
              <div className="mt-4 flex flex-col items-center py-6 text-center">
                <Dot mood="sleep" size={60} />
                <p className="mt-3 text-sm font-medium text-foreground">No recorded activity yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Completed chapters, quizzes, and study sessions will appear here.
                </p>
              </div>
            ) : (
              <ol className="relative mt-4 ml-1.5 space-y-4 border-l border-border pl-5">
                {visibleTimeline.map((event) => {
                  const detail = normalizeDetail(event.detail);
                  return (
                    <li
                      key={event.id}
                      className="relative flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                    >
                      <span
                        className={cn(
                          "absolute -left-[23px] top-1.5 size-1.5 rounded-full ring-4 ring-card",
                          TIMELINE_DOT[event.tone],
                        )}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="text-sm text-foreground">
                          <span className="font-medium">{event.title}</span>
                          {detail ? (
                            <span className="text-muted-foreground"> · {detail}</span>
                          ) : null}
                        </p>
                        {!singleCourseHref ? (
                          <p className="text-xs text-muted-foreground">
                            <Link
                              href={event.evaluationHref}
                              className="hover:text-primary hover:underline"
                            >
                              {event.courseTitle}
                            </Link>
                          </p>
                        ) : null}
                      </div>
                      <time
                        dateTime={event.occurredAt}
                        className="shrink-0 text-xs tabular-nums text-muted-foreground"
                      >
                        {formatDateTime(event.occurredAt)}
                      </time>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function DeadlineRow({ item }: { item: LearnerDeadlineItem }) {
  const status = DEADLINE_STATUS[item.status];
  const progressPct =
    item.totalChapters > 0 ? Math.round((item.completedChapters / item.totalChapters) * 100) : 0;

  return (
    <li className="space-y-1.5 py-3 first:pt-1 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <p className="truncate text-sm font-medium text-foreground">{item.moduleTitle}</p>
        <span className={cn("shrink-0 text-xs font-semibold", status.textClass)}>
          {status.label}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn("h-full rounded-full", status.barClass)}
          style={{ width: `${progressPct > 0 ? Math.max(6, Math.min(100, progressPct)) : 0}%` }}
        />
      </div>
      <p className="truncate text-xs text-muted-foreground">
        {item.className} · {item.completedChapters}/{item.totalChapters} chapters · Due{" "}
        {formatDueDate(item.dueAt)}
      </p>
    </li>
  );
}
