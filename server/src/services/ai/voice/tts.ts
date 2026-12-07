import { env, isVoiceTtsConfigured } from "../../../config/env.js";
import { AppError } from "../../../utils/errors.js";

const TTS_TIMEOUT_MS = 25_000;

export type TtsAudioResult = {
  audio: Buffer;
  contentType: string;
};

function wrapPcmAsWav(pcm: Buffer, sampleRate = 24_000): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function fetchWithRetry(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TTS_TIMEOUT_MS) });
      if (response.status >= 500 && attempt === 0) continue;
      return response;
    } catch {
      if (attempt === 0) continue;
    }
  }
  throw new AppError("Voice synthesis timed out.", 504, "TTS_UNAVAILABLE");
}

/**
 * Optional server-side TTS synthesis for Voice AI replies.
 * Returns 501 TTS_NOT_CONFIGURED when VOICE_TTS_PROVIDER=none so the browser
 * falls back cleanly to built-in SpeechSynthesis without failing the call.
 */
export async function synthesizeVoiceSpeech(
  text: string,
  deps: { fetchImpl?: typeof fetch } = {}
): Promise<TtsAudioResult> {
  if (!isVoiceTtsConfigured()) {
    throw new AppError("Server TTS is not configured.", 501, "TTS_NOT_CONFIGURED");
  }

  const fetchImpl = deps.fetchImpl ?? fetch;

  if (env.VOICE_TTS_PROVIDER === "gemini" && env.GEMINI_API_KEY) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_TTS_MODEL)}:generateContent`;
    const response = await fetchWithRetry(fetchImpl, url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: env.GEMINI_TTS_VOICE,
              },
            },
          },
        },
      }),
    });

    if (!response.ok) {
      throw new AppError("Voice synthesis failed.", 502, "TTS_UNAVAILABLE");
    }

    const body = (await response.json().catch(() => null)) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }>;
        };
      }>;
    } | null;

    const inline = body?.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      throw new AppError("Voice synthesis returned no audio.", 502, "TTS_UNAVAILABLE");
    }

    const rawBytes = Buffer.from(inline.data, "base64");
    const mime = (inline.mimeType ?? "audio/wav").toLowerCase();
    if (mime.includes("l16") || mime.includes("pcm")) {
      const rateMatch = /rate=(\d+)/.exec(mime);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24_000;
      return { audio: wrapPcmAsWav(rawBytes, sampleRate), contentType: "audio/wav" };
    }
    return { audio: rawBytes, contentType: mime.split(";")[0] || "audio/wav" };
  }

  if (env.VOICE_TTS_PROVIDER === "openai" && env.OPENAI_API_KEY) {
    const response = await fetchWithRetry(fetchImpl, "https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: env.OPENAI_TTS_VOICE,
        input: text,
        response_format: "mp3",
      }),
    });

    if (!response.ok) {
      throw new AppError("Voice synthesis failed.", 502, "TTS_UNAVAILABLE");
    }
    const audio = Buffer.from(await response.arrayBuffer());
    return { audio, contentType: "audio/mpeg" };
  }

  if (env.VOICE_TTS_PROVIDER === "elevenlabs" && env.ELEVENLABS_API_KEY) {
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(env.ELEVENLABS_VOICE_ID)}`;
    const response = await fetchWithRetry(fetchImpl, url, {
      method: "POST",
      headers: {
        "xi-api-key": env.ELEVENLABS_API_KEY,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_turbo_v2_5",
      }),
    });

    if (!response.ok) {
      throw new AppError("Voice synthesis failed.", 502, "TTS_UNAVAILABLE");
    }
    const audio = Buffer.from(await response.arrayBuffer());
    return { audio, contentType: "audio/mpeg" };
  }

  throw new AppError("Server TTS is not configured.", 501, "TTS_NOT_CONFIGURED");
}
