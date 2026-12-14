import { describe, expect, it } from "vitest";
import { HOME_SKILLS, skillsForCourse, sortHomeCourses } from "@/lib/home-course-skills";

type Input = Parameters<typeof skillsForCourse>[0];
const course = (over: Partial<Input>): Input => ({ subcategory: null, tags: [], category: "TECH", ...over });

describe("skillsForCourse", () => {
  it("matches the subcategory, ignoring case and punctuation", () => {
    expect(skillsForCourse(course({ subcategory: "AI" }))).toEqual(["AI Engineering"]);
    expect(skillsForCourse(course({ subcategory: "Full-Stack" }))).toEqual(["Web Development"]);
    expect(skillsForCourse(course({ subcategory: "System Design" }))).toEqual(["System Design"]);
    expect(skillsForCourse(course({ subcategory: "Networking" }))).toEqual(["Networking"]);
  });

  it("matches whole words only", () => {
    expect(skillsForCourse(course({ subcategory: "Maintainability" }))).toEqual([]);
  });

  it("matches tags too, and a course can belong to several chips", () => {
    expect(skillsForCourse(course({ subcategory: "Networking", tags: ["cloud", "aws"] }))).toEqual(["Cloud & DevOps", "Networking"]);
  });

  it("maps the broad categories that have a chip", () => {
    expect(skillsForCourse(course({ category: "CLOUD_DEVOPS" }))).toEqual(["Cloud & DevOps"]);
    expect(skillsForCourse(course({ category: "SOFT_SKILLS" }))).toEqual(["Soft Skills"]);
    expect(skillsForCourse(course({ category: "SOFT_SKILLS", subcategory: "Communication" }))).toEqual(["Soft Skills", "People Skills"]);
  });

  it("returns nothing when nothing matches, so the course shows only under All", () => {
    expect(skillsForCourse(course({ subcategory: "Gardening", tags: ["plants"] }))).toEqual([]);
  });

  it("only returns labels that exist as chips", () => {
    const labels = HOME_SKILLS.map((skill) => skill.label);
    for (const subcategory of ["AI", "AWS", "Databases", "TCP", "HTML", "Leadership"]) {
      for (const label of skillsForCourse(course({ subcategory }))) expect(labels).toContain(label);
    }
  });
});

describe("sortHomeCourses", () => {
  it("orders by review count, then rating, then title, without mutating the input", () => {
    const input = [
      { title: "B", ratingAverage: null, ratingCount: 0 },
      { title: "A", ratingAverage: null, ratingCount: 0 },
      { title: "C", ratingAverage: 4.5, ratingCount: 2 },
      { title: "D", ratingAverage: 4.5, ratingCount: 9 },
      { title: "E", ratingAverage: 4.9, ratingCount: 1 },
    ];
    const copy = [...input];
    expect(sortHomeCourses(input).map((c) => c.title)).toEqual(["D", "C", "E", "A", "B"]);
    expect(input).toEqual(copy);
  });
});
