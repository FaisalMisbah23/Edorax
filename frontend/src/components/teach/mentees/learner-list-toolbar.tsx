"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Loader2, Search, SlidersHorizontal, X } from "lucide-react";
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

// Four clean status tabs, one pixel-aligned search/sort bar, and an optional advanced Filters panel.

const selectClass =
  "h-9 w-full min-w-0 rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none transition-colors hover:bg-muted/40 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35";

type PresetKey = "all" | "attention" | "inactive7" | "completed" | "custom";

function activePreset(params: ListParams): PresetKey {
  if (!params.status && !params.activity && !params.attention) return "all";
  if (params.attention === "any" && !params.status && !params.activity) return "attention";
  if (params.activity === "inactive7" && !params.status && !params.attention) return "inactive7";
  if (params.status === "COMPLETED" && !params.activity && !params.attention) return "completed";
  return "custom";
}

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

  const preset = activePreset(params);
  const hasAdvancedFilter = preset === "custom";
  const [showMore, setShowMore] = useState(hasAdvancedFilter);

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

  const tabs: Array<{ key: PresetKey; label: string; count?: number; href: string }> = [
    {
      key: "all",
      label: "All",
      href: listHref(basePath, params, { status: undefined, activity: undefined, attention: undefined }),
    },
    {
      key: "attention",
      label: "Needs attention",
      count: facets.attention.any,
      href: listHref(basePath, params, { attention: "any", status: undefined, activity: undefined }),
    },
    {
      key: "inactive7",
      label: "Inactive 7d+",
      count: facets.activity.inactive7,
      href: listHref(basePath, params, { activity: "inactive7", status: undefined, attention: undefined }),
    },
    {
      key: "completed",
      label: "Completed",
      count: facets.status.COMPLETED,
      href: listHref(basePath, params, { status: "COMPLETED", activity: undefined, attention: undefined }),
    },
  ];

  return (
    <div className="space-y-3" aria-busy={pending}>
      {/* Four plain tabs without scrollbar overflow artifacts */}
      <nav aria-label="Learner status" className="flex flex-wrap items-center gap-1 border-b border-border">
        {tabs.map((tab) => {
          const isActive = preset === tab.key;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              scroll={false}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative inline-flex h-10 shrink-0 items-center gap-2 px-3 text-sm font-medium transition-colors outline-none focus-visible:text-primary",
                isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                    isActive ? "bg-secondary text-primary" : "bg-muted/70 text-muted-foreground",
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
              {isActive ? <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" aria-hidden /> : null}
            </Link>
          );
        })}
      </nav>

      {/* Single pixel-aligned search + sort + filter bar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Search learners by name or email</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name or email"
            className="h-9 bg-card pl-9 pr-9 text-sm"
          />
          {pending ? <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden /> : null}
        </label>

        <div className="flex flex-wrap items-center gap-2">
          {courses && courses.length > 1 ? (
            <select aria-label="Course" value={params.courseId ?? ""} onChange={(event) => go({ courseId: event.target.value || null })} className={cn(selectClass, "w-auto min-w-44")}>
              <option value="">All courses</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </select>
          ) : null}

          <select aria-label="Sort by" value={params.sort} onChange={(event) => go({ sort: event.target.value as ListParams["sort"] })} className={cn(selectClass, "w-auto min-w-44")}>
            {MENTEE_LIST_SORTS.map((sort) => (
              <option key={sort} value={sort}>
                Sort: {MENTEE_LIST_SORT_LABELS[sort]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowMore((open) => !open)}
            aria-expanded={showMore}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/35",
              showMore || hasAdvancedFilter
                ? "border-primary bg-secondary text-primary"
                : "border-border bg-card text-foreground hover:bg-muted/40",
            )}
          >
            <SlidersHorizontal className="size-3.5" aria-hidden />
            Filters
            {hasAdvancedFilter ? <span className="size-1.5 rounded-full bg-primary" aria-hidden /> : null}
          </button>

          {filtered ? (
            <Link
              href={listHref(basePath, { ...params, q: undefined, status: undefined, activity: undefined, attention: undefined }, { page: 1 })}
              onClick={() => setQuery("")}
              className="inline-flex h-9 items-center gap-1 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden /> Reset
            </Link>
          ) : null}
        </div>
      </div>

      {/* Optional advanced filters panel (hidden by default) */}
      {showMore ? (
        <div className="grid grid-cols-2 gap-2 rounded-xl border bg-card p-3 md:flex md:flex-wrap md:items-center">
          <select aria-label="Activity window" value={params.activity ?? ""} onChange={(event) => go({ activity: (event.target.value || undefined) as ListParams["activity"] })} className={cn(selectClass, "md:w-44")}>
            <option value="">Any activity</option>
            {MENTEE_LIST_ACTIVITY.map((activity) => (
              <option key={activity} value={activity}>
                {MENTEE_LIST_ACTIVITY_LABELS[activity]} ({facets.activity[activity]})
              </option>
            ))}
          </select>

          <select aria-label="Enrollment status" value={params.status ?? ""} onChange={(event) => go({ status: (event.target.value || undefined) as ListParams["status"] })} className={cn(selectClass, "md:w-44")}>
            <option value="">Any status</option>
            {MENTEE_LIST_STATUS.map((status) => (
              <option key={status} value={status}>
                {MENTEE_LIST_STATUS_LABELS[status]} ({facets.status[status]})
              </option>
            ))}
          </select>

          <select aria-label="Attention reason" value={params.attention ?? ""} onChange={(event) => go({ attention: (event.target.value || undefined) as ListParams["attention"] })} className={cn(selectClass, "md:w-48")}>
            <option value="">Any attention</option>
            {MENTEE_LIST_ATTENTION.map((attention) => (
              <option key={attention} value={attention}>
                {MENTEE_LIST_ATTENTION_LABELS[attention]} ({facets.attention[attention]})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => go({ dir: params.dir === "asc" ? "desc" : "asc", sort: params.sort })}
            aria-label={params.dir === "asc" ? "Sorted low to high, switch to high to low" : "Sorted high to low, switch to low to high"}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/35"
          >
            {params.dir === "asc" ? <ArrowUpNarrowWide className="size-4" aria-hidden /> : <ArrowDownWideNarrow className="size-4" aria-hidden />}
            {params.dir === "asc" ? "Low to high" : "High to low"}
          </button>

          <select aria-label="Learners per page" value={params.pageSize} onChange={(event) => go({ pageSize: Number(event.target.value) })} className={cn(selectClass, "md:ml-auto md:w-28")}>
            {MENTEE_LIST_PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </div>
  );
}
