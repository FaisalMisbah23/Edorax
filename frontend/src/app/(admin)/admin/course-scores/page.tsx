import Link from "next/link";
import type { CourseReadiness, CourseScoreRanking, CourseScoreRankingRow } from "@/shared/api/course-scores";
import { serverApiFetch } from "@/lib/api-server";
import { requireRole } from "@/server/auth/guards";
import { cn } from "@/lib/utils";
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminTable,
  AdminTableBody,
  AdminTableCell,
  AdminTableHead,
  AdminTableHeaderCell,
  AdminTableRow,
} from "@/components/admin/admin-ui";
import { AdminCoursesTabs } from "@/components/admin/courses-tabs";

// Internal ranking of courses by the required 1 to 10 score learners give after their first
// chapters. Never shown to learners or mentors. Courses nobody has scored are listed on purpose,
// so the team can see which courses have never been ranked.

type SortKey = "average" | "count" | "title" | "eligible" | "latest";
type SearchParams = { sort?: string; dir?: string; show?: string };

const SORTS: SortKey[] = ["average", "count", "title", "eligible", "latest"];
const FILTERS = [
  { key: "all", label: "All courses" },
  { key: "unrated", label: "Not rated yet" },
  { key: "ready", label: "Ready to market" },
  { key: "published", label: "Published only" },
] as const;

