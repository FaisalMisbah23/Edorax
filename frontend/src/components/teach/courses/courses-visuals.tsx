import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { CoursesOverviewView } from "@/shared/api/teach";
import { cn } from "@/lib/utils";

// Small visual pieces for the Courses overview: flat bars, a status colour, and the summary block.
// Colour is never the only signal. Every bar has its number next to it and the legend names each colour.

export type Tone = "ok" | "warn" | "bad" | "neutral" | "none";
type Thresholds = CoursesOverviewView["thresholds"];

const FILL: Record<Tone, string> = {
  ok: "bg-ok",
  warn: "bg-brand-yellow",
  bad: "bg-destructive",
  neutral: "bg-primary",
  none: "bg-muted-foreground/40",
};

const TEXT: Record<Tone, string> = {
  ok: "text-ok",
  warn: "text-foreground",
  bad: "text-destructive",
  neutral: "text-foreground",
  none: "text-muted-foreground",
};

export const toneText = (tone: Tone) => TEXT[tone];

/** Share of `total` as a whole percent from 0 to 100. Zero when there is no total. */
export function percentOf(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)));
}

/** Percent bands for progress and completion. Fixed bands, shown in the legend: 60 and up, 30 to 59, below 30. */
export const PERCENT_GOOD = 60;
export const PERCENT_WARN = 30;

export function percentTone(percent: number, hasLearners: boolean): Tone {
  if (!hasLearners) return "none";
  if (percent >= PERCENT_GOOD) return "ok";
  if (percent >= PERCENT_WARN) return "warn";
  return "bad";
}

/** Score tone uses the thresholds the API sends: ready average and the attention line. */
export function scoreTone(average: number | null, thresholds: Thresholds): Tone {
  if (average === null) return "none";
  if (average >= thresholds.readyMinAverage) return "ok";
  if (average < thresholds.attentionBelow) return "bad";
  return "warn";
}

export function Bar({
  value,
  max = 100,
  tone,
  label,
  marker,
  className,
}: {
  value: number;
  max?: number;
  tone: Tone;
  label: string;
  /** A tick on the track, in the same units as `value`. */
  marker?: number;
  className?: string;
}) {
  const width = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.max(0, Math.min(max, value))}
      className={cn("relative h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div className={cn("h-full rounded-full", FILL[tone])} style={{ width: `${width}%` }} />
      {marker !== undefined && max > 0 ? <span aria-hidden className="absolute inset-y-0 w-px bg-foreground/60" style={{ left: `${Math.min(100, (marker / max) * 100)}%` }} /> : null}
    </div>
  );
}

const READINESS_ORDER = [
  { key: "READY", label: "Ready to market", tone: "ok" as const },
  { key: "EARLY", label: "Early scores", tone: "warn" as const },
  { key: "NEEDS_WORK", label: "Needs work", tone: "bad" as const },
  { key: "NOT_RATED", label: "No scores yet", tone: "none" as const },
];

