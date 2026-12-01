import { describe, expect, it } from "vitest";
import { failureReason, readStoredDraft } from "../../../../../src/services/teach/ai/auto-draft.js";

const draft = {
  summary: "Good start.",
  strengths: ["Clear choice."],
  improvements: ["Compare one alternative."],
  feedback: "Add one alternative and say why it was weaker.",
  suggestedVerdict: "NEEDS_REVISION",
  suggestedScore: 3,
  confidence: "MEDIUM",
};

describe("readStoredDraft", () => {
  it("returns a saved draft with its model", () => {
    expect(readStoredDraft(draft, "claude-haiku-5-5")).toEqual({ draft, model: "claude-haiku-5-5", costUsd: null });
    expect(readStoredDraft(draft, "claude-haiku-5-5", 1200)?.costUsd).toBe(0.0012);
  });

  it("ignores a missing model, a missing draft or a malformed one", () => {
    expect(readStoredDraft(draft, null)).toBeNull();
    expect(readStoredDraft(null, "claude-haiku-5-5")).toBeNull();
    expect(readStoredDraft({ ...draft, suggestedVerdict: "MAYBE" }, "claude-haiku-5-5")).toBeNull();
  });
});

describe("failureReason", () => {
  const failed = (reason: string) => new Error(`Claude could not generate a draft: ${reason}`);

  it("tells the mentor the platform key was rejected, not that they mistyped it", () => {
    const reason = failureReason(failed("Your AI provider did not accept this key. Check that you copied the whole key, or create a new one."));
    expect(reason).toMatch(/platform's Claude key was rejected/);
    expect(reason).toMatch(/admin needs to update ANTHROPIC_API_KEY/);
    expect(reason).not.toMatch(/copied the whole key/);
  });

  it("names the platform account when credit runs out and stays calm on rate limits", () => {
    expect(failureReason(failed("Your AI provider key is out of credit. Add credit with your provider or pick a free model."))).toMatch(/platform's Claude account is out of credit/);
    expect(failureReason(failed("Your AI provider is rate limiting the key. Wait a minute and try again."))).toMatch(/Claude is busy/);
  });

  it("keeps other provider reasons and falls back to a generic line", () => {
    expect(failureReason(failed("Your AI provider took too long to answer. Please try again."))).toBe("Your AI provider took too long to answer. Please try again.");
    expect(failureReason(new Error("boom"))).toBe("Claude could not draft this one.");
  });
});
