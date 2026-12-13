import Link from "next/link";
import { AlertTriangle, ArrowRight, Clock, HelpCircle, Layers, TrendingDown, Users, Wrench } from "lucide-react";
import type { CourseDiagnosticsView } from "@/shared/api/teach-diagnostics";
import { AutoSubmitSelect } from "@/components/teach/auto-submit-select";
import { ActivityTrendChart } from "@/components/teach/diagnostics/activity-trend-chart";
import { buttonVariants } from "@/components/ui/button";
import { formatStudyAmount } from "@/lib/format-study-duration";
import { cn } from "@/lib/utils";

function struggleMeta(score: number): { label: string; badgeClass: string; dotClass: string } {
  if (score >= 60) {
    return {
      label: "High",
      badgeClass: "border-destructive/30 bg-destructive/10 text-destructive",
      dotClass: "bg-destructive",
    };
  }
  if (score >= 40) {
    return {
      label: "Moderate",
      badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
      dotClass: "bg-amber-500",
    };
  }
  return {
    label: "Low",
    badgeClass: "border-border bg-muted/40 text-muted-foreground",
    dotClass: "bg-[#2434E0]",
  };
}

function formatBlockType(type: string): string {
  return type.toLowerCase().replaceAll("_", " ");
}

function InlineBar({
  percent,
  color,
  label,
}: {
  percent: number;
  color: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="flex items-center justify-end gap-2.5" title={label ?? `${clamped}%`}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-foreground/10">
        <div
          className="h-full rounded-full"
          style={{ width: `${clamped}%`, backgroundColor: color }}
        />
      </div>
      <span className="w-9 text-right text-xs font-medium tabular-nums text-foreground">
        {clamped}%
      </span>
    </div>
  );
}

