"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, MessageSquareText, Search, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount, ReviewerRow, type CourseReviewItem } from "@/components/learn/course-reviews-parts";
import { loadCourseReviewsAction } from "@/server/actions/course-rating";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 350;

type Summary = { average: number | null; count: number; distribution: Array<{ stars: number; count: number }>; written: number };

function DialogSkeleton() {
  return (
    <ul className="divide-y" aria-hidden>
      {[0, 1, 2].map((key) => (
        <li key={key} className="space-y-3 py-6 first:pt-0">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-36" />
            </div>
          </div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </li>
      ))}
    </ul>
  );
}

function DialogBody({ courseSlug, onClose }: { courseSlug: string; onClose: () => void }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [items, setItems] = useState<CourseReviewItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [stars, setStars] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  // First page, again whenever the star filter or the search text changes.
  useEffect(() => {
    const id = ++latest.current;
    setLoading(true);
    setError(null);
    setMoreError(null);
    void loadCourseReviewsAction({ courseSlug, page: 1, pageSize: PAGE_SIZE, stars, q: search }).then((res) => {
      if (id !== latest.current) return; // a newer filter already took over
      if (res.ok) {
        setSummary({ average: res.data.average, count: res.data.count, distribution: res.data.distribution, written: res.data.written });
        setItems(res.data.items);
        setTotal(res.data.total);
        setPage(1);
      } else {
        setError(res.error);
      }
      setLoading(false);
    });
  }, [courseSlug, stars, search, reloadKey]);

  async function loadMore() {
    const id = latest.current;
    setLoadingMore(true);
    setMoreError(null);
    const res = await loadCourseReviewsAction({ courseSlug, page: page + 1, pageSize: PAGE_SIZE, stars, q: search });
    if (id !== latest.current) return;
    if (res.ok) {
      setTotal(res.data.total);
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...res.data.items.filter((item) => !seen.has(item.id))];
      });
      setPage(res.data.page);
    } else {
      setMoreError(res.error);
    }
    setLoadingMore(false);
  }

  const filtered = stars !== null || search.length > 0;
  const hasMore = total > page * PAGE_SIZE;
  const average = summary?.average ?? 0;

  function clearFilters() {
    setStars(null);
    setQuery("");
    setSearch("");
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-7 sm:py-4">
        <h2 id="course-reviews-title" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-lg font-semibold tracking-tight sm:text-xl">
          <Star className="size-5 shrink-0 fill-amber-500 text-amber-500" aria-hidden />
          {summary ? (
            <>
              <span>{average.toFixed(1)} course rating</span>
              <span className="text-muted-foreground" aria-hidden>•</span>
              <span>
                {formatCount(summary.count)} rating{summary.count === 1 ? "" : "s"}
              </span>
            </>
          ) : (
            <span>Course reviews</span>
          )}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reviews"
          className="grid size-9 shrink-0 place-items-center rounded-[8px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-yellow"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-6 p-4 sm:p-7 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
          <aside className="space-y-5 lg:sticky lg:top-0 lg:self-start">
            {summary ? (
              <ul className="space-y-1" aria-label="Filter by star rating">
                {summary.distribution.map((row) => {
                  const percent = summary.count > 0 ? Math.round((row.count / summary.count) * 100) : 0;
                  const active = stars === row.stars;
                  return (
                    <li key={row.stars}>
                      <button
                        type="button"
                        onClick={() => setStars(active ? null : row.stars)}
                        aria-pressed={active}
                        disabled={row.count === 0 && !active}
                        title={`${row.count} rating${row.count === 1 ? "" : "s"}`}
                        className={cn(
                          "grid w-full grid-cols-[minmax(0,1fr)_auto_2.5rem] items-center gap-3 rounded-[8px] px-2 py-1.5 text-xs tabular-nums transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand-yellow disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent",
                          active && "bg-muted font-semibold",
                        )}
                      >
                        <span className="h-2 overflow-hidden rounded-full bg-foreground/10">
                          <span className="block h-full rounded-full bg-amber-500" style={{ width: `${percent}%` }} />
                        </span>
                        <span className="flex items-center gap-0.5" aria-hidden>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star key={n} className={cn("size-3", n <= row.stars ? "fill-amber-500 text-amber-500" : "text-amber-500/50")} />
                          ))}
                        </span>
                        <span className="text-right text-primary underline-offset-2">{percent}%</span>
                        <span className="sr-only">{row.stars} stars</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search reviews"
                aria-label="Search reviews"
                maxLength={100}
                className="h-10 pl-9 text-sm"
              />
            </div>

            {filtered ? (
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="rounded-[10px]">
                Clear filters
              </Button>
            ) : null}
          </aside>

          <div className="min-w-0" aria-live="polite" aria-busy={loading || loadingMore}>
            {filtered && !loading && !error ? (
              <p className="mb-4 text-sm text-muted-foreground">
                {total} review{total === 1 ? "" : "s"}
                {stars !== null ? ` with ${stars} star${stars === 1 ? "" : "s"}` : ""}
                {search ? ` matching “${search}”` : ""}
              </p>
            ) : null}

            {loading ? (
              <DialogSkeleton />
            ) : error ? (
              <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/20 px-5 py-10 text-center">
                <AlertCircle className="size-6 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">{error}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => setReloadKey((key) => key + 1)} className="rounded-[10px]">
                  Try again
                </Button>
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/20 px-5 py-10 text-center">
                <MessageSquareText className="size-6 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">
                  {filtered ? "No reviews match these filters." : "No written reviews yet."}
                </p>
                {filtered ? (
                  <Button type="button" variant="outline" size="sm" onClick={clearFilters} className="rounded-[10px]">
                    Clear filters
                  </Button>
                ) : null}
              </div>
            ) : (
              <>
                <ul className="divide-y">
                  {items.map((item) => (
                    <li key={item.id} className="py-6 first:pt-0">
                      <ReviewerRow item={item} />
                      <p className="mt-3 whitespace-pre-line break-words text-sm leading-6 text-foreground/80">{item.review}</p>
                    </li>
                  ))}
                </ul>
                {loadingMore ? <DialogSkeleton /> : null}
                {hasMore || moreError ? (
                  <div className="mt-2 flex flex-col items-center gap-2 border-t pt-5">
                    {moreError ? (
                      <p role="alert" className="text-sm text-destructive">
                        {moreError}
                      </p>
                    ) : null}
                    <Button type="button" variant="outline" size="sm" onClick={() => void loadMore()} disabled={loadingMore} className="gap-1.5 rounded-[10px]">
                      {loadingMore ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                      {loadingMore ? "Loading…" : moreError ? "Try again" : "Show more reviews"}
                    </Button>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      Showing {items.length} of {total}
                    </p>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Udemy-style pop-up: star breakdown (click to filter), search box and every written review, paged from the API. */
export function CourseReviewsDialog({ open, onClose, courseSlug }: { open: boolean; onClose: () => void; courseSlug: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    const previousOverflow = document.body.style.overflow;
    if (open) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), a[href]");
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      aria-labelledby="course-reviews-title"
      className="fixed inset-0 z-50 m-auto h-[min(100dvh-1rem,50rem)] w-[calc(100%-1rem)] max-w-5xl overflow-hidden rounded-[18px] border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-foreground/40 backdrop:backdrop-blur-[2px] sm:w-[calc(100%-2rem)] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-200"
    >
      {open ? <DialogBody courseSlug={courseSlug} onClose={onClose} /> : null}
    </dialog>
  );
}
