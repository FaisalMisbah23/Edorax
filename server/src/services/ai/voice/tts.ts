import { env, voiceTtsConfigured } from "../../../config/env.js";
import { AppError } from "../../../utils/errors.js";

const TTS_TIMEOUT_MS = 20_000;

export type TtsAudioResult = {
  audio: Buffer;
  contentType: string;
};

/**
 * Optional server-side TTS synthesis for Voice AI replies.
 * Returns 501 TTS_NOT_CONFIGURED when VOICE_TTS_PROVIDER=none so the browser
 * falls back cleanly to built-in SpeechSynthesis without failing the call.
 */
export async function synthesizeVoiceSpeech(
  text: string,
  deps: { fetchImpl?: typeof fetch } = {}
): Promise<TtsAudioResult> {
  if (!voiceTtsConfigured) {
    throw new AppError("Server TTS is not configured.", 501, "TTS_NOT_CONFIGURED");
  }

  const fetchImpl = deps.fetchImpl ?? fetch;

  if (env.VOICE_TTS_PROVIDER === "openai" && env.OPENAI_API_KEY) {
    const response = await fetchImpl("https://api.openai.com/v1/audio/speech", {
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
      signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
    }).catch(() => {
      throw new AppError("Voice synthesis timed out.", 504, "TTS_UNAVAILABLE");
    });

    if (!response.ok) {
      throw new AppError("Voice synthesis failed.", 502, "TTS_UNAVAILABLE");
    }
    const audio = Buffer.from(await response.arrayBuffer());
    return { audio, contentType: "audio/mpeg" };
  }

  if (env.VOICE_TTS_PROVIDER === "elevenlabs" && env.ELEVENLABS_API_KEY) {
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(env.ELEVENLABS_VOICE_ID)}`;
    const response = await fetchImpl(url, {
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
      signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
    }).catch(() => {
      throw new AppError("Voice synthesis timed out.", 504, "TTS_UNAVAILABLE");
    });

    if (!response.ok) {
      throw new AppError("Voice synthesis failed.", 502, "TTS_UNAVAILABLE");
    }
    const audio = Buffer.from(await response.arrayBuffer());
    return { audio, contentType: "audio/mpeg" };
  }

  throw new AppError("Server TTS is not configured.", 501, "TTS_NOT_CONFIGURED");
}