function StruggleBadge({ score }: { score: number }) {
  const meta = struggleMeta(score);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums",
        meta.badgeClass,
      )}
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
  const { course, classes, selectedClassId, enrolledCount, summary, dailyTrend, chapters, hardestBlocks, suggestions } =
    diagnostics;

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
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
            className="h-9 rounded-lg border bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        <div className="flex flex-col items-center rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
          <span className="grid size-11 place-items-center rounded-xl border bg-background">
            <AlertTriangle className="size-5 text-muted-foreground" />
          </span>
          <h2 className="mt-4 text-base font-semibold">No learner activity in this scope</h2>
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
              icon={AlertTriangle}
              label="Struggling chapters"
              value={summary.strugglingChaptersCount}
              sub={`Of ${summary.totalChapters} total chapters`}
            />
            <MetricCard
              icon={TrendingDown}
              label="Avg chapter completion"
              value={`${summary.avgCompletionRate}%`}
              sub="Among chapters learners started"
            />
            <MetricCard
              icon={Clock}
              label="Total study time"
              value={formatStudyAmount(summary.totalStudySeconds)}
              sub={`${formatStudyAmount(summary.avgStudySeconds)} avg per started chapter`}
            />
            <MetricCard
              icon={HelpCircle}
              label="Open help threads"
              value={summary.totalOpenHelpThreads}
              sub="Unresolved learner questions"
            />
          </div>

          {suggestions.length > 0 ? (
            <section className="rounded-xl border bg-card p-5">
              <div className="flex items-center gap-2">
                <Wrench className="size-4 text-[#2434E0]" />
                <h2 className="text-base font-semibold tracking-tight">What to fix first</h2>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Suggested actions based on drop-offs, failed attempts, learner ratings, and open help requests.
              </p>

              <ul className="mt-4 divide-y rounded-lg border">
                {suggestions.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize",
                            item.priority === "high"
                              ? "border-destructive/30 bg-destructive/10 text-destructive"
                              : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
                          )}
                        >
                          {item.priority}
                        </span>
                        <span className="text-sm font-medium text-foreground">{item.title}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{item.reason}</p>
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

          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Chapter funnel &amp; struggle heatmap</h2>
              <p className="text-sm text-muted-foreground">
                Compare completion, drop-offs, retries, study time, and open help requests across every chapter.
              </p>
            </div>

            {chapters.length === 0 ? (
              <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                This course has no published chapters yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full min-w-[840px] text-left text-sm">
                  <thead className="border-b bg-muted/30 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Chapter</th>
                      <th className="px-3 py-3 text-right">Started</th>
                      <th className="w-36 px-3 py-3 text-right">Completed</th>
                      <th className="px-3 py-3 text-right">Drop-off</th>
                      <th className="w-36 px-3 py-3 text-right">Avg score</th>
                      <th className="px-3 py-3 text-right">Fail / Retry</th>
                      <th className="px-3 py-3 text-right">Avg time</th>
                      <th className="px-3 py-3 text-right">Help</th>
                      <th className="px-4 py-3 text-right">Struggle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {chapters.map((ch) => (
                      <tr key={ch.chapterId} className="hover:bg-muted/20">
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-foreground">
                            {ch.order}. {ch.chapterTitle}
                          </div>
                          <div className="text-xs text-muted-foreground">{ch.moduleTitle}</div>
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-muted-foreground">
                          {ch.startedCount}
                        </td>
                        <td className="px-3 py-3.5 text-right">
                          <InlineBar
                            percent={ch.completionRate}
                            color="#2434E0"
                            label={`${ch.completedCount} of ${ch.startedCount} completed (${ch.completionRate}%)`}
                          />
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums">
                          {ch.dropOffCount > 0 ? (
                            <span className="font-medium text-amber-600 dark:text-amber-400">
                              {ch.dropOffCount}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </td>
                        <td className="px-3 py-3.5 text-right">
                          {ch.avgScorePercent !== null ? (
                            <InlineBar percent={ch.avgScorePercent} color="#2434E0" />
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums">
                          <span className={ch.failedCount > 0 ? "font-medium text-foreground" : "text-muted-foreground"}>
                            {ch.failedCount}
                          </span>
                          <span className="text-muted-foreground"> / {ch.retryCount}</span>
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-muted-foreground">
                          {formatStudyAmount(ch.avgStudySeconds)}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums">
                          {ch.openHelpThreads > 0 ? (
                            <span className="font-medium text-foreground">{ch.openHelpThreads} open</span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <StruggleBadge score={ch.struggleScore} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Hardest blocks</h2>
              <p className="text-sm text-muted-foreground">
                Interactive blocks ranked by fail rate, retry frequency, and open help requests.
              </p>
            </div>

            {hardestBlocks.length === 0 ? (
              <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                No block submissions or help requests recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="border-b bg-muted/30 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Block</th>
                      <th className="px-3 py-3">Type</th>
                      <th className="px-3 py-3 text-right">Learners</th>
                      <th className="px-3 py-3 text-right">Attempts</th>
                      <th className="w-36 px-3 py-3 text-right">Fail rate</th>
                      <th className="w-36 px-3 py-3 text-right">Retry rate</th>
                      <th className="px-3 py-3 text-right">Avg score</th>
                      <th className="px-3 py-3 text-right">Open help</th>
                      <th className="px-4 py-3 text-right">Struggle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {hardestBlocks.map((block) => (
                      <tr key={block.blockId} className="hover:bg-muted/20">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2 font-medium text-foreground">
                            <Layers className="size-3.5 shrink-0 text-muted-foreground" />
                            <span>{block.chapterTitle}</span>
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">{block.moduleTitle}</div>
                        </td>
                        <td className="px-3 py-3.5">
                          <span className="inline-flex rounded-md border bg-muted/40 px-2 py-0.5 text-xs font-medium capitalize text-foreground">
                            {formatBlockType(block.type)}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-muted-foreground">
                          {block.uniqueLearners}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-muted-foreground">
                          {block.attempts}
                        </td>
                        <td className="px-3 py-3.5 text-right">
                          <InlineBar percent={block.failRate} color="#DC2626" />
                        </td>
                        <td className="px-3 py-3.5 text-right">
                          <InlineBar percent={block.retryRate} color="#D97706" />
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums">
                          {block.avgScorePercent !== null ? `${block.avgScorePercent}%` : "—"}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-muted-foreground">
                          {block.openHelpThreads}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <StruggleBadge score={block.struggleScore} />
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
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: typeof AlertTriangle;
  label: string;
  value: string | number;
  sub: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
        <span>{label}</span>
        <Icon className="size-4 text-[#2434E0]" />
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">{value}</div>
      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
