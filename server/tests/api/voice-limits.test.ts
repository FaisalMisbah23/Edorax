import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { prisma } from "../../src/db/prisma.js";
import { createCourseFixture } from "../helpers/fixtures.js";

// Abuse limits of the voice feature: every call that the platform's own key pays for is capped
// per learner and for the whole platform, and nothing a client sends can grow without bound.

const app = createApp();
let fx: Awaited<ReturnType<typeof createCourseFixture>>;

const jsonResp = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const ttsAudio = () =>
  jsonResp(200, {
    candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;rate=24000", data: Buffer.from([0, 0, 1, 0]).toString("base64") } }] } }],
  });
const sttText = () => jsonResp(200, { candidates: [{ content: { parts: [{ text: "Hello there." }] } }] });
const audioBody = { audioBase64: Buffer.from("fake-webm-audio-payload").toString("base64"), mimeType: "audio/webm" };

const fetchMock = vi.fn<typeof fetch>();
const authed = (req: request.Test) => req.set("Authorization", `Bearer ${fx.learnerToken}`);
const set = (key: string, value: unknown) => ((env as Record<string, unknown>)[key] = value);
const saved: Record<string, unknown> = {};
const KEYS = [
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
  "VOICE_TTS_PROVIDER",
  "VOICE_AI_ENABLED",
  "VOICE_TTS_DAILY_LIMIT",
  "VOICE_TTS_GLOBAL_DAILY_LIMIT",
  "VOICE_STT_DAILY_LIMIT",
  "VOICE_STT_GLOBAL_DAILY_LIMIT",
  "VOICE_LIVE_DAILY_LIMIT",
  "VOICE_LIVE_GLOBAL_DAILY_LIMIT",
  "VOICE_AI_DAILY_SESSIONS_LIMIT",
];

const used = (feature: string) => prisma.platformAiCall.count({ where: { userId: fx.learner.id, feature } });

beforeAll(async () => {
  fx = await createCourseFixture();
  vi.stubGlobal("fetch", fetchMock);
  // Sessions need an AI source. An OpenRouter key of the learner's own does not touch the Gemini paths under test.
  fetchMock.mockResolvedValueOnce(jsonResp(200, { data: { limit_remaining: null, is_free_tier: false } }));
  const credential = await authed(
    request(app).put("/api/v1/learner/ai-credential").send({ provider: "OPENROUTER", apiKey: "sk-or-v1-voice-limits-test-key-1234567890" })
  );
  expect(credential.status).toBe(200);
  fetchMock.mockReset();
  for (const key of KEYS) saved[key] = (env as Record<string, unknown>)[key];
});

beforeEach(async () => {
  set("GEMINI_API_KEY", "test-gemini-key");
  set("OPENAI_API_KEY", undefined);
  set("VOICE_TTS_PROVIDER", "gemini");
  set("VOICE_AI_ENABLED", true);
  await prisma.platformAiCall.deleteMany({ where: { userId: fx.learner.id } });
});

afterEach(() => {
  fetchMock.mockReset();
  for (const key of KEYS) set(key, saved[key]);
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await prisma.platformAiCall.deleteMany({ where: { userId: fx.learner.id } });
  await prisma.voiceSession.deleteMany({ where: { userId: fx.learner.id } });
  await prisma.aiCredential.deleteMany({ where: { userId: fx.learner.id } });
  await fx.cleanup();
});

