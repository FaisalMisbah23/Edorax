"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, MessageSquareText, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CourseReviewsDialog } from "@/components/learn/course-reviews-dialog";
import {
  formatCount,
  ReviewerRow,
  type CourseReviewItem,
  type CourseReviewsView,
} from "@/components/learn/course-reviews-parts";
import { loadCourseReviewsAction } from "@/server/actions/course-rating";

export type { CourseReviewItem, CourseReviewsView } from "@/components/learn/course-reviews-parts";

/** Cards shown under the curriculum; everything else is in the pop-up. */
export const PREVIEW_REVIEWS = 4;
/** How often the open page quietly checks for new ratings and reviews. */
const REFRESH_MS = 60_000;
/** Longer than about four lines, so the card is clipped and offers "Show more". */
const CLIPPED_AFTER = 170;

type Summary = Pick<CourseReviewsView, "average" | "count" | "written">;

function toSummary(view: CourseReviewsView): Summary {
  return { average: view.average, count: view.count, written: view.written };
}

function SectionShell({ children }: { children: React.ReactNode }) {
  return (
    <section className="mt-6 overflow-hidden rounded-2xl border bg-card" aria-labelledby="course-reviews-heading">
      <div className="p-5 sm:p-7">{children}</div>
    </section>
  );
}

function RatingHeading({ summary }: { summary: Summary | null }) {
  if (!summary || summary.count === 0) {
    return (
      <h2 id="course-reviews-heading" className="text-xl font-semibold tracking-tight">
        Learner reviews
      </h2>
    );
  }
  return (
    <h2 id="course-reviews-heading" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xl font-semibold tracking-tight">
      <Star className="size-5 fill-amber-500 text-amber-500" aria-hidden />
      <span>{(summary.average ?? 0).toFixed(1)} course rating</span>
      <span className="text-muted-foreground" aria-hidden>
        •
      </span>
      <span>
        {formatCount(summary.count)} rating{summary.count === 1 ? "" : "s"}
      </span>
    </h2>
  );
}

/**
 * Public rating summary and reviews on the catalog course page, placed under the curriculum.
 * The first cards come from the server render; "Show all reviews" opens a pop-up that pages,
 * filters and searches through the same `/catalog/:slug/reviews` API, and the open page
 * refreshes itself so new ratings appear without a reload.
 */
export function CourseReviews({ courseSlug, initial }: { courseSlug: string; initial: CourseReviewsView | null }) {
  const [summary, setSummary] = useState<Summary | null>(initial ? toSummary(initial) : null);
  const [items, setItems] = useState<CourseReviewItem[]>(initial?.items ?? []);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(initial ? null : "We couldn't load the reviews right now.");
  const [dialogOpen, setDialogOpen] = useState(false);
  const busy = useRef(false);
  busy.current = loading;

  const fetchPreview = useCallback(async () => {
    const res = await loadCourseReviewsAction({ courseSlug, page: 1, pageSize: PREVIEW_REVIEWS });
    if (res.ok) {
      setSummary(toSummary(res.data));
      setItems(res.data.items);
      setLoadError(null);
    }
    return res;
  }, [courseSlug]);

  async function retry() {
    setLoading(true);
    setLoadError(null);
    const res = await fetchPreview();
    if (!res.ok) setLoadError(res.error);
    setLoading(false);
  }

  // Quiet refresh: keeps what is on screen if the request fails.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible" && !busy.current) void fetchPreview();
    };
    const timer = window.setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [fetchPreview]);

  const dialog = <CourseReviewsDialog open={dialogOpen} onClose={() => setDialogOpen(false)} courseSlug={courseSlug} />;

  // The reviews could not be loaded at all.
  if (!summary) {
    return (
      <SectionShell>
        <RatingHeading summary={null} />
        <div role="alert" className="mt-5 flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/20 px-5 py-8 text-center">
          <AlertCircle className="size-6 text-muted-foreground" aria-hidden />
          <div>
            <p className="text-sm font-semibold">Reviews are unavailable</p>
            <p className="mt-1 text-sm text-muted-foreground">{loadError ?? "We couldn't load the reviews right now."}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void retry()} disabled={loading} className="gap-1.5 rounded-[10px]">
            {loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            {loading ? "Loading…" : "Try again"}
          </Button>
        </div>
      </SectionShell>
    );
  }

  // Nobody has rated this course yet.
  if (summary.count === 0) {
    return (
      <SectionShell>
        <RatingHeading summary={summary} />
        <div className="mt-5 flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/20 px-5 py-8 text-center">
          <Star className="size-6 text-muted-foreground" aria-hidden />
          <div>
            <p className="text-sm font-semibold">No reviews yet</p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Learners can rate this course once they are more than halfway through it. Their ratings and reviews will show up here.
            </p>
          </div>
        </div>
      </SectionShell>
    );
  }

  return (
    <SectionShell>
      <RatingHeading summary={summary} />

      {items.length > 0 ? (
        <ul className="mt-6 grid gap-x-10 border-t md:grid-cols-2" aria-live="polite">
          {items.map((item) => {
            const clipped = item.review.length > CLIPPED_AFTER || item.review.split("\n").length > 3;
            return (
              <li key={item.id} className="flex flex-col border-t py-6 first:border-t-0 md:[&:nth-child(2)]:border-t-0">
                <ReviewerRow item={item} />
                <p className="mt-3 line-clamp-4 whitespace-pre-line break-words text-sm leading-6 text-foreground/80">{item.review}</p>
                {clipped ? (
                  <button
                    type="button"
                    onClick={() => setDialogOpen(true)}
                    className="mt-3 w-fit text-sm font-semibold cursor-pointer underline decoration-primary/60 underline-offset-4 hover:decoration-primary focus-visible:outline-2 focus-visible:outline-brand-yellow"
                  >
                    Show more
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-dashed bg-muted/20 px-5 py-6 text-sm text-muted-foreground">
          <MessageSquareText className="size-4 shrink-0" aria-hidden />
          Learners have rated this course, but no one has written a review yet.
        </div>
      )}

      {summary.written > 0 ? (
        <Button type="button" variant="outline" onClick={() => setDialogOpen(true)} className="mt-2 rounded-[10px]">
          {summary.written > PREVIEW_REVIEWS ? `Show all ${formatCount(summary.written)} reviews` : "View reviews"}
        </Button>
      ) : null}

      {dialog}
    </SectionShell>
  );
}
