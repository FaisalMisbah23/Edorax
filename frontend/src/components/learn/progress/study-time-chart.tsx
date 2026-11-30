"use client";

import { useMemo, useState } from "react";
import { formatStudyAmount } from "@/lib/format-study-duration";
import { cn } from "@/lib/utils";
import { dateLabel, shiftDay, type StudyDay } from "./study-days";

// Bar chart of study time for a range the learner picks: a preset or their own dates.
// Short ranges show one bar per day, longer ones group days into weeks or months.

type Preset = "7d" | "30d" | "90d" | "1y";
type RangeKey = Preset | "custom";
type Bucket = { key: string; label: string; title: string; seconds: number };

const PRESETS: Array<{ key: Preset; label: string; days: number; summary: string }> = [
  { key: "7d", label: "7 days", days: 7, summary: "the last 7 days" },
  { key: "30d", label: "30 days", days: 30, summary: "the last 30 days" },
  { key: "90d", label: "3 months", days: 90, summary: "the last 3 months" },
  { key: "1y", label: "1 year", days: 365, summary: "the last year" },
];

const MAX_DAILY_BARS = 31;
const MAX_WEEKLY_DAYS = 120;

function buildBuckets(days: StudyDay[]): { unit: "day" | "week" | "month"; buckets: Bucket[] } {
  if (days.length <= MAX_DAILY_BARS) {
    const short = days.length <= 7;
    return {
      unit: "day",
      buckets: days.map((day) => ({
        key: day.day,
        label: short ? dateLabel(day.day, { weekday: "short", day: "numeric" }) : dateLabel(day.day),
        title: `${dateLabel(day.day, { weekday: "short", month: "short", day: "numeric" })}: ${formatStudyAmount(day.seconds)}`,
        seconds: day.seconds,
      })),
    };
  }

  if (days.length <= MAX_WEEKLY_DAYS) {
    // Weeks are counted back from the last day, so the newest bar is always a full 7 days.
    const buckets: Bucket[] = [];
    for (let end = days.length; end > 0; end -= 7) {
      const slice = days.slice(Math.max(0, end - 7), end);
      const seconds = slice.reduce((sum, day) => sum + day.seconds, 0);
      const first = slice[0]!.day;
      const last = slice.at(-1)!.day;
      buckets.unshift({ key: first, label: dateLabel(first), title: `${dateLabel(first)} to ${dateLabel(last)}: ${formatStudyAmount(seconds)}`, seconds });
    }
    return { unit: "week", buckets };
  }

  const byMonth = new Map<string, number>();
  for (const day of days) {
    const month = day.day.slice(0, 7);
    byMonth.set(month, (byMonth.get(month) ?? 0) + day.seconds);
  }
  return {
    unit: "month",
    buckets: [...byMonth].map(([month, seconds]) => ({
      key: month,
      label: dateLabel(`${month}-01`, { month: "short" }),
      title: `${dateLabel(`${month}-01`, { month: "long", year: "numeric" })}: ${formatStudyAmount(seconds)}`,
      seconds,
    })),
  };
}

function axisTop(maxSeconds: number) {
  if (maxSeconds > 3600) return Math.ceil(maxSeconds / 3600) * 3600;
  if (maxSeconds > 600) return Math.ceil(maxSeconds / 600) * 600;
  return Math.max(60, Math.ceil(maxSeconds / 60) * 60);
}