describe("spoken replies (text to speech)", () => {
  const speak = () => authed(request(app).post("/api/v1/voice/tts").send({ text: "Hello learner." }));

  it("stops one learner at the daily cap, and everyone at the platform cap", async () => {
    set("VOICE_TTS_DAILY_LIMIT", 2);
    fetchMock.mockImplementation(async () => ttsAudio());
    expect((await speak()).status).toBe(200);
    expect((await speak()).status).toBe(200);
    const third = await speak();
    expect(third.status).toBe(429);
    expect(third.body.message).toMatch(/limit for spoken replies/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await used("voice-tts")).toBe(2);

    set("VOICE_TTS_DAILY_LIMIT", 100);
    set("VOICE_TTS_GLOBAL_DAILY_LIMIT", 0);
    const busy = await speak();
    expect(busy.status).toBe(503);
    expect(busy.body.code).toBe("AI_DAILY_CAP");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives the slot back when the provider refused, and keeps it when the provider may have billed", async () => {
    fetchMock.mockResolvedValueOnce(jsonResp(402, {}));
    expect((await speak()).status).toBe(502);
    expect(await used("voice-tts")).toBe(0);

    fetchMock.mockResolvedValue(jsonResp(500, {}));
    expect((await speak()).status).toBe(502);
    expect(await used("voice-tts")).toBe(1);
  });

  it("is off when voice AI is off, and does not count a server without speech set up", async () => {
    set("VOICE_AI_ENABLED", false);
    expect((await speak()).status).toBe(503);
    set("VOICE_AI_ENABLED", true);
    set("VOICE_TTS_PROVIDER", "none");
    expect((await speak()).status).toBe(501);
    expect(await used("voice-tts")).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("voice recordings (transcription)", () => {
  const transcribe = () => authed(request(app).post("/api/v1/voice/transcribe").send(audioBody));

  it("counts platform-paid transcription against a daily cap, and frees a refused call", async () => {
    set("VOICE_STT_DAILY_LIMIT", 1);
    fetchMock.mockResolvedValueOnce(sttText());
    expect((await transcribe()).status).toBe(200);
    const second = await transcribe();
    expect(second.status).toBe(429);
    expect(second.body.message).toMatch(/limit for voice recordings/);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await prisma.platformAiCall.deleteMany({ where: { userId: fx.learner.id } });
    fetchMock.mockResolvedValueOnce(jsonResp(401, {}));
    expect((await transcribe()).status).toBe(502);
    expect(await used("voice-stt")).toBe(0);
  });

  it("stops at the platform-wide cap before calling the provider", async () => {
    set("VOICE_STT_GLOBAL_DAILY_LIMIT", 0);
    const res = await transcribe();
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("AI_DAILY_CAP");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("sessions and live calls", () => {
  const start = (extra: Record<string, unknown> = {}) =>
    authed(request(app).post("/api/v1/voice/sessions").send({ mode: "learn-new", title: "DNS basics", resume: false, ...extra }));
  const liveToken = (sessionId: string) => authed(request(app).post(`/api/v1/voice/sessions/${sessionId}/live-token`).send({}));
  const mintOk = () => {
    fetchMock.mockResolvedValueOnce(jsonResp(200, { name: "auth_tokens/a" }));
    fetchMock.mockResolvedValueOnce(jsonResp(200, { name: "auth_tokens/b" }));
  };

  it("limits how many sessions one learner can start in a day", async () => {
    await prisma.voiceSession.deleteMany({ where: { userId: fx.learner.id } });
    set("VOICE_AI_DAILY_SESSIONS_LIMIT", 2);
    expect((await start()).status).toBe(201);
    expect((await start()).status).toBe(201);
    const third = await start();
    expect(third.status).toBe(429);
    expect(third.body.message).toMatch(/started a lot of voice sessions/);
  });

  it("keeps every session to 7 minutes, whatever the client or the mode asks for", async () => {
    const seconds = async (extra: Record<string, unknown>) => {
      const res = await start(extra);
      expect(res.status).toBe(201);
      const row = await prisma.voiceSession.findUniqueOrThrow({ where: { id: res.body.data.session.id as string } });
      return row.maxDurationSeconds;
    };
    expect(env.VOICE_AI_MAX_MINUTES).toBe(7);
    expect(await seconds({ maxMinutes: 20 })).toBe(420);
    expect(await seconds({ mode: "scenario", title: "Role play" })).toBeLessThanOrEqual(420);
    expect(await seconds({ maxMinutes: 3 })).toBe(180);
  });

  it("caps live calls per learner and counts them against the voice turn cap too", async () => {
    const sessionId = (await start()).body.data.session.id as string;
    set("VOICE_LIVE_DAILY_LIMIT", 1);
    mintOk();
    expect((await liveToken(sessionId)).status).toBe(200);
    expect(await used("voice-live")).toBe(1);
    expect(await used("voice-ai")).toBe(1);

    const again = await liveToken(sessionId);
    expect(again.status).toBe(429);
    expect(again.body.message).toMatch(/limit for live voice calls/);
    expect(await used("voice-ai")).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives both slots back when the token could not be minted", async () => {
    const sessionId = (await start()).body.data.session.id as string;
    fetchMock.mockResolvedValue(jsonResp(500, {}));
    expect((await liveToken(sessionId)).status).toBe(502);
    expect(await used("voice-live")).toBe(0);
    expect(await used("voice-ai")).toBe(0);
  });

  it("checks the live cap first, so a full live cap does not use a voice turn", async () => {
    const sessionId = (await start()).body.data.session.id as string;
    set("VOICE_LIVE_GLOBAL_DAILY_LIMIT", 0);
    const res = await liveToken(sessionId);
    expect(res.status).toBe(503);
    expect(await used("voice-ai")).toBe(0);
  });

  it("never lets a live token outlive the session's own time budget", async () => {
    const sessionId = (await start({ maxMinutes: 2 })).body.data.session.id as string;
    mintOk();
    const res = await liveToken(sessionId);
    expect(res.status).toBe(200);
    const left = new Date(res.body.data.expiresAt as string).getTime() - Date.now();
    expect(left).toBeLessThanOrEqual(2 * 60_000 + 30_000 + 2_000);
    expect(left).toBeGreaterThan(0);

    // An older session with almost no time left gets a token that dies with it.
    await prisma.voiceSession.update({ where: { id: sessionId }, data: { createdAt: new Date(Date.now() - 115_000) } });
    mintOk();
    const late = await liveToken(sessionId);
    expect(late.status).toBe(200);
    expect(new Date(late.body.data.expiresAt as string).getTime() - Date.now()).toBeLessThan(40_000);
  });

  it("rejects an oversized synced turn and stops storing past the transcript caps", async () => {
    const sessionId = (await start({ maxTurns: 2 })).body.data.session.id as string;
    const sync = (turns: Array<{ role: string; content: string }>) =>
      authed(
        request(app)
          .post(`/api/v1/voice/sessions/${sessionId}/sync`)
          .send({ turns: turns.map((t) => ({ ...t, at: new Date().toISOString(), inputKind: "voice" })) })
      );

    const tooLong = await sync([{ role: "assistant", content: "x".repeat(4_001) }]);
    expect(tooLong.status).toBe(400);

    // 60 characters of room is not the limit here: 4000 character turns hit the 60000 character cap.
    let last = tooLong;
    for (let batch = 0; batch < 3; batch += 1) {
      last = await sync(
        Array.from({ length: 10 }, (_, i) => ({ role: "assistant", content: `${batch}-${i}-${"y".repeat(3_990)}` }))
      );
      expect(last.status).toBe(200);
    }
    const transcript = last.body.data.session.transcript as Array<{ content: string }>;
    const chars = transcript.reduce((sum, t) => sum + t.content.length, 0);
    expect(chars).toBeLessThanOrEqual(60_000);
    expect(transcript.length).toBeLessThan(31);

    // Many short turns hit the entry cap (at least 60, six per allowed turn).
    for (let batch = 0; batch < 8; batch += 1) {
      last = await sync(Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? "user" : "assistant", content: `short ${batch} ${i}` })));
      expect(last.status).toBe(200);
    }
    expect((last.body.data.session.transcript as unknown[]).length).toBeLessThanOrEqual(60);
  });
});
