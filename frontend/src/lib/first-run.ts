import type { CatalogCourseSummary } from "@/shared/api/catalog";
import { difficultyRank } from "@/lib/learner-onboarding";

// The first-run screen: real courses as tiles. One tap opens lesson 1. No questions first.

function starterOrder(a: CatalogCourseSummary, b: CatalogCourseSummary): number {
  const free = Number(a.pricingType !== "FREE") - Number(b.pricingType !== "FREE");
  if (free) return free;
  const level = difficultyRank(a.difficulty) - difficultyRank(b.difficulty);
  if (level) return level;
  const rating = (b.ratingAverage ?? 0) - (a.ratingAverage ?? 0);
  if (rating) return rating;
  const reviews = b.ratingCount - a.ratingCount;
  if (reviews) return reviews;
  // A fuller course is a better first step than a one-lesson demo.
  const size = b.chapterCount - a.chapterCount;
  if (size) return size;
  return a.title.localeCompare(b.title);
}

/**
 * The tiles to show and the course "Pick for me" opens. One tile per title (a course published
 * in several copies shows once). Areas take turns, so the first row shows the range of topics
 * instead of six courses from one area.
 */
export function starterTiles(
  courses: readonly CatalogCourseSummary[],
  limit = 6
): { tiles: CatalogCourseSummary[]; best: CatalogCourseSummary | null } {
  const unique = courses.filter((course, index) => courses.findIndex((other) => other.title === course.title) === index);
  const sorted = [...unique].sort(starterOrder);
  const byArea = new Map<string, CatalogCourseSummary[]>();
  for (const course of sorted) {
    const list = byArea.get(course.category) ?? [];
    list.push(course);
    byArea.set(course.category, list);
  }
  const queues = [...byArea.values()];
  const tiles: CatalogCourseSummary[] = [];
  while (tiles.length < limit && queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next && tiles.length < limit) tiles.push(next);
    }
  }
  return { tiles, best: sorted[0] ?? null };
}

/** Where a tile goes: free courses enroll and open lesson 1; paid ones show the course page. */
export function startHref(course: CatalogCourseSummary): string {
  return course.pricingType === "FREE" ? `/enroll/${course.slug}` : `/catalog/${course.slug}`;
}
