import { describe, expect, it } from "vitest";
import type { ReleaseContent, ReleaseModule } from "../../../src/services/courses/releases.js";
import { dropEmptyUnlistedModules } from "../../../src/services/teach/publish-course-release.js";

// Packages are patches, so a module an older package had stays in the release. When a new version
// removes all of its lessons, the empty module must not stay behind as a heading in the reader.

const chapter = (id: string) => ({ id, key: null, slug: id, title: id, order: 1, estimatedMinutes: null, readerMode: "STANDARD", quizPassingScore: 70, isMilestone: false });
const module = (id: string, chapters: ReturnType<typeof chapter>[], versions?: { key: string; label: string; chapters: ReturnType<typeof chapter>[] }[]) =>
  ({ id, key: null, title: id, order: 1, chapters, ...(versions ? { versions } : {}) }) as unknown as ReleaseModule;
const ids = (content: ReleaseContent, variant = "default") => content.variants[variant].map(item => item.id);

describe("modules a new version leaves empty", () => {
  it("drops an old module with no lessons from every variant", () => {
    const content: ReleaseContent = { variants: {
      default: [module("old", []), module("new", [chapter("a")])],
      services: [module("old", []), module("new", [chapter("a")])],
    } };
    dropEmptyUnlistedModules(content, new Set(["new"]));
    expect(ids(content)).toEqual(["new"]);
    expect(ids(content, "services")).toEqual(["new"]);
  });

  it("keeps an old module that still holds lessons", () => {
    const content: ReleaseContent = { variants: { default: [module("old", [chapter("b")]), module("new", [chapter("a")])] } };
    dropEmptyUnlistedModules(content, new Set(["new"]));
    expect(ids(content)).toEqual(["old", "new"]);
  });

  it("keeps an old module whose lessons live only in a module version", () => {
    const content: ReleaseContent = { variants: { default: [module("old", [], [{ key: "v2", label: "v2", chapters: [chapter("c")] }])] } };
    dropEmptyUnlistedModules(content, new Set());
    expect(ids(content)).toEqual(["old"]);
  });

  it("keeps a module this publish lists even when it is empty", () => {
    const content: ReleaseContent = { variants: { default: [module("listed", [])] } };
    dropEmptyUnlistedModules(content, new Set(["listed"]));
    expect(ids(content)).toEqual(["listed"]);
  });
});
