import { describe, expect, it } from "vitest";
import type { CatalogCourseSummary } from "@/shared/api/catalog";
import { starterTiles, startHref } from "@/lib/first-run";

function course(overrides: Partial<CatalogCourseSummary>): CatalogCourseSummary {
  return {
    id: overrides.slug ?? "c",
    slug: "course",
    title: "Course",
    description: null,
    coverUrl: null,
    difficulty: "Beginner",
    estimatedHours: 4,
    category: "TECH",
    subcategory: null,
    tags: [],
    pricingType: "FREE",
    priceCents: 0,
    currency: "USD",
    projectGoal: null,
    instructorName: null,
    moduleCount: 2,
    chapterCount: 6,
    ratingAverage: null,
    ratingCount: 0,
    enrollmentLifecycle: null,
    ...overrides,
  };
}

const catalog = [
  course({ slug: "html", title: "HTML", chapterCount: 27 }),
  course({ slug: "demo", title: "A one-lesson demo", chapterCount: 1 }),
  course({ slug: "html-copy", title: "HTML", chapterCount: 27 }),
  course({ slug: "design", title: "System design", difficulty: "Advanced" }),
  course({ slug: "paid", title: "Paid basics", pricingType: "PAID", priceCents: 1000 }),
  course({ slug: "talk", title: "Hard talks", category: "SOFT_SKILLS" }),
];

describe("first-run tiles", () => {
  it("lets 'Pick for me' open a free beginner course, preferring a full course over a demo", () => {
    expect(starterTiles(catalog).best?.slug).toBe("html");
  });

  it("shows a course published twice under one title only once", () => {
    expect(starterTiles(catalog).tiles.filter((item) => item.title === "HTML")).toHaveLength(1);
  });

  it("lets areas take turns so the first tiles show the range of topics", () => {
    expect(starterTiles(catalog).tiles.slice(0, 2).map((item) => item.slug)).toEqual(["html", "talk"]);
  });

  it("keeps to the limit and puts paid courses last", () => {
    const { tiles } = starterTiles(catalog, 4);
    expect(tiles).toHaveLength(4);
    expect(tiles.map((item) => item.slug)).not.toContain("paid");
  });

  it("opens lesson 1 for free courses and the course page for paid ones", () => {
    expect(startHref(catalog[0]!)).toBe("/enroll/html");
    expect(startHref(catalog[4]!)).toBe("/catalog/paid");
  });
});