export function StudyTimeChart({ days }: { days: StudyDay[] }) {
  const firstDay = days[0]?.day ?? "";
  const lastDay = days.at(-1)?.day ?? "";
  const [range, setRange] = useState<RangeKey>("30d");
  const [from, setFrom] = useState(() => (lastDay ? shiftDay(lastDay, -13) : ""));
  const [to, setTo] = useState(lastDay);

  const selected = useMemo(() => {
    if (range === "custom") {
      const start = from <= to ? from : to;
      const end = from <= to ? to : from;
      return days.filter((day) => day.day >= start && day.day <= end);
    }
    const preset = PRESETS.find((item) => item.key === range)!;
    return days.slice(-preset.days);
  }, [days, range, from, to]);

  const { unit, buckets } = useMemo(() => buildBuckets(selected), [selected]);

  if (days.length === 0) return null;

  const totalSeconds = selected.reduce((sum, day) => sum + day.seconds, 0);
  const activeDays = selected.filter((day) => day.seconds > 0).length;
  const bestDay = selected.reduce<StudyDay | null>((best, day) => (day.seconds > (best?.seconds ?? 0) ? day : best), null);
  const scale = axisTop(Math.max(...buckets.map((bucket) => bucket.seconds), 0));
  const labelStep = Math.max(1, Math.ceil(buckets.length / 8));
  const showValues = buckets.length <= 14;
  const summary =
    range === "custom"
      ? selected.length > 0
        ? `${dateLabel(selected[0]!.day)} to ${dateLabel(selected.at(-1)!.day)}`
        : "this range"
      : PRESETS.find((item) => item.key === range)!.summary;

  return (
    <article className="rounded-2xl border bg-card p-5 sm:p-7" aria-labelledby="study-time-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 id="study-time-heading" className="text-lg font-semibold tracking-tight">Study time</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            How much time you studied each {unit}.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-2xl font-semibold tabular-nums">{formatStudyAmount(totalSeconds)}</p>
          <p className="text-xs text-muted-foreground">Total in {summary}</p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div role="group" aria-label="Time range" className="flex flex-wrap gap-1">
          {[...PRESETS, { key: "custom" as const, label: "Custom" }].map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={range === item.key}
              onClick={() => setRange(item.key)}
              className={cn(
                "rounded-md border px-3 py-1.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/40",
                range === item.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        {range === "custom" ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <label className="flex items-center gap-2">
              From
              <input
                type="date"
                value={from}
                min={firstDay}
                max={lastDay}
                onChange={(event) => event.target.value && setFrom(event.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            </label>
            <label className="flex items-center gap-2">
              To
              <input
                type="date"
                value={to}
                min={firstDay}
                max={lastDay}
                onChange={(event) => event.target.value && setTo(event.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            </label>
          </div>
        ) : null}
      </div>

      <div className="mt-8 grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3">
        <div className="flex h-52 flex-col justify-between pb-1 text-right text-xs tabular-nums text-muted-foreground">
          <span>{formatStudyAmount(scale)}</span>
          <span>{formatStudyAmount(scale / 2)}</span>
          <span>0m</span>
        </div>
        <div className="relative h-52 border-b border-border">
          <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border" />
          <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
          <div className="relative flex h-full items-end gap-1 px-1 sm:gap-2 sm:px-3">
            {buckets.map((bucket) => {
              const height = bucket.seconds > 0 ? Math.max(2, (bucket.seconds / scale) * 88) : 0;
              return (
                <div key={bucket.key} className="flex h-full min-w-0 flex-1 items-end justify-center" title={bucket.title}>
                  {bucket.seconds > 0 ? (
                    <div className="relative w-full max-w-10 rounded-t-md bg-primary/85 transition-colors hover:bg-primary" style={{ height: `${height}%` }}>
                      {showValues ? (
                        <span className="absolute bottom-full left-1/2 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap text-xs font-medium tabular-nums text-foreground sm:block">
                          {formatStudyAmount(bucket.seconds)}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <div className="h-1 w-full max-w-10 rounded-t-sm bg-muted" />
                  )}
                </div>
              );
            })}
          </div>
          {totalSeconds === 0 ? (
            <p className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">No study time recorded in this period</p>
          ) : null}
        </div>
      </div>
      <div className="ml-[4.25rem] flex gap-1 px-1 pt-3 sm:gap-2 sm:px-3" aria-hidden>
        {buckets.map((bucket, index) => {
          const fromEnd = buckets.length - 1 - index;
          const labelled = fromEnd % labelStep === 0;
          // Phones have room for about half the labels, so every second one shows from the sm width up.
          const everySecond = buckets.length > 4 && (fromEnd / labelStep) % 2 === 1;
          return (
            <span key={bucket.key} className="flex min-w-0 flex-1 justify-center whitespace-nowrap text-xs text-muted-foreground">
              {labelled ? <span className={cn(everySecond && "hidden sm:inline")}>{bucket.label}</span> : null}
            </span>
          );
        })}
      </div>

      <dl className="mt-6 grid grid-cols-1 gap-4 border-t pt-5 sm:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Active days</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {activeDays}
            <span className="text-xs font-normal text-muted-foreground"> / {selected.length}</span>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Average on an active day</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">{activeDays > 0 ? formatStudyAmount(Math.round(totalSeconds / activeDays)) : "0m"}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Most active day</dt>
          <dd className="mt-1 text-lg font-semibold">
            {bestDay ? `${dateLabel(bestDay.day)} · ${formatStudyAmount(bestDay.seconds)}` : "No activity yet"}
          </dd>
        </div>
      </dl>
      <p className="mt-5 text-xs text-muted-foreground">Ranges end today and go back one year at most. Time is estimated from active study sessions.</p>
    </article>
  );
}
