"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, BarChart3, Search, Star, Users } from "lucide-react";
import type { CourseOverviewRow } from "@/shared/api/teach";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Bar, percentOf, percentTone, scoreTone, toneText, type Tone } from "./courses-visuals";

// The courses table: sort by any number, filter by status, readiness or name, and drill into a
// course's learners or its scores. The weakest chapters link to the course's scores tab.

type SortKey = "title" | "enrolled" | "active" | "completions" | "certificates" | "averagePercent" | "courseScore" | "chapterScore" | "weakest";
type Readiness = CourseOverviewRow["readiness"];
type Thresholds = { attentionBelow: number; readyMinScores: number; readyMinAverage: number };

const READINESS: Record<Readiness, { label: string; className: string }> = {
  READY: { label: "Ready to market", className: "bg-ok-soft text-ok" },
  NEEDS_WORK: { label: "Needs work", className: "bg-destructive/10 text-destructive" },
  EARLY: { label: "Early scores", className: "bg-brand-yellow/25 text-foreground" },
  NOT_RATED: { label: "No scores yet", className: "bg-muted text-muted-foreground" },
};

// Desktop table columns; certificates show under Completed to keep the table one screen wide.
const TABLE_COLUMNS: SortKey[] = ["title", "enrolled", "active", "completions", "averagePercent", "courseScore", "chapterScore", "weakest"];

const COLUMNS: Array<{ key: SortKey; label: string; numeric?: boolean }> = [
  { key: "title", label: "Course" },
  { key: "enrolled", label: "Enrolled", numeric: true },
  { key: "active", label: "Active 7d", numeric: true },
  { key: "completions", label: "Completed", numeric: true },
  { key: "certificates", label: "Certificates", numeric: true },
  { key: "averagePercent", label: "Avg progress", numeric: true },
  { key: "courseScore", label: "Course score", numeric: true },
  { key: "chapterScore", label: "Chapter score", numeric: true },
  { key: "weakest", label: "Weakest chapters", numeric: true },
];

function value(row: CourseOverviewRow, key: SortKey): number | string {
  switch (key) {
    case "title":
      return row.title.toLowerCase();
    case "courseScore":
      return row.courseScore.average ?? -1;
    case "chapterScore":
      return row.chapterScore.average ?? -1;
    case "weakest":
      return row.weakestChapters[0]?.average ?? 99;
    default:
      return row[key];
  }
}

function Score({ average, count, tone }: { average: number | null; count: number; tone: Tone }) {
  if (average === null) return <span className="text-xs text-muted-foreground">None yet</span>;
  return (
    <div className="ml-auto w-24">
      <span className="inline-flex items-baseline gap-1">
        <span className={cn("font-semibold tabular-nums", toneText(tone))}>{average.toFixed(1)}</span>
        <span className="text-[11px] text-muted-foreground">/ 10 ({count})</span>
      </span>
      <Bar value={average} max={10} tone={tone} label={`Score ${average.toFixed(1)} out of 10`} className="mt-1" />
    </div>
  );
}

/** A number with a bar under it. The bar shows `part` as a share of `total`. */
function RateCell({ number, part, total, tone, label, note }: { number: React.ReactNode; part: number; total: number; tone: Tone; label: string; note?: React.ReactNode }) {
  return (
    <div className="ml-auto w-24">
      <span className="tabular-nums">{number}</span>
      <Bar value={percentOf(part, total)} tone={tone} label={label} className="mt-1" />
      {note ? <span className="mt-1 block text-[11px] text-muted-foreground">{note}</span> : null}
    </div>
  );
}

