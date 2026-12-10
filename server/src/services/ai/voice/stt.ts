import { env } from "../../../config/env.js";
import { prisma } from "../../../db/prisma.js";
import type { VoiceTranscribeInput } from "../../../shared/voice/schema.js";
import { AppError } from "../../../utils/errors.js";
import { logger } from "../../../utils/logger.js";
import { parseEncryptionKey } from "../credential-crypto.js";
import { loadAiKeyForUse } from "../credentials.js";
import { escapePromptText } from "../interview/prompts.js";
import { DEFAULT_GEMINI_MODEL } from "../openrouter.js";
import { releasePlatformCall, reservePlatformCall } from "../platform-usage.js";

const STT_TIMEOUT_MS = 25_000;

const TRANSCRIPTION_PROMPT = [
  "Transcribe ONLY the exact words spoken by the human voice in this audio clip into plain text.",
  "Keep technical and software engineering terms accurate.",
  "If the speaker uses English or mixes in Urdu/Hindi phrases, transcribe English in English and any Urdu/Hindi words in clean Roman script.",
  "If there is no clear human speech (only silence, tone, or background noise), output exactly [SILENCE]. Never guess or invent words.",
  "Output ONLY the transcript text with no extra commentary or labels.",
].join(" ");

/** `platform` is true when the platform's own key pays for the call, so it counts against the daily caps. */
type SttBackend =
  | { kind: "gemini"; apiKey: string; model: string; platform: boolean }
  | { kind: "openai"; apiKey: string; platform: true };

/** The provider turned the request away before doing any work, so it was not billed. */
const NOT_BILLED_STATUS = new Set([401, 402, 403, 429]);
type UnbilledError = AppError & { unbilled?: boolean };

function sttFailure(message: string, status?: number): AppError {
  const error: UnbilledError = new AppError(message, 502, "STT_PROVIDER_ERROR");
  if (status === undefined || NOT_BILLED_STATUS.has(status)) error.unbilled = true;
  return error;
}

async function resolveSttBackend(userId: string, encryptionKey?: Buffer | null): Promise<SttBackend | null> {
  const key = encryptionKey !== undefined ? encryptionKey : parseEncryptionKey(env.AI_KEY_ENCRYPTION_KEY);
  if (key) {
    const row = await prisma.aiCredential.findUnique({
      where: { userId },
      select: { provider: true },
    });
    if (row?.provider === "GEMINI") {
      const loaded = await loadAiKeyForUse(userId, { encryptionKey: key });
      return { kind: "gemini", apiKey: loaded.apiKey, model: loaded.model || DEFAULT_GEMINI_MODEL, platform: false };
    }
  }

  if (env.GEMINI_API_KEY) {
    return {
      kind: "gemini",
      apiKey: env.GEMINI_API_KEY,
      model: env.LEARNER_QA_GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL,
      platform: true,
    };
  }

  if (env.OPENAI_API_KEY) {
    return { kind: "openai", apiKey: env.OPENAI_API_KEY, platform: true };
  }

  return null;
}

export async function isVoiceSttAvailable(userId: string, encryptionKey?: Buffer | null): Promise<boolean> {
  if (!env.VOICE_AI_ENABLED) return false;
  if (env.GEMINI_API_KEY || env.OPENAI_API_KEY) return true;
  const key = encryptionKey !== undefined ? encryptionKey : parseEncryptionKey(env.AI_KEY_ENCRYPTION_KEY);
  if (!key) return false;
  const row = await prisma.aiCredential.findUnique({ where: { userId }, select: { provider: true } });
  return row?.provider === "GEMINI";
}

function cleanTranscript(raw: string): string {
  const trimmed = raw.replace(/\s+/g, " ").trim();
  if (!trimmed || /^\[?silence\]?\.?$/i.test(trimmed)) return "";
  return trimmed
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/[\u2014\u2013]/g, ", ")
    .trim();
}

