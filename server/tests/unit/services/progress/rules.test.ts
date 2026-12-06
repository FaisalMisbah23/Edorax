import { describe, expect, it } from "vitest";
import {
  addedAfterCompletion,
  chapterProgressStatus,
  checkpointSatisfied,
  flattenChapterIds,
  isCompletableBlock,
  isCompleteResponseStatus,
  lockedChapterIds,
  previousChapterId,
} from "../../../../src/services/progress/rules.js";
import type { BlockType } from "../../../../src/generated/prisma/index.js";

function block(type: BlockType, required = true, archivedAt: Date | null = null) {
  return { type, required, archivedAt };
}

describe("isCompletableBlock", () => {
  it("counts required quiz / predict / code / open question", () => {
    expect(isCompletableBlock(block("QUIZ"))).toBe(true);
    expect(isCompletableBlock(block("PREDICT"))).toBe(true);
    expect(isCompletableBlock(block("CODE"))).toBe(true);
    expect(isCompletableBlock(block("OPEN_QUESTION"))).toBe(true);
  });

  it("ignores presentational blocks that never get a Response", () => {
    expect(isCompletableBlock(block("STEPS"))).toBe(false);
    expect(isCompletableBlock(block("PROJECT_PREVIEW"))).toBe(false);
    expect(isCompletableBlock(block("LEARNING_OBJECTIVES"))).toBe(false);
    expect(isCompletableBlock(block("CHAPTER_RECAP"))).toBe(false);
  });

  it("ignores optional and archived blocks", () => {
    expect(isCompletableBlock(block("QUIZ", false))).toBe(false);
    expect(isCompletableBlock(block("QUIZ", true, new Date()))).toBe(false);
  });
});

describe("isCompleteResponseStatus", () => {
  it("treats any non-draft submission as complete for progress", () => {
    expect(isCompleteResponseStatus("AUTO_GRADED")).toBe(true);
    expect(isCompleteResponseStatus("PENDING_REVIEW")).toBe(true);
    expect(isCompleteResponseStatus("NEEDS_REVISION")).toBe(true);
    expect(isCompleteResponseStatus("DRAFT")).toBe(false);
  });
});

describe("checkpointSatisfied", () => {
  it("counts an open question once it is submitted", () => {
    expect(checkpointSatisfied({ type: "OPEN_QUESTION", config: {}, status: "PENDING_REVIEW", isCorrect: null })).toBe(true);
    // Course-level instant AI feedback grades the answer without turning on block-level autoGrade,
    // so even a wrong AUTO_GRADED attempt satisfies the checkpoint immediately.
    expect(checkpointSatisfied({ type: "OPEN_QUESTION", config: {}, status: "AUTO_GRADED", isCorrect: false })).toBe(true);
    expect(
      checkpointSatisfied({
        type: "OPEN_QUESTION",
        config: { autoGrade: "llm" },
        status: "AUTO_GRADED",
        isCorrect: false,
      })
    ).toBe(false);
    expect(
      checkpointSatisfied({
        type: "OPEN_QUESTION",
        config: { autoGrade: "llm" },
        status: "AUTO_GRADED",
        isCorrect: true,
      })
    ).toBe(true);
  });

  it("keeps a wrong quiz open while retry is allowed", () => {
    expect(checkpointSatisfied({ type: "QUIZ", config: { allowRetry: true }, status: "AUTO_GRADED", isCorrect: false })).toBe(false);
    expect(checkpointSatisfied({ type: "PREDICT", config: {}, status: "AUTO_GRADED", isCorrect: false })).toBe(false);
  });

  it("counts a wrong code check when retry is off", () => {
    expect(checkpointSatisfied({ type: "CODE", config: { allowRetry: false }, status: "AUTO_GRADED", isCorrect: false })).toBe(true);
  });

  it("counts a correct quiz", () => {
    expect(checkpointSatisfied({ type: "QUIZ", config: { allowRetry: true }, status: "AUTO_GRADED", isCorrect: true })).toBe(true);
  });
});

