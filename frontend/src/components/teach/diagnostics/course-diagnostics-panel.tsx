"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Users } from "lucide-react";
import type { CourseDiagnosticsView } from "@/shared/api/teach-diagnostics";
import { Dot } from "@/components/brand/dot";
import { AutoSubmitSelect } from "@/components/teach/auto-submit-select";
import { ActivityTrendChart } from "@/components/teach/diagnostics/activity-trend-chart";
import { buttonVariants } from "@/components/ui/button";
import { formatStudyAmount } from "@/lib/format-study-duration";
import { cn } from "@/lib/utils";

type DiagnosticsTab = "chapters" | "blocks";

function struggleMeta(score: number): { label: string; textClass: string; dotClass: string } {
  if (score >= 60) {
    return {
      label: "High",
      textClass: "font-medium text-destructive",
      dotClass: "bg-destructive",
    };
  }
  if (score >= 40) {
    return {
      label: "Moderate",
      textClass: "font-medium text-foreground",
      dotClass: "bg-foreground",
    };
  }
  return {
    label: "Low",
    textClass: "text-muted-foreground",
    dotClass: "bg-primary",
  };
}

function formatBlockType(type: string): string {
  return type.toLowerCase().replaceAll("_", " ");
}

function InlineBar({
  percent,
  barClassName = "bg-primary",
  valueClassName = "text-foreground",
  label,
}: {
  percent: number;
  barClassName?: string;
  valueClassName?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="flex items-center justify-end gap-2.5" title={label ?? `${clamped}%`}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-border">
        <div className={cn("h-full rounded-full", barClassName)} style={{ width: `${clamped}%` }} />
      </div>
      <span className={cn("w-9 text-right text-xs font-medium tabular-nums", valueClassName)}>
        {clamped}%
      </span>
    </div>
  );
}

function StruggleStatus({ score }: { score: number }) {
  const meta = struggleMeta(score);
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs tabular-nums", meta.textClass)}
      title={`Struggle score: ${score}/100`}
    >
      <span className={cn("size-1.5 rounded-full", meta.dotClass)} />
      {meta.label}
    </span>
  );
}

