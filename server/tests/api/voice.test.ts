import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";
import { VOICE_MODES } from "../../src/shared/voice/modes.js";
import { createCourseFixture } from "../helpers/fixtures.js";

const app = createApp();
let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let exerciseBlockId: string;
let mentorToken = "";

const KEY = "sk-or-v1-voice-test-plaintext-key-never-leaks-9012";
const SECRET_RUBRIC = "SECRET-VOICE-RUBRIC-4455: check sliding window counter and Redis atomic INCR.";

const jsonResp = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const chatReply = (content: string) => jsonResp(200, { choices: [{ message: { content } }] });
const keyOk = () => jsonResp(200, { data: { limit_remaining: null, is_free_tier: false } });

const fetchMock = vi.fn<typeof fetch>();

const authed = (req: request.Test, token: string | null = fx.learnerToken) =>
  token ? req.set("Authorization", `Bearer ${token}`) : req;

beforeAll(async () => {
  fx = await createCourseFixture();
  const block = await prisma.block.create({
    data: {
      id: `blk-voice-ex-${fx.tag}`,
      chapterId: fx.chapterA.id,
      type: "OPEN_QUESTION",
      order: 4,
      required: false,
      config: {
        prompt: "How would you design a distributed rate limiter?",
        rubric: SECRET_RUBRIC,
      },
    },
  });
  exerciseBlockId = block.id;
  mentorToken = (await createSession(fx.mentor.id, randomBytes(32).toString("hex"))).sessionToken;
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await prisma.voiceSession.deleteMany({ where: { userId: fx.learner.id } });
  await prisma.aiCredential.deleteMany({ where: { userId: fx.learner.id } });
  await prisma.block.deleteMany({ where: { id: exerciseBlockId } });
  await fx.cleanup();
});