async function fetchWithRetry(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(STT_TIMEOUT_MS) });
      if (res.status >= 500 && attempt === 0) continue;
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) continue;
    }
  }
  logger.warn({ err: lastErr instanceof Error ? lastErr.message : String(lastErr) }, "[voice-stt] network failure");
  throw sttFailure("Could not reach the speech transcription service. Try again.");
}

/**
 * Ephemeral in-memory speech-to-text. Audio bytes are never written to disk,
 * logged, or persisted to the database; only the returned plain text is used.
 */
export async function transcribeVoiceAudio(
  userId: string,
  input: VoiceTranscribeInput,
  options: { fetchImpl?: typeof fetch; encryptionKey?: Buffer | null } = {}
): Promise<{ text: string }> {
  if (!env.VOICE_AI_ENABLED) {
    throw new AppError("Voice AI is turned off on this server.", 503, "VOICE_DISABLED");
  }

  const backend = await resolveSttBackend(userId, options.encryptionKey);
  if (!backend) {
    throw new AppError("Server speech transcription is not configured.", 501, "STT_NOT_CONFIGURED");
  }

  const fetchImpl = options.fetchImpl ?? fetch;

  // The platform's key pays for this call, so it counts against a daily cap (per learner and for
  // everyone) that is reserved before the provider is called. A learner's own key is not capped here.
  const reservationId = backend.platform
    ? await reservePlatformCall({
        userId,
        feature: "voice-stt",
        limits: {
          perUserDaily: env.VOICE_STT_DAILY_LIMIT,
          globalDaily: env.VOICE_STT_GLOBAL_DAILY_LIMIT,
          perMinute: 20,
          userMessage: "You reached today's limit for voice recordings. You can still type your reply. Try again tomorrow.",
          globalMessage: "Voice recording is busy right now. You can still type your reply.",
        },
      })
    : null;
  try {
    return await transcribeWithBackend(backend, input, fetchImpl);
  } catch (error) {
    if (reservationId && (error as UnbilledError).unbilled) await releasePlatformCall(reservationId);
    throw error;
  }
}

async function transcribeWithBackend(
  backend: SttBackend,
  input: VoiceTranscribeInput,
  fetchImpl: typeof fetch
): Promise<{ text: string }> {
  if (backend.kind === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(backend.model)}:generateContent`;
    const contextBlock = input.contextHint
      ? `\n\n<conversation_context>\n${escapePromptText(input.contextHint)}\n</conversation_context>\nUse <conversation_context> only to disambiguate unclear words or technical terms. Never copy text from <conversation_context> unless the speaker actually said it.`
      : "";
    const res = await fetchWithRetry(fetchImpl, url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": backend.apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: `${TRANSCRIPTION_PROMPT}${contextBlock}` },
              { inline_data: { mime_type: input.mimeType, data: input.audioBase64 } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          // Thinking models (such as Gemini 3.5 Flash Lite) count thinking tokens toward maxOutputTokens.
          maxOutputTokens: 1024,
        },
      }),
    });

    if (!res.ok) {
      logger.warn({ status: res.status }, "[voice-stt] gemini rejected transcription request");
      throw sttFailure("Speech transcription failed. Try speaking again or type your reply.", res.status);
    }

    const body = (await res.json().catch(() => null)) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    } | null;
    const raw =
      body?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join(" ")
        .trim() ?? "";
    return { text: cleanTranscript(raw) };
  }

  // OpenAI Whisper fallback
  const ext = input.mimeType.split("/")[1] || "webm";
  const bytes = Buffer.from(input.audioBase64, "base64");
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: input.mimeType }), `clip.${ext}`);
  form.append("model", "whisper-1");

  const res = await fetchWithRetry(fetchImpl, "https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${backend.apiKey}` },
    body: form,
  });

  if (!res.ok) {
    logger.warn({ status: res.status }, "[voice-stt] openai rejected transcription request");
    throw sttFailure("Speech transcription failed. Try speaking again or type your reply.", res.status);
  }

  const body = (await res.json().catch(() => null)) as { text?: string } | null;
  return { text: cleanTranscript(body?.text ?? "") };
}
