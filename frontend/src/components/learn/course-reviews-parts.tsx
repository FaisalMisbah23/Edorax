"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { StarRating } from "@/components/learn/star-rating";
import { cn } from "@/lib/utils";

export type CourseReviewItem = {
  id: string;
  rating: number;
  review: string;
  reviewer: string;
  avatarUrl: string | null;
  createdAt: string;
};

export type CourseReviewsView = {
  average: number | null;
  count: number;
  distribution: Array<{ stars: number; count: number }>;
  items: CourseReviewItem[];
  /** Written reviews matching the current star/search filter. */
  total: number;
  /** All written reviews for the course, ignoring any filter. */
  written: number;
  page: number;
  pageSize: number;
};

/** 1,234 becomes "1.2K", so big courses read like "4.7 course rating • 53K ratings". */
export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

/** "5 minutes ago", "22 days ago", "1 month ago". */
export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  const units: Array<[number, string]> = [
    [60 * 60 * 24 * 365, "year"],
    [60 * 60 * 24 * 30, "month"],
    [60 * 60 * 24 * 7, "week"],
    [60 * 60 * 24, "day"],
    [60 * 60, "hour"],
    [60, "minute"],
  ];
  for (const [size, label] of units) {
    if (seconds >= size) {
      const amount = Math.floor(seconds / size);
      return `${amount} ${label}${amount === 1 ? "" : "s"} ago`;
    }
  }
  return "Just now";
}

// Fixed locale and zone, so server and browser print the same tooltip.
export function fullDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

/** Avatar, name, stars and "22 days ago" — the top row of every review. */
export function ReviewerRow({ item, className }: { item: CourseReviewItem; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Avatar size="lg">
        {item.avatarUrl ? <AvatarImage src={item.avatarUrl} alt="" referrerPolicy="no-referrer" /> : null}
        <AvatarFallback className="bg-primary/15 text-sm font-semibold uppercase text-primary">
          {item.reviewer.trim().charAt(0) || "?"}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{item.reviewer}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <StarRating value={item.rating} size={13} />
          <time
            dateTime={item.createdAt}
            title={fullDate(item.createdAt)}
            suppressHydrationWarning
            className="text-xs font-medium text-muted-foreground"
          >
            {relativeTime(item.createdAt)}
          </time>
        </div>
      </div>
    </div>
  );
}
