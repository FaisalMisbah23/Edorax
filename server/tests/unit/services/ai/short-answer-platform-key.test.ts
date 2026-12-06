import { beforeEach, describe, expect, it, vi } from "vitest";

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

const reserve = vi.fn(async () => "call1");
const release = vi.fn(async () => undefined);
vi.mock("../../../../src/services/ai/platform-usage.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../src/services/ai/platform-usage.js")>();
  return {
    ...actual,
    reservePlatformCall: (...args: unknown[]) => (reserve as (...a: unknown[]) => Promise<string>)(...args),
    releasePlatformCall: (...args: unknown[]) => (release as (...a: unknown[]) => Promise<void>)(...args),
    recordPlatformTokens: vi.fn(async () => undefined),
  };
});

const { AiError } = await import("../../../../src/services/ai/openrouter.js");
const { TooManyRequestsError } = await import("../../../../src/utils/errors.js");
const { gradeShortAnswerWithLlm } = await import("../../../../src/services/ai/short-answer/grade.js");
const { OpenQuestionConfigSchema } = await import("../../../../src/shared/blocks/open-question/schema.js");

const config = OpenQuestionConfigSchema.parse({
  prompt: "Why keep server and client in one repo?",
  sampleAnswer: "One repo keeps the API and UI in sync for this course.",
  autoGrade: "llm",
  maxAttempts: 3,
});

const grade = (userId: string, gradeFn: () => Promise<{ correct: boolean; why: string }>) =>
  gradeShortAnswerWithLlm({ userId, config, answer: "It keeps the API and UI changes together.", attempt: 1, deps: { gradeFn } });

describe("short-answer grading without a learner key", () => {
  beforeEach(() => {
    reserve.mockReset().mockResolvedValue("call1");
    release.mockClear();
  });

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

  it("counts every platform-key grade before calling the model", async () => {
    await grade("learner-without-key", async () => ({ correct: true, why: "Matches." }));
    expect(reserve).toHaveBeenCalledWith(expect.objectContaining({ userId: "learner-without-key", feature: "short-answer" }));
  });

  it("does not count grades on the learner's own key", async () => {
    await grade("learner-with-key", async () => ({ correct: true, why: "Matches." }));
    expect(reserve).not.toHaveBeenCalled();
  });

  it("stops before the model call when the daily cap is reached", async () => {
    reserve.mockRejectedValue(new TooManyRequestsError("cap"));
    const gradeFn = vi.fn(async () => ({ correct: true, why: "Matches." }));
    await expect(grade("learner-without-key", gradeFn)).rejects.toMatchObject({ statusCode: 429 });
    expect(gradeFn).not.toHaveBeenCalled();
  });

  it("keeps the call counted when the model answered with something unusable", async () => {
    await expect(grade("learner-without-key", async () => { throw new AiError("AI_BAD_OUTPUT"); })).rejects.toThrow();
    expect(release).not.toHaveBeenCalled();
  });

  it("gives the call back when the provider refused it before any work", async () => {
    await expect(grade("learner-without-key", async () => { throw new AiError("AI_RATE_LIMITED"); })).rejects.toThrow();
    expect(release).toHaveBeenCalledWith("call1");
  });
});