export function CoursesOverviewTable({ courses, thresholds }: { courses: CourseOverviewRow[]; thresholds: Thresholds }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [readiness, setReadiness] = useState<"all" | Readiness>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "enrolled", dir: "desc" });

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return courses
      .filter((row) => (status === "all" ? true : row.status === status))
      .filter((row) => (readiness === "all" ? true : row.readiness === readiness))
      .filter((row) => !needle || row.title.toLowerCase().includes(needle))
      .sort((a, b) => {
        const left = value(a, sort.key);
        const right = value(b, sort.key);
        const order = typeof left === "string" && typeof right === "string" ? left.localeCompare(right) : Number(left) - Number(right);
        return (sort.dir === "asc" ? order : -order) || a.title.localeCompare(b.title);
      });
  }, [courses, query, status, readiness, sort]);

  const statuses = [...new Set(courses.map((row) => row.status))];
  const toggle = (key: SortKey) =>
    setSort((current) => (current.key === key ? { key, dir: current.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "title" || key === "weakest" ? "asc" : "desc" }));

  return (
    <section aria-label="Courses" className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Search courses</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search courses" className="h-10 pl-9 text-base sm:text-sm" />
        </label>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)} className="h-10 rounded-lg border bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring sm:w-40">
            <option value="all">Any status</option>
            {statuses.map((item) => (
              <option key={item} value={item}>
                {item.charAt(0) + item.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
          <select aria-label="Readiness" value={readiness} onChange={(event) => setReadiness(event.target.value as typeof readiness)} className="h-10 rounded-lg border bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring sm:w-44">
            <option value="all">Any readiness</option>
            {(Object.keys(READINESS) as Readiness[]).map((key) => (
              <option key={key} value={key}>
                {READINESS[key].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Phones: cards with a sort picker. */}
      <div className="flex items-center gap-2 lg:hidden">
        <label className="flex flex-1 items-center gap-1.5 text-xs text-muted-foreground">
          Sort
          <select
            aria-label="Sort courses"
            value={sort.key}
            onChange={(event) => toggle(event.target.value as SortKey)}
            className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-2.5 text-sm text-foreground outline-none"
          >
            {COLUMNS.map((column) => (
              <option key={column.key} value={column.key}>
                {column.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setSort((current) => ({ ...current, dir: current.dir === "asc" ? "desc" : "asc" }))}
          aria-label={sort.dir === "asc" ? "Low to high, switch to high to low" : "High to low, switch to low to high"}
          className="grid size-10 place-items-center rounded-lg border bg-background"
        >
          {sort.dir === "asc" ? <ArrowUp className="size-4" aria-hidden /> : <ArrowDown className="size-4" aria-hidden />}
        </button>
      </div>

      <p className="text-xs text-muted-foreground">
        {visible.length} of {courses.length} courses
      </p>

      <div className="hidden overflow-x-auto rounded-2xl border bg-card lg:block">
        <table className="w-full min-w-[54rem] text-sm">
          <thead>
            <tr className="border-b bg-muted/25 text-left text-[11px] font-medium text-muted-foreground">
              {COLUMNS.filter((column) => TABLE_COLUMNS.includes(column.key)).map((column) => {
                const active = sort.key === column.key;
                const Icon = active ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <th key={column.key} scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-2 py-2.5 first:pl-4", column.numeric && column.key !== "weakest" && "text-right", column.key === "weakest" && "w-[15rem]")}>
                    <button type="button" onClick={() => toggle(column.key)} className={cn("inline-flex items-center gap-1 rounded hover:text-foreground", active && "text-foreground")}>
                      {column.label}
                      <Icon className="size-3" aria-hidden />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y">
            {visible.map((row) => (
              <tr key={row.id} className="align-top hover:bg-muted/20">
                <td className="max-w-[15rem] py-3 pl-4 pr-2">
                  <p className="truncate font-semibold text-foreground">{row.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", READINESS[row.readiness].className)}>{READINESS[row.readiness].label}</span>
                    {row.status !== "PUBLISHED" ? <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{row.status.toLowerCase()}</span> : null}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Link href={row.links.learners} className="inline-flex h-7 items-center gap-1 rounded-md border bg-background px-2 text-xs font-medium hover:bg-muted/50">
                      <Users className="size-3.5" aria-hidden /> Learners
                    </Link>
                    <Link href={row.links.scores} className="inline-flex h-7 items-center gap-1 rounded-md border bg-background px-2 text-xs font-medium hover:bg-muted/50">
                      <Star className="size-3.5" aria-hidden /> Scores
                    </Link>
                    <Link href={row.links.reports} className="inline-flex h-7 items-center gap-1 rounded-md border bg-background px-2 text-xs font-medium hover:bg-muted/50">
                      <BarChart3 className="size-3.5" aria-hidden /> Reports
                    </Link>
                  </div>
                </td>
                <td className="px-2 py-3 text-right tabular-nums">{row.enrolled}</td>
                <td className="px-2 py-3 text-right">
                  <RateCell number={row.active} part={row.active} total={row.enrolled} tone={row.enrolled ? "neutral" : "none"} label={`${row.active} of ${row.enrolled} learners active in 7 days`} />
                </td>
                <td className="px-2 py-3 text-right">
                  <RateCell
                    number={row.completions}
                    part={row.completions}
                    total={row.enrolled}
                    tone={percentTone(percentOf(row.completions, row.enrolled), row.enrolled > 0)}
                    label={`${row.completions} of ${row.enrolled} learners completed`}
                    note={`${row.certificates} ${row.certificates === 1 ? "certificate" : "certificates"}`}
                  />
                </td>
                <td className="px-2 py-3 text-right">
                  <RateCell number={`${row.averagePercent}%`} part={row.averagePercent} total={100} tone={percentTone(row.averagePercent, row.enrolled > 0)} label={`Average progress ${row.averagePercent} percent`} />
                </td>
                <td className="px-2 py-3 text-right">
                  <Score {...row.courseScore} tone={scoreTone(row.courseScore.average, thresholds)} />
                </td>
                <td className="px-2 py-3 text-right">
                  <Score {...row.chapterScore} tone={scoreTone(row.chapterScore.average, thresholds)} />
                </td>
                <td className="w-[15rem] max-w-[15rem] py-3 pl-2 pr-4">
                  <WeakChapters row={row} thresholds={thresholds} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-2 lg:hidden">
        {visible.map((row) => (
          <li key={row.id} className="rounded-xl border bg-card p-4">
            <p className="font-semibold text-foreground">{row.title}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", READINESS[row.readiness].className)}>{READINESS[row.readiness].label}</span>
              {row.status !== "PUBLISHED" ? <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{row.status.toLowerCase()}</span> : null}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
              {[
                { label: "Enrolled", text: String(row.enrolled), bar: null },
                { label: "Active 7d", text: String(row.active), bar: { value: percentOf(row.active, row.enrolled), tone: (row.enrolled ? "neutral" : "none") as Tone } },
                { label: "Completed", text: `${row.completions} · ${row.certificates} cert.`, bar: { value: percentOf(row.completions, row.enrolled), tone: percentTone(percentOf(row.completions, row.enrolled), row.enrolled > 0) } },
                { label: "Progress", text: `${row.averagePercent}%`, bar: { value: row.averagePercent, tone: percentTone(row.averagePercent, row.enrolled > 0) } },
                { label: "Course score", text: row.courseScore.average === null ? "None yet" : `${row.courseScore.average.toFixed(1)} / 10 (${row.courseScore.count})`, bar: row.courseScore.average === null ? null : { value: row.courseScore.average * 10, tone: scoreTone(row.courseScore.average, thresholds) } },
                { label: "Chapter score", text: row.chapterScore.average === null ? "None yet" : `${row.chapterScore.average.toFixed(1)} / 10 (${row.chapterScore.count})`, bar: row.chapterScore.average === null ? null : { value: row.chapterScore.average * 10, tone: scoreTone(row.chapterScore.average, thresholds) } },
              ].map(({ label, text, bar }) => (
                <div key={label} className="rounded-lg bg-muted/40 px-2 py-1.5">
                  <dt className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
                  <dd className="font-semibold tabular-nums">{text}</dd>
                  {bar ? <Bar value={bar.value} tone={bar.tone} label={`${label}: ${text}`} className="mt-1" /> : null}
                </div>
              ))}
            </dl>
            <div className="mt-3">
              <WeakChapters row={row} thresholds={thresholds} />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Link href={row.links.learners} className="inline-flex h-9 items-center gap-1 rounded-lg border bg-background px-3 text-xs font-medium">
                <Users className="size-3.5" aria-hidden /> Learners
              </Link>
              <Link href={row.links.scores} className="inline-flex h-9 items-center gap-1 rounded-lg border bg-background px-3 text-xs font-medium">
                <Star className="size-3.5" aria-hidden /> Scores
              </Link>
              <Link href={row.links.reports} className="inline-flex h-9 items-center gap-1 rounded-lg border bg-background px-3 text-xs font-medium">
                <BarChart3 className="size-3.5" aria-hidden /> Reports
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {visible.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No courses match.</p> : null}
    </section>
  );
}

function WeakChapters({ row, thresholds }: { row: CourseOverviewRow; thresholds: Thresholds }) {
  if (row.weakestChapters.length === 0) return <span className="text-xs text-muted-foreground">No chapter scores yet</span>;
  return (
    <ul className="space-y-1">
      {row.weakestChapters.map((chapter) => (
        <li key={chapter.chapterId}>
          <Link href={`${row.links.scores}#chapter-${chapter.chapterId}`} className="group flex items-baseline gap-2 text-xs">
            <span className={cn("shrink-0 rounded px-1.5 py-0.5 font-semibold tabular-nums", chapter.average < thresholds.attentionBelow ? "bg-destructive/10 text-destructive" : chapter.average >= thresholds.readyMinAverage ? "bg-ok-soft text-ok" : "bg-brand-yellow/25 text-foreground")}>
              {chapter.average.toFixed(1)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-foreground group-hover:underline">{chapter.title}</span>
              <Bar value={chapter.average} max={10} tone={scoreTone(chapter.average, thresholds)} label={`${chapter.title}, ${chapter.average.toFixed(1)} out of 10`} className="mt-0.5 h-1" />
            </span>
            <span className="shrink-0 text-muted-foreground">({chapter.count})</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
