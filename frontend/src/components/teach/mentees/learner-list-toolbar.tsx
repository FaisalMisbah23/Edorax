"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Loader2, Search, X } from "lucide-react";
import {
  MENTEE_LIST_ACTIVITY,
  MENTEE_LIST_ACTIVITY_LABELS,
  MENTEE_LIST_ATTENTION,
  MENTEE_LIST_ATTENTION_LABELS,
  MENTEE_LIST_PAGE_SIZES,
  MENTEE_LIST_SORTS,
  MENTEE_LIST_SORT_LABELS,
  MENTEE_LIST_STATUS,
  MENTEE_LIST_STATUS_LABELS,
  type MenteeListPage,
} from "@/shared/api/teach";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { listHref, type ListParams } from "./list-href";

// Search, filters and sort for the learner list. Every change is a new address; the server
// filters, sorts and pages, so the list stays quick with hundreds of learners.

const selectClass =
  "h-10 w-full min-w-0 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

export function LearnerListToolbar({
  basePath,
  params,
  facets,
  courses,
}: {
  basePath: string;
  params: ListParams;
  facets: MenteeListPage["facets"];
  /** Course filter choices; leave out on a single course's page. */
  courses?: Array<{ id: string; title: string }>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(params.q ?? "");
  const lastPushed = useRef(params.q ?? "");
  const chipsRef = useRef<HTMLDivElement>(null);

  // On a phone the chips scroll sideways: keep the chosen one in view.
  useEffect(() => {
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>('[aria-current="true"]');
    // Scroll the row only, never the page.
    if (row && chip) row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
  }, [params.activity]);

  const go = (change: Partial<ListParams>) => startTransition(() => router.push(listHref(basePath, params, change), { scroll: false }));

  // Search as you type, a moment after the last key.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === lastPushed.current) return;
    const timer = setTimeout(() => {
      lastPushed.current = trimmed;
      startTransition(() => router.replace(listHref(basePath, params, { q: trimmed || undefined }), { scroll: false }));
    }, 350);
    return () => clearTimeout(timer);
  }, [query, basePath, params, router]);

  const filtered = Boolean(params.q || params.status || params.activity || params.attention);

  return (
    <div className="space-y-3" aria-busy={pending}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Search learners by name or email</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name or email"
            className="h-10 pl-9 pr-9 text-base sm:text-sm"
          />
          {pending ? <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden /> : null}
        </label>
        {courses && courses.length > 1 ? (
          <select aria-label="Course" value={params.courseId ?? ""} onChange={(event) => go({ courseId: event.target.value || null })} className={cn(selectClass, "sm:w-64")}>
            <option value="">All courses</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      <div ref={chipsRef} className="flex gap-1.5 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0" role="group" aria-label="Activity">
        <ActivityChip href={listHref(basePath, params, { activity: undefined })} active={!params.activity} label="Any activity" />
        {MENTEE_LIST_ACTIVITY.map((activity) => (
          <ActivityChip
            key={activity}
            href={listHref(basePath, params, { activity })}
            active={params.activity === activity}
            label={MENTEE_LIST_ACTIVITY_LABELS[activity]}
            count={facets.activity[activity]}
          />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
        <select aria-label="Enrollment status" value={params.status ?? ""} onChange={(event) => go({ status: (event.target.value || undefined) as ListParams["status"] })} className={cn(selectClass, "md:w-44")}>
          <option value="">Any status</option>
          {MENTEE_LIST_STATUS.map((status) => (
            <option key={status} value={status}>
              {MENTEE_LIST_STATUS_LABELS[status]} ({facets.status[status]})
            </option>
          ))}
        </select>
        <select aria-label="Needs attention" value={params.attention ?? ""} onChange={(event) => go({ attention: (event.target.value || undefined) as ListParams["attention"] })} className={cn(selectClass, "md:w-52")}>
          <option value="">Any attention</option>
          {MENTEE_LIST_ATTENTION.map((attention) => (
            <option key={attention} value={attention}>
              {MENTEE_LIST_ATTENTION_LABELS[attention]} ({facets.attention[attention]})
            </option>
          ))}
        </select>
        <div className="col-span-2 flex items-center gap-2 md:ml-auto">
          <label className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground md:flex-none">
            Sort
            <select aria-label="Sort by" value={params.sort} onChange={(event) => go({ sort: event.target.value as ListParams["sort"] })} className={cn(selectClass, "md:w-48")}>
              {MENTEE_LIST_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {MENTEE_LIST_SORT_LABELS[sort]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => go({ dir: params.dir === "asc" ? "desc" : "asc", sort: params.sort })}
            aria-label={params.dir === "asc" ? "Sorted low to high, switch to high to low" : "Sorted high to low, switch to low to high"}
            title={params.dir === "asc" ? "Low to high" : "High to low"}
            className="grid size-10 shrink-0 place-items-center rounded-lg border bg-background text-foreground outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            {params.dir === "asc" ? <ArrowUpNarrowWide className="size-4" aria-hidden /> : <ArrowDownWideNarrow className="size-4" aria-hidden />}
          </button>
          <select aria-label="Learners per page" value={params.pageSize} onChange={(event) => go({ pageSize: Number(event.target.value) })} className={cn(selectClass, "w-28 shrink-0")}>
            {MENTEE_LIST_PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered ? (
        <Link
          href={listHref(basePath, { ...params, q: undefined, status: undefined, activity: undefined, attention: undefined }, { page: 1 })}
          onClick={() => setQuery("")}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
        >
          <X className="size-3.5" aria-hidden /> Clear filters
        </Link>
      ) : null}
    </div>
  );
}

function ActivityChip({ href, active, label, count }: { href: string; active: boolean; label: string; count?: number }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        active ? "border-primary bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-muted/50",
      )}
    >
      {label}
      {count !== undefined ? <span className={cn("text-xs tabular-nums", active ? "opacity-80" : "text-muted-foreground")}>{count}</span> : null}
    </Link>
  );
}
