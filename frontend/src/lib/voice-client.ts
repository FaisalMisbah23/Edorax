import { ApiError, apiFetch, apiHeaders, fetchApiResponse, parseApiResponse } from "@/lib/api-client";
import type {
  VoiceLiveTokenResponse,
  VoiceSessionListResponse,
  VoiceSessionResult,
  VoiceSessionView,
  VoiceStatusResponse,
  VoiceStreamEvent,
  VoiceTranscribeResponse,
} from "@/shared/voice/api";
import {
  VOICE_STT_MIME_TYPES,
  type StartVoiceSessionInput,
  type VoiceBoard,
  type VoiceLiveVoiceName,
  type VoiceTurn,
} from "@/shared/voice/schema";

export async function getVoiceStatus(): Promise<VoiceStatusResponse> {
  return apiFetch<VoiceStatusResponse>("/api/v1/voice/status");
}

export async function listVoiceSessions(limit = 10): Promise<VoiceSessionView[]> {
  const data = await apiFetch<VoiceSessionListResponse>(`/api/v1/voice/sessions?limit=${limit}`);
  return data.sessions;
}

export async function startVoiceSession(input: StartVoiceSessionInput): Promise<VoiceSessionView> {
  const data = await apiFetch<VoiceSessionResult>("/api/v1/voice/sessions", {
    method: "POST",
    json: input,
  });
  return data.session;
}

export async function getVoiceSession(sessionId: string): Promise<VoiceSessionView> {
  const data = await apiFetch<VoiceSessionResult>(`/api/v1/voice/sessions/${encodeURIComponent(sessionId)}`);
  return data.session;
}

export async function finishVoiceSession(sessionId: string): Promise<VoiceSessionView> {
  const data = await apiFetch<VoiceSessionResult>(
    `/api/v1/voice/sessions/${encodeURIComponent(sessionId)}/finish`,
    { method: "POST" }
  );
  return data.session;
}

export async function abandonVoiceSession(sessionId: string): Promise<VoiceSessionView> {
  const data = await apiFetch<VoiceSessionResult>(
    `/api/v1/voice/sessions/${encodeURIComponent(sessionId)}/abandon`,
    { method: "POST" }
  );
  return data.session;
}

export async function streamVoiceTurn(input: {
  sessionId: string;
  text: string;
  signal?: AbortSignal;
  onDelta?: (textSoFar: string) => void;
  onSentence?: (sentence: string) => void;
  onBoard?: (board: VoiceBoard) => void;
}): Promise<VoiceSessionView> {
  const response = await fetchApiResponse(
    `/api/v1/voice/sessions/${encodeURIComponent(input.sessionId)}/turn`,
    {
      method: "POST",
      signal: input.signal,
      headers: {
        ...apiHeaders({ json: true }),
        Accept: "text/event-stream, application/json",
      },
      body: JSON.stringify({ text: input.text, stream: true }),
    }
  );

  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok || !contentType.includes("text/event-stream") || !response.body) {
    const data = await parseApiResponse<VoiceSessionResult>(response);
    return data.session;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";
  let finalSession: VoiceSessionView | null = null;

  const processFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      let event: VoiceStreamEvent;
      try {
        event = JSON.parse(payload) as VoiceStreamEvent;
      } catch {
        continue;
      }
      if (event.type === "delta") {
        accumulated += event.text;
        input.onDelta?.(accumulated);
      } else if (event.type === "sentence") {
        input.onSentence?.(event.text);
      } else if (event.type === "board") {
        input.onBoard?.(event.board);
      } else if (event.type === "done") {
        finalSession = event.session;
      } else if (event.type === "error") {
        throw new ApiError(event.message, 502, event.code);
      }
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let separatorIndex = buffer.indexOf("\n\n");
    while (separatorIndex !== -1) {
      const frame = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      processFrame(frame);
      separatorIndex = buffer.indexOf("\n\n");
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    processFrame(buffer);
  }

  if (!finalSession) {
    throw new Error("Voice reply stopped before finishing. Try sending your turn again.");
  }
  return finalSession;
}

let serverTtsDisabled = false;

export async function fetchVoiceTtsAudio(text: string, signal: AbortSignal): Promise<Blob | null> {
  if (serverTtsDisabled) return null;
  try {
    const response = await fetchApiResponse("/api/v1/voice/tts", {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "audio/wav, audio/mpeg, application/json",
      },
      body: JSON.stringify({ text }),
    });
    if (response.status === 501) {
      serverTtsDisabled = true;
      return null;
    }
    if (!response.ok) return null;
    const type = response.headers.get("content-type") ?? "";
    if (!type.startsWith("audio/")) return null;
    return await response.blob();
  } catch {
    return null;
  }
}

function normalizeAudioMime(raw: string): (typeof VOICE_STT_MIME_TYPES)[number] {
  const base = raw.split(";")[0]?.trim().toLowerCase() ?? "";
  if ((VOICE_STT_MIME_TYPES as readonly string[]).includes(base)) {
    return base as (typeof VOICE_STT_MIME_TYPES)[number];
  }
  return "audio/webm";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read recorded audio."));
    reader.readAsDataURL(blob);
  });
}

export async function transcribeVoiceAudio(blob: Blob, contextHint?: string): Promise<string> {
  const audioBase64 = await blobToBase64(blob);
  const mimeType = normalizeAudioMime(blob.type);
  const data = await apiFetch<VoiceTranscribeResponse>("/api/v1/voice/transcribe", {
    method: "POST",
    json: { audioBase64, mimeType, ...(contextHint ? { contextHint: contextHint.slice(0, 400) } : {}) },
  });
  return data.text;
}

export async function requestVoiceLiveToken(
  sessionId: string,
  voiceName?: VoiceLiveVoiceName,
  resumeHandle?: string
): Promise<VoiceLiveTokenResponse> {
  return apiFetch<VoiceLiveTokenResponse>(
    `/api/v1/voice/sessions/${encodeURIComponent(sessionId)}/live-token`,
    {
      method: "POST",
      json: {
        ...(voiceName ? { voiceName } : {}),
        ...(resumeHandle ? { resumeHandle } : {}),
      },
    }
  );
}

export async function syncVoiceLiveTurns(
  sessionId: string,
  turns: VoiceTurn[],
  board?: VoiceBoard | null
): Promise<VoiceSessionView> {
  const data = await apiFetch<VoiceSessionResult>(
    `/api/v1/voice/sessions/${encodeURIComponent(sessionId)}/sync`,
    {
      method: "POST",
      json: { turns, ...(board !== undefined ? { board } : {}) },
    }
  );
  return data.session;
}