describe("Voice AI API", () => {
  it("requires authentication and enforces chapter enrollment access", async () => {
    const unauth = await request(app).get("/api/v1/voice/status");
    expect(unauth.status).toBe(401);

    // Save BYOK key for unverified/unenrolled user and confirm chapter access is blocked
    fetchMock.mockResolvedValueOnce(keyOk());
    await authed(
      request(app).put("/api/v1/learner/ai-credential").send({ provider: "OPENROUTER", apiKey: KEY }),
      fx.unverifiedToken
    );
    const unenrolled = await authed(
      request(app)
        .post("/api/v1/voice/sessions")
        .send({ mode: "recall", title: "Chapter recall", chapterId: fx.chapterA.id }),
      fx.unverifiedToken
    );
    expect(unenrolled.status).toBe(403);
    await prisma.aiCredential.deleteMany({ where: { userId: fx.unverified.id } });
  });

  it("reports status before and after saving a learner BYOK key", async () => {
    const before = await authed(request(app).get("/api/v1/voice/status"));
    expect(before.status).toBe(200);
    expect(before.body.data).toMatchObject({
      ttsAvailable: false,
    });

    // Save BYOK OpenRouter key for the learner
    fetchMock.mockResolvedValueOnce(keyOk());
    const saved = await authed(
      request(app).put("/api/v1/learner/ai-credential").send({ provider: "OPENROUTER", apiKey: KEY })
    );
    expect(saved.status).toBe(200);

    const after = await authed(request(app).get("/api/v1/voice/status"));
    expect(after.status).toBe(200);
    expect(after.body.data).toMatchObject({
      available: true,
      source: "byok",
      ttsAvailable: false,
    });
  });

  it("starts sessions across all 5 voice modes without leaking private block rubrics", async () => {
    for (const mode of VOICE_MODES) {
      const payload =
        mode === "exercise"
          ? { mode, title: "Rate limiter walkthrough", blockId: exerciseBlockId, maxTurns: 2 }
          : mode === "recall"
            ? { mode, title: "Chapter recall", chapterId: fx.chapterA.id, maxTurns: 2 }
            : { mode, title: `${mode} session`, topic: "Distributed systems", maxTurns: 2 };

      const res = await authed(request(app).post("/api/v1/voice/sessions").send(payload));
      expect(res.status).toBe(201);
      expect(res.body.data.session).toMatchObject({
        mode,
        status: "ACTIVE",
        turnCount: 0,
        maxTurns: 2,
      });
      expect(res.body.data.session.transcript).toHaveLength(1);
      expect(res.body.data.session.transcript[0].role).toBe("assistant");
      expect(JSON.stringify(res.body)).not.toContain("SECRET-VOICE-RUBRIC-4455");
    }
  });

  it("handles JSON turn with [BOARD_JSON], SSE streaming, enforces maxTurns, and finishes with structured summary", async () => {
    const startRes = await authed(
      request(app)
        .post("/api/v1/voice/sessions")
        .send({ mode: "scenario", title: "Checkout outage", topic: "High DB CPU", maxTurns: 3 })
    );
    expect(startRes.status).toBe(201);
    const sessionId = startRes.body.data.session.id as string;

    // Turn 1 (JSON response with board)
    fetchMock.mockResolvedValueOnce(
      chatReply(
        'DB CPU is at 96 percent on primary. Check slow queries next. [BOARD_JSON]{"kind":"terminal","title":"Metrics","lines":[{"text":"db_cpu: 96%"}]}[/BOARD_JSON]'
      )
    );
    const turn1 = await authed(
      request(app)
        .post(`/api/v1/voice/sessions/${sessionId}/turn`)
        .send({ text: "I check database CPU and active queries first.", inputKind: "voice", stream: false })
    );
    expect(turn1.status).toBe(200);
    expect(turn1.body.data.session.turnCount).toBe(1);
    expect(turn1.body.data.session.board).toEqual({
      kind: "terminal",
      title: "Metrics",
      lines: [{ text: "db_cpu: 96%" }],
    });
    expect(turn1.body.data.session.transcript.at(-1).content).toBe(
      "DB CPU is at 96 percent on primary. Check slow queries next."
    );

    // Turn 2 (SSE stream response)
    fetchMock.mockResolvedValueOnce(
      chatReply("Great call. Rolling back drops latency back to 180ms.")
    );
    const turn2 = await authed(
      request(app)
        .post(`/api/v1/voice/sessions/${sessionId}/turn`)
        .set("Accept", "text/event-stream")
        .send({ text: "I would roll back the latest release immediately.", stream: true })
    );
    expect(turn2.status).toBe(200);
    expect(turn2.headers["content-type"]).toContain("text/event-stream");
    expect(turn2.text).toContain('"type":"delta"');
    expect(turn2.text).toContain('"type":"sentence"');
    expect(turn2.text).toContain('"type":"done"');

    // Turn 3 hits maxTurns (3) cleanly without asking another unanswerable question
    const turn3 = await authed(
      request(app)
        .post(`/api/v1/voice/sessions/${sessionId}/turn`)
        .send({ text: "Then I verify error rates and add a regression test.", stream: false })
    );
    expect(turn3.status).toBe(200);
    expect(turn3.body.data.session.limitReached).toBe(true);

    // Turn 4 exceeds maxTurns (3)
    const turn4 = await authed(
      request(app)
        .post(`/api/v1/voice/sessions/${sessionId}/turn`)
        .send({ text: "One extra turn", stream: false })
    );
    expect(turn4.status).toBe(400);
    expect(turn4.body.code).toBe("VOICE_LIMIT_REACHED");

    // Finish session and get structured summary
    fetchMock.mockResolvedValueOnce(
      chatReply(
        JSON.stringify({
          headline: "Fast, calm incident triage under pressure.",
          strengths: ["Checked database load before guessing."],
          improvements: [{ point: "Verify canary rollback metrics.", fix: "Confirm error rate drops after rollback." }],
          nextSteps: ["Add query timeout alerts."],
          decisions: ["Inspected DB CPU first", "Rolled back latest deploy"],
          missedRisks: ["Did not check replica lag"],
        })
      )
    );
    const finishRes = await authed(
      request(app).post(`/api/v1/voice/sessions/${sessionId}/finish`)
    );
    expect(finishRes.status).toBe(200);
    expect(finishRes.body.data.session.status).toBe("FINISHED");
    expect(finishRes.body.data.session.summary).toMatchObject({
      headline: "Fast, calm incident triage under pressure.",
      decisions: ["Inspected DB CPU first", "Rolled back latest deploy"],
    });

    // Listing and ownership checks
    const listRes = await authed(request(app).get("/api/v1/voice/sessions?limit=5"));
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.sessions.some((s: { id: string }) => s.id === sessionId)).toBe(true);

    const otherUserRes = await authed(
      request(app).get(`/api/v1/voice/sessions/${sessionId}`),
      mentorToken
    );
    expect(otherUserRes.status).toBe(404);
  });

  it("abandons an active session and returns 501 for unconfigured TTS", async () => {
    const startRes = await authed(
      request(app)
        .post("/api/v1/voice/sessions")
        .send({ mode: "learn-new", title: "DNS basics" })
    );
    const sessionId = startRes.body.data.session.id as string;

    const abandonRes = await authed(
      request(app).post(`/api/v1/voice/sessions/${sessionId}/abandon`)
    );
    expect(abandonRes.status).toBe(200);
    expect(abandonRes.body.data.session.status).toBe("ABANDONED");

    const ttsRes = await authed(
      request(app).post("/api/v1/voice/tts").send({ text: "Hello learner." })
    );
    expect(ttsRes.status).toBe(501);
    expect(ttsRes.body.code).toBe("TTS_NOT_CONFIGURED");

    const prevGemini = env.GEMINI_API_KEY;
    const prevOpenAi = env.OPENAI_API_KEY;
    const prevTtsProvider = env.VOICE_TTS_PROVIDER;
    try {
      (env as { GEMINI_API_KEY?: string }).GEMINI_API_KEY = undefined;
      (env as { OPENAI_API_KEY?: string }).OPENAI_API_KEY = undefined;
      const sttDisabled = await authed(
        request(app)
          .post("/api/v1/voice/transcribe")
          .send({ audioBase64: Buffer.from("fake-webm-audio-payload").toString("base64"), mimeType: "audio/webm" })
      );
      expect(sttDisabled.status).toBe(501);
      expect(sttDisabled.body.code).toBe("STT_NOT_CONFIGURED");

      (env as { GEMINI_API_KEY?: string }).GEMINI_API_KEY = "test-gemini-key";
      (env as { VOICE_TTS_PROVIDER: string }).VOICE_TTS_PROVIDER = "gemini";
      fetchMock.mockResolvedValueOnce(
        jsonResp(200, {
          candidates: [
            {
              content: {
                parts: [
                  { text: "ignored-non-audio-part" },
                  { inlineData: { mimeType: "audio/L16;rate=24000", data: Buffer.from([0, 0, 1, 0]).toString("base64") } },
                ],
              },
            },
          ],
        })
      );
      const ttsOk = await authed(
        request(app).post("/api/v1/voice/tts").send({ text: "Hello learner." })
      );
      expect(ttsOk.status).toBe(200);
      expect(ttsOk.headers["content-type"]).toContain("audio/wav");

      fetchMock.mockResolvedValueOnce(
        jsonResp(200, { candidates: [{ content: { parts: [{ text: "Load balancers split traffic." }] } }] })
      );
      const sttOk = await authed(
        request(app)
          .post("/api/v1/voice/transcribe")
          .send({
            audioBase64: Buffer.from("fake-webm-audio-payload").toString("base64"),
            mimeType: "audio/webm",
            contextHint: "Topic: Load balancers",
          })
      );
      expect(sttOk.status).toBe(200);
      expect(sttOk.body.data).toEqual({ text: "Load balancers split traffic." });
    } finally {
      (env as { GEMINI_API_KEY?: string }).GEMINI_API_KEY = prevGemini;
      (env as { OPENAI_API_KEY?: string }).OPENAI_API_KEY = prevOpenAi;
      (env as { VOICE_TTS_PROVIDER: string }).VOICE_TTS_PROVIDER = prevTtsProvider;
    }
  });

  it("mints a locked Gemini Live ephemeral token without leaking rubrics and syncs live turns", async () => {
    const startRes = await authed(
      request(app)
        .post("/api/v1/voice/sessions")
        .send({ mode: "exercise", title: "Rate limiter live", blockId: exerciseBlockId, maxTurns: 4 })
    );
    expect(startRes.status).toBe(201);
    const liveSessionId = startRes.body.data.session.id as string;

    const prevGemini = env.GEMINI_API_KEY;
    try {
      (env as { GEMINI_API_KEY?: string }).GEMINI_API_KEY = undefined;
      const unconfigured = await authed(
        request(app).post(`/api/v1/voice/sessions/${liveSessionId}/live-token`).send({ voiceName: "Kore" })
      );
      expect(unconfigured.status).toBe(501);
      expect(unconfigured.body.code).toBe("VOICE_LIVE_NOT_CONFIGURED");

      (env as { GEMINI_API_KEY?: string }).GEMINI_API_KEY = "secret-live-gemini-key-9999";
      fetchMock.mockResolvedValueOnce(
        jsonResp(200, { name: "auth_tokens/mock-ephemeral-token-123" })
      );
      fetchMock.mockResolvedValueOnce(
        jsonResp(200, { name: "auth_tokens/mock-transcribe-token-123" })
      );
      const tokenRes = await authed(
        request(app).post(`/api/v1/voice/sessions/${liveSessionId}/live-token`).send({ voiceName: "Puck" })
      );
      expect(tokenRes.status).toBe(200);
      expect(tokenRes.body.data).toMatchObject({
        token: "auth_tokens/mock-ephemeral-token-123",
        voiceName: "Puck",
        transcribeModel: "gemini-3.5-transcribe-live",
      });
      expect(tokenRes.body.data.wsUrl).toContain("BidiGenerateContentConstrained");
      expect(tokenRes.body.data.transcribeWsUrl).toContain("mock-transcribe-token-123");
      expect(tokenRes.body.data.openingPrompt.length).toBeGreaterThan(0);
      expect(JSON.stringify(tokenRes.body)).not.toContain("secret-live-gemini-key-9999");
      expect(JSON.stringify(tokenRes.body)).not.toContain("SECRET-VOICE-RUBRIC-4455");

      // Resumed live token omits openingPrompt so GoAway rotation does not re-greet
      fetchMock.mockResolvedValueOnce(
        jsonResp(200, { name: "auth_tokens/mock-ephemeral-token-resumed" })
      );
      fetchMock.mockResolvedValueOnce(
        jsonResp(200, { name: "auth_tokens/mock-transcribe-token-resumed" })
      );
      const resumeRes = await authed(
        request(app)
          .post(`/api/v1/voice/sessions/${liveSessionId}/live-token`)
          .send({ voiceName: "Puck", resumeHandle: "resume-handle-abc123" })
      );
      expect(resumeRes.status).toBe(200);
      expect(resumeRes.body.data.openingPrompt).toBe("");
      const recentCalls = fetchMock.mock.calls.slice(-2);
      const primaryBody = (recentCalls[0]?.[1] as { body?: string } | undefined)?.body ?? "";
      const transcribeBody = (recentCalls[1]?.[1] as { body?: string } | undefined)?.body ?? "";
      expect(primaryBody).toContain('"handle":"resume-handle-abc123"');
      expect(primaryBody).toContain('"contextWindowCompression"');
      expect(primaryBody).toContain('"triggerTokens":32000');
      expect(primaryBody).toContain('"targetTokens":16000');
      expect(primaryBody).toContain('"endOfSpeechSensitivity":"END_SENSITIVITY_LOW"');
      expect(primaryBody).toContain('"prefixPaddingMs":300');
      expect(primaryBody).toContain('"silenceDurationMs":2200');
      expect(primaryBody).toContain('"mode":"smart"');
      expect(primaryBody).toContain('"languageCodes":["en-PK","en-IN","en-US"]');
      expect(transcribeBody).toContain('"model":"models/gemini-3.5-transcribe-live"');
      expect(transcribeBody).toContain('"mode":"verbatim"');
      expect(transcribeBody).toContain('"languageCodes":["en-PK","en-IN","en-US"]');
      expect(transcribeBody).toContain('"customVocabulary"');
      expect(transcribeBody).toContain('"load balancer"');

      // Sync finalized live turns and board update into DB
      const syncRes = await authed(
        request(app)
          .post(`/api/v1/voice/sessions/${liveSessionId}/sync`)
          .send({
            turns: [
              { role: "user", content: "I would use Redis sliding window counters.", at: "2026-12-06T00:00:01.000Z", inputKind: "voice" },
              { role: "assistant", content: "Good start. How would you handle race conditions?", at: "2026-12-06T00:00:02.000Z", inputKind: "voice" },
            ],
            board: {
              kind: "notes",
              title: "Rate limiter ideas",
              items: ["Redis sliding window", "Atomic Lua script"],
            },
          })
      );
      expect(syncRes.status).toBe(200);
      expect(syncRes.body.data.session.turnCount).toBe(1);
      expect(syncRes.body.data.session.board).toMatchObject({
        kind: "notes",
        title: "Rate limiter ideas",
      });
      expect(syncRes.body.data.session.transcript.some((t: { content: string }) => t.content.includes("Redis sliding window"))).toBe(true);
    } finally {
      (env as { GEMINI_API_KEY?: string }).GEMINI_API_KEY = prevGemini;
    }
  });
});