describe("chapterProgressStatus", () => {
  it("keeps a chapter in progress after every checkpoint until it is explicitly marked complete", () => {
    expect(
      chapterProgressStatus({
        completableTotal: 2,
        completableCompleted: 2,
        markedComplete: false,
        visited: true,
      })
    ).toBe("IN_PROGRESS");

    expect(
      chapterProgressStatus({
        completableTotal: 2,
        completableCompleted: 2,
        markedComplete: true,
        visited: true,
      })
    ).toBe("COMPLETED");
  });

  it("stays in progress while some checkpoints are unanswered", () => {
    expect(
      chapterProgressStatus({
        completableTotal: 3,
        completableCompleted: 1,
        markedComplete: false,
        visited: true,
      })
    ).toBe("IN_PROGRESS");
  });

  it("does not let presentational-only chapters complete without mark-complete", () => {
    expect(
      chapterProgressStatus({
        completableTotal: 0,
        completableCompleted: 0,
        markedComplete: false,
        visited: true,
      })
    ).toBe("IN_PROGRESS");
    expect(
      chapterProgressStatus({
        completableTotal: 0,
        completableCompleted: 0,
        markedComplete: true,
        visited: true,
      })
    ).toBe("COMPLETED");
  });

  it("holds a finished checkpoint chapter while the module-gate reflection is open", () => {
    expect(
      chapterProgressStatus({
        completableTotal: 1,
        completableCompleted: 1,
        markedComplete: false,
        visited: true,
        reflectionBlocked: true,
      })
    ).toBe("IN_PROGRESS");
  });

  it("does not treat a 0-block chapter as complete just because it was opened", () => {
    expect(
      chapterProgressStatus({
        completableTotal: 0,
        completableCompleted: 0,
        markedComplete: false,
        visited: false,
      })
    ).toBe("NOT_STARTED");
  });
});

describe("lockedChapterIds", () => {
  const ids = ["c1", "c2", "c3", "c4"];

  it("locks nothing when sequential is off", () => {
    const progress = new Map<string, "COMPLETED">([["c1", "COMPLETED"]]);
    expect(lockedChapterIds(ids, progress, false).size).toBe(0);
  });

  it("always leaves the first chapter open", () => {
    expect(lockedChapterIds(ids, new Map(), true).has("c1")).toBe(false);
    expect([...lockedChapterIds(ids, new Map(), true)]).toEqual(["c2", "c3", "c4"]);
  });

  it("unlocks chapter 2 only after chapter 1 is complete", () => {
    const progress = new Map([["c1", "COMPLETED" as const]]);
    const locked = lockedChapterIds(ids, progress, true);
    expect(locked.has("c2")).toBe(false);
    expect(locked.has("c3")).toBe(true);
  });

  it("locks the rest of the course at the first incomplete gap", () => {
    const progress = new Map([
      ["c1", "COMPLETED" as const],
      ["c2", "IN_PROGRESS" as const],
    ]);
    expect([...lockedChapterIds(ids, progress, true)]).toEqual(["c3", "c4"]);
  });
});

describe("flattenChapterIds", () => {
  it("orders by module then chapter", () => {
    const ids = flattenChapterIds([
      {
        order: 2,
        chapters: [
          { id: "b2", order: 2 },
          { id: "b1", order: 1 },
        ],
      },
      { order: 1, chapters: [{ id: "a1", order: 1 }] },
    ]);
    expect(ids).toEqual(["a1", "b1", "b2"]);
  });
});

describe("previousChapterId", () => {
  it("returns null for the first chapter", () => {
    expect(previousChapterId(["a", "b"], "a")).toBeNull();
  });

  it("returns the previous id", () => {
    expect(previousChapterId(["a", "b", "c"], "c")).toBe("b");
  });
});

describe("addedAfterCompletion", () => {
  const finished = { status: "COMPLETED" as const, completedAt: new Date("2026-10-01T10:00:00Z") };
  const later = new Date("2026-10-02T00:00:00Z");

  it("is true only for a block created after a completed chapter was finished", () => {
    expect(addedAfterCompletion(later, finished)).toBe(true);
    expect(addedAfterCompletion(new Date("2026-09-30T00:00:00Z"), finished)).toBe(false);
    expect(addedAfterCompletion(finished.completedAt, finished)).toBe(false);
  });

  it("is false for legacy blocks and for chapters that are not completed", () => {
    expect(addedAfterCompletion(null, finished)).toBe(false);
    expect(addedAfterCompletion(later, { status: "IN_PROGRESS", completedAt: null })).toBe(false);
    expect(addedAfterCompletion(later, { status: "COMPLETED", completedAt: null })).toBe(false);
    expect(addedAfterCompletion(later, null)).toBe(false);
  });
});
