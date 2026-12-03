import { describe, expect, it } from "vitest";
import type { ProgressStatus } from "../../../../src/generated/prisma/index.js";
import {
  lockedChapterIdsInScope,
  lockPredecessorId,
  lockSequences,
} from "../../../../src/services/progress/rules.js";
import { decorateSyllabus } from "../../../../src/services/progress/syllabus.js";

// Two modules of two chapters each, given out of order to prove sorting.
const modules = [
  { id: "m2", order: 2, title: "Second", chapters: [{ id: "b2", order: 2 }, { id: "b1", order: 1 }] },
  { id: "m1", order: 1, title: "First", chapters: [{ id: "a1", order: 1 }, { id: "a2", order: 2 }] },
];
const none = new Map<string, ProgressStatus>();

describe("lockSequences", () => {
  it("is one run across the course by default", () => {
    expect(lockSequences(modules)).toEqual([["a1", "a2", "b1", "b2"]]);
  });

  it("is one run per module in MODULE scope", () => {
    expect(lockSequences(modules, "MODULE")).toEqual([["a1", "a2"], ["b1", "b2"]]);
  });
});

describe("lockedChapterIdsInScope", () => {
  it("keeps the old course-wide lock in COURSE scope", () => {
    expect([...lockedChapterIdsInScope(modules, none, true, "COURSE")]).toEqual(["a2", "b1", "b2"]);
  });

  it("opens every module's first chapter in MODULE scope", () => {
    const locked = lockedChapterIdsInScope(modules, none, true, "MODULE");
    expect(locked.has("a1")).toBe(false);
    expect(locked.has("b1")).toBe(false);
    expect([...locked].sort()).toEqual(["a2", "b2"]);
  });

  it("lets a learner skip a whole module and still work the next one", () => {
    const progress = new Map<string, ProgressStatus>([["b1", "COMPLETED"]]);
    const locked = lockedChapterIdsInScope(modules, progress, true, "MODULE");
    expect(locked.has("b2")).toBe(false);
    expect(locked.has("a2")).toBe(true);
  });

  it("locks nothing when the course is not sequential, whatever the scope", () => {
    expect(lockedChapterIdsInScope(modules, none, false, "MODULE").size).toBe(0);
    expect(lockedChapterIdsInScope(modules, none, false, "COURSE").size).toBe(0);
  });
});

describe("lockPredecessorId", () => {
  it("names the previous chapter across modules in COURSE scope", () => {
    expect(lockPredecessorId(modules, "b1", "COURSE")).toBe("a2");
  });

  it("names nothing for a module's first chapter in MODULE scope", () => {
    expect(lockPredecessorId(modules, "b1", "MODULE")).toBeNull();
    expect(lockPredecessorId(modules, "b2", "MODULE")).toBe("b1");
  });
});

describe("decorateSyllabus with a lock scope", () => {
  const syllabusModules = modules.map((mod) => ({
    ...mod,
    chapters: mod.chapters.map((chapter) => ({ ...chapter, slug: chapter.id, title: `Chapter ${chapter.id}`, blockCount: 1 })),
  }));

  it("says a module's first chapter waits for the last module in COURSE scope", () => {
    const result = decorateSyllabus({ modules: syllabusModules, progressByChapter: none, sequential: true });
    const b1 = result.find((mod) => mod.id === "m2")!.chapters.find((chapter) => chapter.id === "b1")!;
    expect(b1.locked).toBe(true);
    expect(b1.unlocksAfter).toBe("Chapter a2");
  });

  it("leaves a module's first chapter open in MODULE scope, and names the in-module gate", () => {
    const result = decorateSyllabus({ modules: syllabusModules, progressByChapter: none, sequential: true, lockScope: "MODULE" });
    const second = result.find((mod) => mod.id === "m2")!;
    const b1 = second.chapters.find((chapter) => chapter.id === "b1")!;
    const b2 = second.chapters.find((chapter) => chapter.id === "b2")!;
    expect(b1.locked).toBe(false);
    expect(b1.unlocksAfter).toBeNull();
    expect(b2.locked).toBe(true);
    expect(b2.unlocksAfter).toBe("Chapter b1");
  });
});
