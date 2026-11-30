import { describe, expect, it, vi } from "vitest";

vi.mock("../../../../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../src/config/env.js")>();
  return {
    ...actual,
    env: { ...actual.env, ANTHROPIC_API_KEY: "platform-test-key", AI_REVIEW_MODEL: "claude-haiku-5-5" },
    shortAnswerPlatformKeyAvailable: true,
  };
});

vi.mock("../../../../src/services/ai/credentials.js", async () => {
  const { AiError } = await import("../../../../src/services/ai/openrouter.js");
  return {
    loadAiKeyForUse: vi.fn(async (userId: string) => {
      if (userId === "learner-with-key") return { provider: "OPENROUTER", apiKey: "own-key", model: "own-model" };
      throw new AiError("AI_KEY_REQUIRED");
    }),
  };
});

const { gradeShortAnswerWithLlm } = await import("../../../../src/services/ai/short-answer/grade.js");
const { OpenQuestionConfigSchema } = await import("../../../../src/shared/blocks/open-question/schema.js");

const config = OpenQuestionConfigSchema.parse({
  prompt: "Why keep server and client in one repo?",
  sampleAnswer: "One repo keeps the API and UI in sync for this course.",
  autoGrade: "llm",
  maxAttempts: 3,
});

describe("short-answer grading without a learner key", () => {
  it("grades on the platform Claude key when the learner has saved none", async () => {
    const gradeFn = vi.fn(async () => ({ correct: true, why: "Matches." }));
    const result = await gradeShortAnswerWithLlm({
      userId: "learner-without-key",
      config,
      answer: "It keeps the API and UI changes together.",
      attempt: 1,
      deps: { gradeFn },
    });
    expect(result.isCorrect).toBe(true);
    expect(gradeFn).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "ANTHROPIC", apiKey: "platform-test-key", model: "claude-haiku-5-5" })
    );
  });

  it("still prefers the learner's own key when one is saved", async () => {
    const gradeFn = vi.fn(async () => ({ correct: false, why: "Not yet." }));
    await gradeShortAnswerWithLlm({
      userId: "learner-with-key",
      config,
      answer: "Because.",
      attempt: 1,
      deps: { gradeFn },
    });
    expect(gradeFn).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "OPENROUTER", apiKey: "own-key", model: "own-model" })
    );
  });
});
