import { describe, expect, it } from "vitest";
import type { CatalogCourseSummary } from "@/shared/api/catalog";
import { lookingForOrder, parseWelcome, recommendCourses, recommendationReason, startHref, welcomeHref, type FirstRunPick } from "@/lib/first-run";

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
  course({ slug: "html-copy", title: "HTML", chapterCount: 27 }),
  course({ slug: "portfolio", title: "Build a portfolio", chapterCount: 12, projectGoal: "A two-page site" }),
  course({ slug: "design", title: "System design", difficulty: "Advanced" }),
  course({ slug: "paid", title: "Paid basics", pricingType: "PAID", priceCents: 1000 }),
  course({ slug: "talk", title: "Hard talks", category: "SOFT_SKILLS" }),
];

const base: FirstRunPick = { occupation: "WORKING", field: "SOFTWARE", lookingFor: "TECH", level: "NEW" };

describe("first-run recommendation", () => {
  it("starts a new learner on a free beginner course, preferring a fuller course", () => {
    const { main, area } = recommendCourses(catalog, base);
    expect(area).toBe("TECH");
    expect(main?.slug).toBe("html");
  });

  it("gives students and job seekers a course that ends in a project first", () => {
    expect(recommendCourses(catalog, { ...base, occupation: "STUDENT" }).main?.slug).toBe("portfolio");
    expect(recommendCourses(catalog, { ...base, occupation: "JOB_SEEKING" }).main?.slug).toBe("portfolio");
  });

  it("puts advanced courses first for someone who uses it already", () => {
    expect(recommendCourses(catalog, { ...base, level: "WORK" }).main?.slug).toBe("design");
  });

  it("uses the learner's field when they are not sure what to learn", () => {
    expect(recommendCourses(catalog, { ...base, field: "BUSINESS", lookingFor: null }).main?.slug).toBe("talk");
  });

  it("shows a course published twice under one title only once", () => {
    const { main, others } = recommendCourses(catalog, base);
    expect([main, ...others].filter((item) => item?.title === "HTML")).toHaveLength(1);
  });

  it("lists the area that suits the learner's field first", () => {
    expect(lookingForOrder(catalog, "BUSINESS")).toEqual(["SOFT_SKILLS", "TECH"]);
    expect(lookingForOrder(catalog, "OTHER")).toEqual(["TECH", "SOFT_SKILLS"]);
  });

  it("explains the pick with the learner's own answers", () => {
    expect(recommendationReason({ ...base, occupation: "STUDENT" }, "Tech", true)).toBe(
      "Because you are a student, you picked Tech and you are new to it. It ends with a project you can show."
    );
    expect(recommendationReason(base, null, false)).toBe("Because you have a job and you are new to it, this is a good place to start.");
  });

  it("opens lesson 1 for free courses and the course page for paid ones", () => {
    expect(startHref(catalog[0]!)).toBe("/enroll/html");
    expect(startHref(catalog[4]!)).toBe("/catalog/paid");
  });

  it("sends the answers to the courses page and reads them back", () => {
    const href = welcomeHref({ ...base, occupation: "STUDENT" }, "tech");
    expect(href).toBe("/catalog?welcome=1&occupation=STUDENT&field=SOFTWARE&level=NEW&category=tech");
    const params = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(parseWelcome(params, "TECH")).toEqual({ ...base, occupation: "STUDENT" });
  });

  it("falls back to safe defaults when the link is edited by hand", () => {
    expect(parseWelcome({ occupation: "HACKER", level: "<script>" }, null)).toEqual({
      occupation: "WORKING",
      field: "OTHER",
      level: "NEW",
      lookingFor: null,
    });
  });
});