function Tile({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b border-r p-4 last:border-r-0 sm:border-b-0 [&:nth-child(2)]:border-r-0 sm:[&:nth-child(2)]:border-r">
      <p className="text-[11px] font-medium text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

export function CoursesOverviewSummary({ view }: { view: CoursesOverviewView }) {
  const { totals, thresholds, courses } = view;
  const hasLearners = totals.enrolled > 0;
  const activePercent = percentOf(totals.active, totals.enrolled);
  const completionPercent = percentOf(totals.completions, totals.enrolled);
  const avgTone = scoreTone(totals.courseScoreAverage, thresholds);
  const counts = READINESS_ORDER.map((item) => ({ ...item, count: courses.filter((course) => course.readiness === item.key).length }));
  const needsAttention = courses.filter((course) => course.readiness === "NEEDS_WORK" || course.weakestChapters.some((chapter) => chapter.average < thresholds.attentionBelow)).slice(0, 4);

  return (
    <div className="space-y-3">
      <section aria-label="Totals" className="grid grid-cols-2 overflow-hidden rounded-2xl border bg-card sm:grid-cols-4">
        <Tile title="Learners enrolled">
          <p className="text-2xl font-semibold tabular-nums tracking-tight">{totals.enrolled}</p>
          <Bar value={activePercent} tone={hasLearners ? "neutral" : "none"} label={`Active in the last 7 days, ${activePercent} percent of enrolled`} />
          <p className="text-xs text-muted-foreground">
            <span className="font-semibold tabular-nums text-foreground">{totals.active}</span> active in 7 days ({activePercent}%)
          </p>
        </Tile>

        <Tile title="Completion">
          <p className={cn("text-2xl font-semibold tabular-nums tracking-tight", toneText(percentTone(completionPercent, hasLearners)))}>{hasLearners ? `${completionPercent}%` : "None yet"}</p>
          <Bar value={completionPercent} tone={percentTone(completionPercent, hasLearners)} label={`Completion rate, ${completionPercent} percent of enrolled`} />
          <p className="text-xs text-muted-foreground">
            <span className="font-semibold tabular-nums text-foreground">{totals.completions}</span> completed · {totals.certificates} {totals.certificates === 1 ? "certificate" : "certificates"}
          </p>
        </Tile>

        <Tile title="Average course score">
          <p className={cn("text-2xl font-semibold tabular-nums tracking-tight", toneText(avgTone))}>
            {totals.courseScoreAverage === null ? "No scores yet" : <>{totals.courseScoreAverage.toFixed(1)}<span className="text-sm font-medium text-muted-foreground"> / 10</span></>}
          </p>
          <Bar value={totals.courseScoreAverage ?? 0} max={10} tone={avgTone} marker={thresholds.readyMinAverage} label={`Average course score ${totals.courseScoreAverage?.toFixed(1) ?? "none"} out of 10`} />
          <p className="text-xs text-muted-foreground">
            {totals.courseScoreCount} {totals.courseScoreCount === 1 ? "score" : "scores"} · line marks {thresholds.readyMinAverage}
          </p>
        </Tile>

        <Tile title={`Course health (${courses.length})`}>
          <div role="img" aria-label={counts.map((item) => `${item.count} ${item.label}`).join(", ")} className="flex h-6 w-full gap-0.5 overflow-hidden rounded-md bg-muted">
            {counts.filter((item) => item.count > 0).map((item) => (
              <div key={item.key} title={`${item.label}: ${item.count}`} className={cn("grid place-items-center text-[11px] font-semibold tabular-nums", FILL[item.tone], item.tone === "bad" ? "text-background" : item.tone === "ok" ? "text-background" : "text-foreground")} style={{ flexGrow: item.count, flexBasis: 0 }}>
                {item.count}
              </div>
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            {counts.map((item) => (
              <li key={item.key} className="flex items-center gap-1.5">
                <span aria-hidden className={cn("size-2 shrink-0 rounded-full", FILL[item.tone])} />
                <span className="truncate">{item.label}</span>
                <span className="font-semibold tabular-nums text-foreground">{item.count}</span>
              </li>
            ))}
          </ul>
        </Tile>
      </section>

      {needsAttention.length ? (
        <section aria-label="Needs attention" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <AlertTriangle className="size-4 text-destructive" aria-hidden /> Needs attention
          </h2>
          <ul className="mt-2 grid gap-1.5 text-sm sm:grid-cols-2">
            {needsAttention.map((course) => {
              const weakest = course.weakestChapters[0];
              return (
                <li key={course.id}>
                  <Link href={course.links.scores} className="group flex items-baseline gap-2 rounded-lg px-2 py-1 hover:bg-background/60">
                    <span className="min-w-0 truncate font-medium text-foreground group-hover:underline">{course.title}</span>
                    {weakest ? <span className="shrink-0 text-xs text-destructive">lowest chapter {weakest.average.toFixed(1)}</span> : <span className="shrink-0 text-xs text-destructive">needs work</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground" aria-label="Colour guide">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-ok" /> Good: score {thresholds.readyMinAverage}+, or {PERCENT_GOOD}%+</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-brand-yellow" /> Watch: score {thresholds.attentionBelow} to {thresholds.readyMinAverage}, or {PERCENT_WARN} to {PERCENT_GOOD - 1}%</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-destructive" /> Low: score under {thresholds.attentionBelow}, or under {PERCENT_WARN}%</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-muted-foreground/40" /> No data yet</span>
      </p>
    </div>
  );
}
