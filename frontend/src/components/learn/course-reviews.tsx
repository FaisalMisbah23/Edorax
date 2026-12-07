import { Star } from "lucide-react";
import { StarRating } from "@/components/learn/star-rating";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export type CourseReviewsView = {
  average: number | null;
  count: number;
  distribution: Array<{ stars: number; count: number }>;
  items: Array<{
    id: string;
    rating: number;
    review: string;
    reviewer: string;
    /** Absent from an older server: the initial is shown. */
    reviewerImage?: string | null;
    createdAt: string;
  }>;
  total: number;
  page: number;
  pageSize: number;
};

function when(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** Public rating summary and written reviews on the catalog course page. */
export function CourseReviews({ reviews }: { reviews: CourseReviewsView }) {
  if (reviews.count === 0) return null;
  const average = reviews.average ?? 0;
  return (
    <section className="mt-6 overflow-hidden rounded-2xl border bg-card">
      <div className="p-5 sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Learner reviews</p>
        <h2 className="mt-1 text-xl font-semibold tracking-tight">What learners say</h2>

        <div className="mt-5 grid gap-5 rounded-xl border bg-muted/20 p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-0 sm:p-6">
          <div className="flex items-center gap-4 sm:flex-col sm:items-center sm:gap-2 sm:border-r sm:pl-2 sm:pr-8 sm:text-center">
            <span className="text-5xl font-semibold leading-none tracking-tight tabular-nums">{average.toFixed(1)}</span>
            <div className="sm:flex sm:flex-col sm:items-center">
              <StarRating value={average} size={18} />
              <p className="mt-1.5 text-xs text-muted-foreground">
                {reviews.count} rating{reviews.count === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <ul className="space-y-2 sm:pl-8">
            {reviews.distribution.map((row) => {
              const percent = reviews.count > 0 ? Math.round((row.count / reviews.count) * 100) : 0;
              return (
                <li
                  key={row.stars}
                  className={cn(
                    "grid grid-cols-[2rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-xs tabular-nums",
                    row.count > 0 ? "text-foreground" : "text-muted-foreground/70",
                  )}
                >
                  <span className="flex items-center gap-1 font-medium">
                    {row.stars}
                    <Star className="size-3 fill-amber-500 text-amber-500" aria-hidden />
                    <span className="sr-only">stars</span>
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-foreground/10">
                    <span className="block h-full rounded-full bg-amber-500" style={{ width: `${percent}%` }} />
                  </span>
                  <span className="text-right">{percent}%</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {reviews.items.length > 0 ? (
        <ul className="divide-y border-t">
          {reviews.items.map((item) => (
            <li key={item.id} className="flex gap-3 p-5 sm:gap-4 sm:px-7 sm:py-6">
              <Avatar className="size-10 shrink-0">
                <AvatarImage src={item.reviewerImage ?? undefined} alt="" referrerPolicy="no-referrer" />
                <AvatarFallback className="bg-primary/15 text-sm font-semibold uppercase text-primary">
                  {item.reviewer.trim().charAt(0) || "?"}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="text-sm font-semibold">{item.reviewer}</span>
                  <time dateTime={item.createdAt} className="text-xs text-muted-foreground">
                    {when(item.createdAt)}
                  </time>
                </div>
                <StarRating value={item.rating} size={14} className="mt-1.5" />
                <p className="mt-2 text-sm leading-6 text-foreground/80">{item.review}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
