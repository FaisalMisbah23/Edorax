import { describe, expect, it, vi } from "vitest";
import type { Response } from "express";
import {
  markChapterProgressUpdated,
  runWithProgressSync,
  wasChapterProgressUpdated,
} from "../../../../src/services/progress/request-sync.js";
import { noContent, ok } from "../../../../src/utils/responses.js";
import { CHAPTER_PROGRESS_UPDATED_HEADER } from "../../../../src/shared/api/chapters.js";

function mockRes() {
  const headers = new Map<string, string>();
  const res = {
    setHeader: vi.fn((key: string, value: string) => {
      headers.set(key.toLowerCase(), value);
    }),
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    end: vi.fn().mockReturnThis(),
  };
  return { res: res as unknown as Response, headers };
}

describe("chapter progress request sync", () => {
  it("is a safe no-op outside a request context", () => {
    markChapterProgressUpdated();
    expect(wasChapterProgressUpdated()).toBe(false);
  });

  it("attaches the progress header on ok() and noContent() only when progress was updated", () => {
    runWithProgressSync(() => {
      const untouched = mockRes();
      ok(untouched.res, { hello: "world" });
      expect(untouched.headers.has(CHAPTER_PROGRESS_UPDATED_HEADER)).toBe(false);

      markChapterProgressUpdated();
      const updatedJson = mockRes();
      ok(updatedJson.res, { isCorrect: false, checkpointSatisfied: true });
      expect(updatedJson.headers.get(CHAPTER_PROGRESS_UPDATED_HEADER)).toBe("1");

      const updatedEmpty = mockRes();
      noContent(updatedEmpty.res);
      expect(updatedEmpty.headers.get(CHAPTER_PROGRESS_UPDATED_HEADER)).toBe("1");
    });
  });

  it("isolates progress flags between concurrent async requests", async () => {
    const [first, second] = await Promise.all([
      runWithProgressSync(async () => {
        markChapterProgressUpdated();
        await new Promise((resolve) => setTimeout(resolve, 10));
        return wasChapterProgressUpdated();
      }),
      runWithProgressSync(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return wasChapterProgressUpdated();
      }),
    ]);

    expect(first).toBe(true);
    expect(second).toBe(false);
  });
});