export function CourseDiagnosticsPanel({
  diagnostics,
}: {
  diagnostics: CourseDiagnosticsView;
}) {
  const [activeTab, setActiveTab] = useState<DiagnosticsTab>("chapters");
  const { course, classes, selectedClassId, enrolledCount, summary, dailyTrend, chapters, hardestBlocks, suggestions } =
    diagnostics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Users className="size-4 shrink-0" />
          <span>
            Showing diagnostics for <strong className="font-semibold text-foreground">{enrolledCount}</strong>{" "}
            {enrolledCount === 1 ? "learner" : "learners"}
            {selectedClassId ? " in selected class" : " across the course"}
          </span>
        </div>

        <form method="GET" action={`/courses/${course.slug}/diagnostics`} className="flex items-center gap-2">
          <label htmlFor="diagnostics-class-filter" className="text-xs font-medium text-muted-foreground">
            Class
          </label>
          <AutoSubmitSelect
            id="diagnostics-class-filter"
            name="classId"
            defaultValue={selectedClassId ?? ""}
            className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">All learners</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({cls.memberCount})
              </option>
            ))}
          </AutoSubmitSelect>
          {selectedClassId ? (
            <Link
              href={`/courses/${course.slug}/diagnostics`}
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
            >
              Reset
            </Link>
          ) : null}
        </form>
      </div>

      {enrolledCount === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-border bg-card px-6 py-12 text-center">
          <Dot mood="sleep" size={60} />
          <h2 className="mt-4 text-base font-semibold text-foreground">No learner activity yet</h2>
          <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
            {selectedClassId
              ? "No enrolled learners in this class yet. Try switching back to all learners."
              : "Invite learners to this course to see chapter drop-offs and hardest blocks."}
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Struggling chapters"
              value={summary.strugglingChaptersCount}
              valueClassName={summary.strugglingChaptersCount > 0 ? "text-destructive" : undefined}
              sub={`Of ${summary.totalChapters} total chapters`}
            />
            <MetricCard
              label="Avg chapter completion"
              value={`${summary.avgCompletionRate}%`}
              sub="Among chapters learners started"
            />
            <MetricCard
              label="Total study time"
              value={formatStudyAmount(summary.totalStudySeconds)}
              sub={`${formatStudyAmount(summary.avgStudySeconds)} avg per started chapter`}
            />
            <MetricCard
              label="Open help threads"
              value={summary.totalOpenHelpThreads}
              sub="Unresolved learner questions"
            />
          </div>

          {suggestions.length > 0 ? (
            <section className="rounded-xl border border-border bg-card p-5">
              <h2 className="text-base font-semibold tracking-tight text-foreground">What to fix first</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Top actions ranked by drop-offs, failed attempts, learner ratings, and open help requests.
              </p>

              <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
                {suggestions.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            item.priority === "high" ? "bg-destructive" : "bg-primary",
                          )}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-medium text-foreground">{item.title}</span>
                        {item.priority === "high" ? (
                          <span className="text-xs font-medium text-destructive">High priority</span>
                        ) : null}
                      </div>
                      <p className="pl-3.5 text-xs text-muted-foreground">{item.reason}</p>
                    </div>

                    <Link
                      href={item.actionHref}
                      className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0 gap-1.5")}
                    >
                      {item.actionLabel}
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <ActivityTrendChart
            points={dailyTrend}
            totalStudyLabel={formatStudyAmount(summary.totalStudySeconds)}
          />

          <section className="space-y-4">
            <div role="tablist" aria-label="Diagnostics breakdown" className="flex gap-1 border-b border-border">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "chapters"}
                onClick={() => setActiveTab("chapters")}
                className={cn(
                  "-mb-px inline-flex h-10 items-center gap-2 border-b-2 px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  activeTab === "chapters"
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                Chapter funnel &amp; drop-off
                <span className="text-xs tabular-nums text-muted-foreground">{chapters.length}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "blocks"}
                onClick={() => setActiveTab("blocks")}
                className={cn(
                  "-mb-px inline-flex h-10 items-center gap-2 border-b-2 px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  activeTab === "blocks"
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                Hardest blocks
                <span className="text-xs tabular-nums text-muted-foreground">{hardestBlocks.length}</span>
              </button>
            </div>

            {activeTab === "chapters" ? (
              chapters.length === 0 ? (
                <div className="flex flex-col items-center rounded-xl border border-border bg-card px-6 py-10 text-center">
                  <Dot mood="sleep" size={60} />
                  <h3 className="mt-3 text-sm font-semibold text-foreground">No published chapters yet</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Publish chapters to track completion, drop-offs, and study time.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border bg-card">
                  <table className="w-full min-w-[820px] text-left text-sm">
                    <thead className="border-b border-border bg-background text-xs font-medium text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-medium">Chapter</th>
                        <th className="px-3 py-3 text-right font-medium">Started</th>
                        <th className="w-36 px-3 py-3 text-right font-medium">Completed</th>
                        <th className="px-3 py-3 text-right font-medium">Drop-off</th>
                        <th className="w-36 px-3 py-3 text-right font-medium">Avg score</th>
                        <th className="px-3 py-3 text-right font-medium">Fail / Retry</th>
                        <th className="px-3 py-3 text-right font-medium">Avg time</th>
                        <th className="px-3 py-3 text-right font-medium">Help</th>
                        <th className="px-4 py-3 text-right font-medium">Struggle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {chapters.map((ch) => (
                        <tr key={ch.chapterId} className="hover:bg-background/60">
                          <td className="px-4 py-3">
                            <div className="font-medium text-foreground">
                              {ch.order}. {ch.chapterTitle}
                            </div>
                            <div className="text-xs text-muted-foreground">{ch.moduleTitle}</div>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                            {ch.startedCount}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <InlineBar
                              percent={ch.completionRate}
                              label={`${ch.completedCount} of ${ch.startedCount} completed (${ch.completionRate}%)`}
                            />
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            {ch.dropOffCount > 0 ? (
                              <span
                                className={cn(
                                  "font-medium",
                                  ch.completionRate < 60 ? "text-destructive" : "text-foreground",
                                )}
                              >
                                {ch.dropOffCount}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right">
                            {ch.avgScorePercent !== null ? (
                              <InlineBar percent={ch.avgScorePercent} />
                            ) : (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            <span
                              className={ch.failedCount > 0 ? "font-medium text-foreground" : "text-muted-foreground"}
                            >
                              {ch.failedCount}
                            </span>
                            <span className="text-muted-foreground"> / {ch.retryCount}</span>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                            {formatStudyAmount(ch.avgStudySeconds)}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            {ch.openHelpThreads > 0 ? (
                              <span className="font-medium text-foreground">{ch.openHelpThreads} open</span>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <StruggleStatus score={ch.struggleScore} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : hardestBlocks.length === 0 ? (
              <div className="flex flex-col items-center rounded-xl border border-border bg-card px-6 py-10 text-center">
                <Dot mood="cheer" size={60} />
                <h3 className="mt-3 text-sm font-semibold text-foreground">No struggling blocks yet</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  No block submissions or help requests have been recorded in this scope.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="border-b border-border bg-background text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Block</th>
                      <th className="px-3 py-3 font-medium">Type</th>
                      <th className="px-3 py-3 text-right font-medium">Learners</th>
                      <th className="px-3 py-3 text-right font-medium">Attempts</th>
                      <th className="w-36 px-3 py-3 text-right font-medium">Fail rate</th>
                      <th className="w-36 px-3 py-3 text-right font-medium">Retry rate</th>
                      <th className="px-3 py-3 text-right font-medium">Avg score</th>
                      <th className="px-3 py-3 text-right font-medium">Open help</th>
                      <th className="px-4 py-3 text-right font-medium">Struggle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {hardestBlocks.map((block) => (
                      <tr key={block.blockId} className="hover:bg-background/60">
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">{block.chapterTitle}</div>
                          <div className="text-xs text-muted-foreground">{block.moduleTitle}</div>
                        </td>
                        <td className="px-3 py-3">
                          <span className="text-xs capitalize text-muted-foreground">
                            {formatBlockType(block.type)}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                          {block.uniqueLearners}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                          {block.attempts}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <InlineBar
                            percent={block.failRate}
                            barClassName={block.failRate >= 40 ? "bg-destructive" : "bg-primary"}
                            valueClassName={block.failRate >= 40 ? "text-destructive" : "text-foreground"}
                          />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <InlineBar percent={block.retryRate} barClassName="bg-foreground/45" />
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-foreground">
                          {block.avgScorePercent !== null ? `${block.avgScorePercent}%` : "-"}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                          {block.openHelpThreads}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <StruggleStatus score={block.struggleScore} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  valueClassName,
  sub,
}: {
  label: string;
  value: string | number;
  valueClassName?: string;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className={cn("mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground", valueClassName)}>
        {value}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