const READINESS: Record<CourseReadiness, { label: string; className: string }> = {
  NOT_RATED: { label: "Not rated yet", className: "border-brand-yellow bg-brand-yellow/20 text-foreground" },
  EARLY: { label: "Early signal", className: "border-border bg-muted text-muted-foreground" },
  READY: { label: "Ready to market", className: "border-transparent bg-ok-soft text-ok" },
  NEEDS_WORK: { label: "Needs work", className: "border-transparent bg-amber-500/15 text-amber-800 dark:text-amber-200" },
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function compare(a: CourseScoreRankingRow, b: CourseScoreRankingRow, key: SortKey, dir: 1 | -1): number {
  // A course nobody has scored sorts after every scored one, whichever way the column runs.
  if (key === "average" || key === "latest") {
    const av = key === "average" ? a.average : a.latestAt;
    const bv = key === "average" ? b.average : b.latestAt;
    if (av === null && bv === null) return a.title.localeCompare(b.title);
    if (av === null) return 1;
    if (bv === null) return -1;
    return av < bv ? -dir : av > bv ? dir : a.title.localeCompare(b.title);
  }
  if (key === "title") return a.title.localeCompare(b.title) * dir;
  const av = key === "count" ? a.scoreCount : a.eligible;
  const bv = key === "count" ? b.scoreCount : b.eligible;
  return av === bv ? a.title.localeCompare(b.title) : (av - bv) * dir;
}

function Distribution({ bins }: { bins: number[] }) {
  const max = Math.max(1, ...bins);
  const label = bins.map((n, index) => `${index + 1}: ${n}`).join(", ");
  return (
    <div role="img" aria-label={`Scores 1 to 10, ${label}`} className="flex h-9 items-end gap-[3px]">
      {bins.map((n, index) => (
        <div key={index} className="flex h-full w-3 flex-col justify-end" title={`${index + 1}: ${n}`}>
          <div
            className={cn("w-full rounded-sm", n === 0 ? "bg-muted" : "bg-primary")}
            style={{ height: n === 0 ? "2px" : `${Math.max(12, Math.round((n / max) * 100))}%` }}
          />
        </div>
      ))}
    </div>
  );
}

export default async function AdminCourseScoresPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRole("ADMIN");
  const sp = await searchParams;
  const ranking = await serverApiFetch<CourseScoreRanking>("/api/v1/admin/course-scores");
  const { thresholds, summary } = ranking;

  const sort: SortKey = SORTS.includes(sp.sort as SortKey) ? (sp.sort as SortKey) : "average";
  const dir: 1 | -1 = sp.dir === "asc" ? 1 : sp.dir === "desc" ? -1 : sort === "title" ? 1 : -1;
  const show = FILTERS.some((f) => f.key === sp.show) ? sp.show! : "all";

  const filtered = ranking.rows.filter((row) => {
    if (show === "unrated") return row.scoreCount === 0;
    if (show === "ready") return row.readiness === "READY";
    if (show === "published") return row.status === "PUBLISHED";
    return true;
  });
  const rows = [...filtered].sort((a, b) => compare(a, b, sort, dir));

  const hrefFor = (next: { sort?: SortKey; dir?: "asc" | "desc"; show?: string }) => {
    const params = new URLSearchParams();
    const nextShow = next.show ?? show;
    if (nextShow !== "all") params.set("show", nextShow);
    params.set("sort", next.sort ?? sort);
    params.set("dir", next.dir ?? (dir === 1 ? "asc" : "desc"));
    return `/admin/course-scores?${params}`;
  };
  const sortHref = (key: SortKey) =>
    hrefFor({ sort: key, dir: key === sort ? (dir === 1 ? "desc" : "asc") : key === "title" ? "asc" : "desc" });
  const arrow = (key: SortKey) => (key === sort ? (dir === 1 ? " ↑" : " ↓") : "");
  const ariaSort = (key: SortKey) => (key === sort ? (dir === 1 ? "ascending" : "descending") : "none");

  const SortHead = ({ k, children, align }: { k: SortKey; children: string; align?: "right" }) => (
    <AdminTableHeaderCell align={align} className="whitespace-nowrap">
      <Link href={sortHref(k)} aria-label={`Sort by ${children}, now ${ariaSort(k)}`} className="hover:text-foreground">
        {children}
        {arrow(k)}
      </Link>
    </AdminTableHeaderCell>
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Catalog & sales"
        title="Course scores"
        description={`Learners score a course from 1 to 10 after their first chapters, then every 2 chapters. Open a course to see each chapter and what learners wrote. A course is ready to market at ${thresholds.minScores} or more scores with an average of ${thresholds.minAverage.toFixed(1)} or higher. Only admins see this page.`}
      />

      <AdminCoursesTabs active="reports" />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Courses", value: summary.courses },
          { label: "Rated", value: summary.rated },
          { label: "Not rated yet", value: summary.notRated },
          { label: "Ready to market", value: summary.ready },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-border bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-foreground">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <nav aria-label="Filter courses" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={hrefFor({ show: f.key })}
            aria-current={f.key === show ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium sm:h-9 sm:min-h-0",
              f.key === show ? "border-primary bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-muted/50",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <AdminEmptyState
          title="No courses match"
          description={show === "ready" ? "No course has reached the ready to market bar yet." : "Try a different filter."}
        />
      ) : (
        <AdminTable minWidth="940px">
          <AdminTableHead>
            <tr>
              <SortHead k="title">Course</SortHead>
              <SortHead k="average" align="right">Average</SortHead>
              <SortHead k="count" align="right">Scores</SortHead>
              <AdminTableHeaderCell>Spread 1 to 10</AdminTableHeaderCell>
              <SortHead k="eligible" align="right">Could score</SortHead>
              <AdminTableHeaderCell>Signal</AdminTableHeaderCell>
              <SortHead k="latest">Latest</SortHead>
            </tr>
          </AdminTableHead>
          <AdminTableBody>
            {rows.map((row) => {
              const readiness = READINESS[row.readiness];
              return (
                <AdminTableRow key={row.courseId}>
                  <AdminTableCell>
                    <Link href={`/admin/courses/${row.courseId}/reports`} className="block truncate font-medium hover:text-primary hover:underline">
                      {row.title}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">
                      {row.instructorLabel} &middot; {row.status.toLowerCase()}
                    </p>
                  </AdminTableCell>
                  <AdminTableCell align="right" className="tabular-nums">
                    {row.average === null ? <span className="text-muted-foreground">&ndash;</span> : <span className="text-base font-semibold">{row.average.toFixed(1)}</span>}
                  </AdminTableCell>
                  <AdminTableCell align="right" className="tabular-nums">
                    {row.scoreCount}
                    {row.scoreCount > 0 && row.scoreCount < thresholds.minScores ? (
                      <span className="block text-[11px] text-muted-foreground">of {thresholds.minScores} needed</span>
                    ) : null}
                  </AdminTableCell>
                  <AdminTableCell>{row.scoreCount > 0 ? <Distribution bins={row.distribution} /> : <span className="text-xs text-muted-foreground">No scores</span>}</AdminTableCell>
                  <AdminTableCell align="right" className="tabular-nums text-muted-foreground" >
                    {row.eligible}
                    <span className="block text-[11px]">of {row.enrolled} enrolled</span>
                  </AdminTableCell>
                  <AdminTableCell>
                    <span className={cn("inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold", readiness.className)}>
                      {readiness.label}
                    </span>
                  </AdminTableCell>
                  <AdminTableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {row.latestAt ? dateFormat.format(new Date(row.latestAt)) : "Never"}
                  </AdminTableCell>
                </AdminTableRow>
              );
            })}
          </AdminTableBody>
        </AdminTable>
      )}
    </div>
  );
}
