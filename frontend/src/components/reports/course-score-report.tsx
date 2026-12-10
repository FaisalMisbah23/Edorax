import Link from "next/link";
import type { CourseReadiness, CourseScoreReport } from "@/shared/api/course-scores";
import { ScoreSpread } from "@/components/reports/score-spread";
import { cn } from "@/lib/utils";

// What learners privately scored for one course: the course score, the average per chapter and the
// written reasons. Used on the admin course report and the instructor's Learner scores tab.

const READINESS: Record<CourseReadiness, { label: string; className: string }> = {
  NOT_RATED: { label: "Not rated yet", className: "border-brand-yellow bg-brand-yellow/20 text-foreground" },
  EARLY: { label: "Early signal", className: "border-border bg-muted text-muted-foreground" },
  READY: { label: "Ready to market", className: "border-transparent bg-ok-soft text-ok" },
  NEEDS_WORK: { label: "Needs work", className: "border-transparent bg-amber-500/15 text-amber-800 dark:text-amber-200" },
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function CourseScoreReportView({
  report,
  chapterSort,
  sortHref,
}: {
  report: CourseScoreReport;
  /** "worst" lists the lowest scored chapters first; otherwise course order. */
  chapterSort: "course" | "worst";
  /** Builds the link that switches the chapter order. */
  sortHref: (next: "course" | "worst") => string;
}) {
  const { summary, thresholds } = report;
  const readiness = READINESS[summary.readiness];
  const chapters =
    chapterSort === "worst"
      ? [...report.chapters].sort((a, b) => {
          if (a.average === null && b.average === null) return 0;
          if (a.average === null) return 1;
          if (b.average === null) return -1;
          return a.average - b.average;
        })
      : report.chapters;
  const needAttention = report.chapters.filter((c) => c.average !== null && c.average < thresholds.attentionBelow).length;

  return (
    <div className="space-y-8">
      <section aria-label="Course score" className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className={cn("inline-flex whitespace-nowrap rounded-full border px-3 py-1 text-sm font-semibold", readiness.className)}>
            {readiness.label}
          </span>
          <p className="text-sm text-muted-foreground">
            Ready to market at {thresholds.minScores} or more scores with an average of {thresholds.minAverage.toFixed(1)} or higher.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">Average course score</dt>
            <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-foreground">
              {summary.average === null ? "–" : summary.average.toFixed(1)}
              <span className="text-sm font-normal text-muted-foreground"> / 10</span>
            </dd>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">Scores given</dt>
            <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-foreground">{summary.count}</dd>
            {summary.count < thresholds.minScores ? (
              <p className="text-[11px] text-muted-foreground">of {thresholds.minScores} needed</p>
            ) : null}
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">Could have scored</dt>
            <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-foreground">{summary.eligible}</dd>
            <p className="text-[11px] text-muted-foreground">of {summary.enrolled} enrolled</p>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">Spread, 1 to 10</dt>
            <dd className="mt-1.5">{summary.count > 0 ? <ScoreSpread bins={summary.distribution} /> : <span className="text-sm text-muted-foreground">No scores yet</span>}</dd>
          </div>
        </dl>
      </section>

      <section aria-label="Chapter scores" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Chapters</h2>
            <p className="text-sm text-muted-foreground">
              Learners score every second chapter, so each score counts for both chapters of the pair.
              {needAttention > 0 ? ` ${needAttention} chapter${needAttention === 1 ? "" : "s"} average below ${thresholds.attentionBelow}.` : ""}
            </p>
          </div>
          <nav aria-label="Chapter order" className="flex gap-2 text-sm">
            {(["course", "worst"] as const).map((key) => (
              <Link
                key={key}
                href={sortHref(key)}
                aria-current={chapterSort === key ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full border px-3.5 font-medium sm:h-9 sm:min-h-0",
                  chapterSort === key ? "border-primary bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-muted/50",
                )}
              >
                {key === "course" ? "Course order" : "Lowest first"}
              </Link>
            ))}
          </nav>
        </div>

        {chapters.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">This course has no published chapters yet.</p>
        ) : (
          <div className="relative overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Chapter</th>
                  <th className="px-4 py-3 text-right font-medium">Average</th>
                  <th className="px-4 py-3 text-right font-medium">Scores</th>
                  <th className="px-4 py-3 font-medium">Spread</th>
                  <th className="px-4 py-3 font-medium">Reasons tapped</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {chapters.map((chapter) => {
                  const low = chapter.average !== null && chapter.average < thresholds.attentionBelow;
                  return (
                    <tr key={chapter.chapterId} id={`chapter-${chapter.chapterId}`} className={cn("scroll-mt-24 align-middle target:bg-brand-yellow/20", low && "bg-amber-500/5")}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">
                          <span className="mr-2 font-mono text-xs tabular-nums text-muted-foreground">{chapter.label}</span>
                          {chapter.title}
                        </p>
                        {chapter.moduleTitle ? <p className="truncate text-xs text-muted-foreground">{chapter.moduleTitle}</p> : null}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {chapter.average === null ? (
                          <span className="text-muted-foreground">–</span>
                        ) : (
                          <span className={cn("text-base font-semibold", low && "text-amber-800 dark:text-amber-200")}>{chapter.average.toFixed(1)}</span>
                        )}
                        {low ? <span className="block text-[11px] text-amber-800 dark:text-amber-200">needs attention</span> : null}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{chapter.count}</td>
                      <td className="px-4 py-3">
                        {chapter.count > 0 ? <ScoreSpread bins={chapter.distribution} /> : <span className="text-xs text-muted-foreground">Not scored yet</span>}
                      </td>
                      <td className="px-4 py-3">
                        {chapter.tags.length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {chapter.tags.map((tag) => (
                              <span key={tag.key} className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-xs text-foreground">
                                {tag.label} <span className="tabular-nums text-muted-foreground">{tag.count}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">None</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="What learners said" className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">What learners said</h2>
        {report.comments.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">No written reasons yet.</p>
        ) : (
          <ul className="space-y-3">
            {report.comments.map((item) => (
              <li key={`${item.scope}-${item.id}`} className="rounded-xl border bg-card p-4 text-card-foreground">
                <p className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-brand-yellow px-2.5 py-0.5 font-bold tabular-nums text-[#0a0f2c]">{item.score}/10</span>
                  <span className="font-medium text-foreground">
                    {item.scope === "course" ? "Whole course" : item.chapterTitles.join(" and ")}
                  </span>
                  {item.status ? (
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-semibold",
                        item.status === "OPEN" ? "bg-amber-500/15 text-amber-800 dark:text-amber-200" : "bg-ok-soft text-ok",
                      )}
                    >
                      {item.status === "OPEN" ? "Open" : "Resolved"}
                    </span>
                  ) : null}
                </p>
                {item.tags.length ? (
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {item.tags.map((tag) => (
                      <span key={tag} className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-xs text-foreground">
                        {tag}
                      </span>
                    ))}
                  </p>
                ) : null}
                {item.comment ? <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{item.comment}</p> : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  {item.learnerLabel} &middot; {dateFormat.format(new Date(item.createdAt))}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
