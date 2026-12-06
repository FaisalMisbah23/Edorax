import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, fetchApiResponse } from "../../../src/lib/api-client";
import { CHAPTER_PROGRESS_UPDATED_HEADER } from "../../../src/shared/api/chapters";
import {
  CHAPTER_PROGRESS_CHANGED_EVENT,
  LEGACY_REFLECTION_COMPLETE_EVENT,
  subscribeChapterProgressChanged,
} from "../../../src/lib/chapter-progress-sync";
import { safelyRunChapterAction } from "../../../src/components/teach/editor/chapter-action-result";

afterEach(() => vi.unstubAllGlobals());

describe("API connection failures", () => {
  it("preserves Next.js dynamic-render bailouts without retrying", async () => {
    const error = Object.assign(new Error("Dynamic server usage: no-store fetch"), { digest: "DYNAMIC_SERVER_USAGE" });
    const fetch = vi.fn().mockRejectedValue(error);
    vi.stubGlobal("fetch", fetch);
    await expect(fetchApiResponse("/api/v1/catalog", { cache: "no-store" })).rejects.toBe(error);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("does not disguise unexpected errors as connection failures", async () => {
    const error = new Error("Unexpected failure");
    const fetch = vi.fn().mockRejectedValue(error);
    vi.stubGlobal("fetch", fetch);
    await expect(fetchApiResponse("/api/v1/test")).rejects.toBe(error);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("recovers a read after a transient failure", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(new Response("ok"));
    vi.stubGlobal("fetch", fetch);
    expect(await (await fetchApiResponse("/api/v1/test")).text()).toBe("ok");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("reports persistent failures as unavailable, retaining the cause", async () => {
    const cause = new TypeError("fetch failed");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(cause));
    await expect(fetchApiResponse("/api/v1/test")).rejects.toMatchObject({ status: 503, code: "API_UNAVAILABLE", cause });
  });
  it("never retries a mutation", async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetch);
    await expect(fetchApiResponse("/api/v1/test", { method: "POST" })).rejects.toMatchObject({ code: "API_UNAVAILABLE" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("preserves cancellation", async () => {
    const error = new DOMException("Aborted", "AbortError");
    const fetch = vi.fn().mockRejectedValue(error);
    vi.stubGlobal("fetch", fetch);
    await expect(fetchApiResponse("/api/v1/test")).rejects.toBe(error);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("turns a rejected chapter action into an error and allows the next attempt", async () => {
    const action = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce({ ok: true });
    expect(await safelyRunChapterAction(action)).toMatchObject({ ok: false });
    expect(await safelyRunChapterAction(action)).toEqual({ ok: true });
  });
});

describe("automatic chapter progress sync", () => {
  function stubWindowEvents() {
    const target = new EventTarget();
    vi.stubGlobal("window", {
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    });
    return target;
  }

  it("notifies listeners when any apiFetch response carries the progress header (even for a wrong answer)", async () => {
    stubWindowEvents();
    const listener = vi.fn();
    const unsubscribe = subscribeChapterProgressChanged(listener);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: { isCorrect: false, checkpointSatisfied: true } }), {
          status: 200,
          headers: { "content-type": "application/json", [CHAPTER_PROGRESS_UPDATED_HEADER]: "1" },
        })
      )
    );

    const data = await apiFetch<{ isCorrect: boolean; checkpointSatisfied: boolean }>("/api/v1/blocks/b1/respond", {
      method: "POST",
      json: { type: "OPEN_QUESTION", text: "wrong answer" },
    });
    expect(data).toEqual({ isCorrect: false, checkpointSatisfied: true });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("notifies listeners on 204 responses that carry the progress header", async () => {
    stubWindowEvents();
    const listener = vi.fn();
    const unsubscribe = subscribeChapterProgressChanged(listener);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(null, {
          status: 204,
          headers: { [CHAPTER_PROGRESS_UPDATED_HEADER]: "1" },
        })
      )
    );

    await apiFetch("/api/v1/chapters/ch1/complete", { method: "POST" });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("does not notify listeners when the progress header is absent or the request fails", async () => {
    stubWindowEvents();
    const listener = vi.fn();
    const unsubscribe = subscribeChapterProgressChanged(listener);
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: true, data: { ok: true } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: false, message: "Bad", code: "BAD" }), {
            status: 400,
            headers: { "content-type": "application/json", [CHAPTER_PROGRESS_UPDATED_HEADER]: "1" },
          })
        )
    );

    await apiFetch("/api/v1/catalog");
    await expect(apiFetch("/api/v1/blocks/b1/respond", { method: "POST" })).rejects.toMatchObject({ code: "BAD" });
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("supports both the unified event and the legacy reflection event, and unsubscribes cleanly", () => {
    const target = stubWindowEvents();
    const listener = vi.fn();
    const unsubscribe = subscribeChapterProgressChanged(listener);

    target.dispatchEvent(new CustomEvent(CHAPTER_PROGRESS_CHANGED_EVENT));
    target.dispatchEvent(new CustomEvent(LEGACY_REFLECTION_COMPLETE_EVENT));
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    target.dispatchEvent(new CustomEvent(CHAPTER_PROGRESS_CHANGED_EVENT));
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
