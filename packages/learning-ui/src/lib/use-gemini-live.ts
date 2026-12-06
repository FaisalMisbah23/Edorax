"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceBoardSchema, type VoiceBoard } from "../shared/voice/schema";
import type { VoiceLiveTokenResponse } from "../shared/voice/api";

export type GeminiLiveTurnPair = {
  userText: string;
  assistantText: string;
};

export type UseGeminiLiveOptions = {
  onTurnComplete?: (pair: GeminiLiveTurnPair) => void;
  onBoard?: (board: VoiceBoard) => void;
  onDisconnect?: (reason?: string) => void;
};

const PCM_WORKLET_CODE = `
class EdoraxPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.chunkSamples = 1600;
    this.out = new Int16Array(this.chunkSamples);
    this.outIdx = 0;
    this.phase = 0;
    this.sumSq = 0;
    this.sampleCount = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || channel.length === 0) return true;
    const ratio = sampleRate / this.targetRate;

    for (let i = 0; i < channel.length; i += 1) {
      const v = channel[i];
      this.sumSq += v * v;
      this.sampleCount += 1;
    }

    while (this.phase < channel.length) {
      const idx = Math.floor(this.phase);
      const frac = this.phase - idx;
      const s0 = channel[idx] || 0;
      const s1 = channel[idx + 1] !== undefined ? channel[idx + 1] : s0;
      const sample = s0 + (s1 - s0) * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      this.out[this.outIdx++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      if (this.outIdx >= this.chunkSamples) {
        const rms = this.sampleCount > 0 ? Math.sqrt(this.sumSq / this.sampleCount) : 0;
        const copy = this.out;
        this.out = new Int16Array(this.chunkSamples);
        this.outIdx = 0;
        this.sumSq = 0;
        this.sampleCount = 0;
        this.port.postMessage({ pcm: copy.buffer, level: Math.min(1, rms * 8) }, [copy.buffer]);
      }
      this.phase += ratio;
    }
    this.phase -= channel.length;
    return true;
  }
}
registerProcessor("edorax-pcm-processor", EdoraxPcmProcessor);
`;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function normalizeBoardFromToolArgs(rawArgs: Record<string, unknown>): VoiceBoard | null {
  const kind = rawArgs.kind;
  const title = typeof rawArgs.title === "string" ? rawArgs.title.trim() : "";
  if (!title || typeof kind !== "string") return null;

  let candidate: unknown = null;
  if (kind === "diagram" && Array.isArray(rawArgs.nodes)) {
    candidate = {
      kind: "diagram",
      title,
      nodes: rawArgs.nodes.map(String),
      ...(typeof rawArgs.highlightIndex === "number" ? { highlightIndex: rawArgs.highlightIndex } : {}),
      ...(typeof rawArgs.caption === "string" ? { caption: rawArgs.caption } : {}),
    };
  } else if (kind === "code" && Array.isArray(rawArgs.lines)) {
    candidate = {
      kind: "code",
      title,
      lines: rawArgs.lines.map(String),
    };
  } else if (kind === "terminal" && Array.isArray(rawArgs.lines)) {
    candidate = {
      kind: "terminal",
      title,
      lines: rawArgs.lines.map((entry) => {
        if (typeof entry === "string") {
          const isCmd = entry.trimStart().startsWith("$ ");
          return isCmd ? { prompt: true, text: entry.trimStart().slice(2) } : { text: entry };
        }
        return entry;
      }),
    };
  } else if (kind === "notes" && Array.isArray(rawArgs.items)) {
    candidate = {
      kind: "notes",
      title,
      items: rawArgs.items.map(String),
    };
  }

  const parsed = VoiceBoardSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function appendTranscriptPiece(prev: string, piece: string): string {
  if (!piece) return prev;
  if (!prev) return piece.trimStart();
  if (prev.endsWith(" ") || /^[\s.,!?;:'")]/.test(piece)) return `${prev}${piece}`;
  return `${prev}${piece}`;
}

export function useGeminiLive(options: UseGeminiLiveOptions = {}) {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveUserText, setLiveUserText] = useState("");
  const [liveAssistantText, setLiveAssistantText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const mutedRef = useRef(false);
  const onTurnCompleteRef = useRef(options.onTurnComplete);
  const onBoardRef = useRef(options.onBoard);
  const onDisconnectRef = useRef(options.onDisconnect);

  // Mic capture refs
  const streamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);

  // 24kHz playback refs
  const playCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  // Transcript accumulator refs for current turn
  const userTurnBufRef = useRef("");
  const assistantTurnBufRef = useRef("");
  const isOpeningTurnRef = useRef(true);

  useEffect(() => {
    onTurnCompleteRef.current = options.onTurnComplete;
    onBoardRef.current = options.onBoard;
    onDisconnectRef.current = options.onDisconnect;
  }, [options.onTurnComplete, options.onBoard, options.onDisconnect]);

  const clearPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.onended = null;
        source.stop();
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
    setSpeaking(false);
  }, []);

  const schedulePcm24k = useCallback((base64Pcm: string) => {
    if (mutedRef.current || typeof window === "undefined") return;
    const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!playCtxRef.current || playCtxRef.current.state === "closed") {
      playCtxRef.current = new AudioCtx({ sampleRate: 24_000 });
      nextPlayTimeRef.current = 0;
    }
    const ctx = playCtxRef.current;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const bytes = base64ToBytes(base64Pcm);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount === 0) return;

    const pcm16 = new Int16Array(bytes.buffer, bytes.byteOffset, sampleCount);
    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      float32[i] = pcm16[i] / 32768;
    }

    const buffer = ctx.createBuffer(1, sampleCount, 24_000);
    buffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, nextPlayTimeRef.current);
    nextPlayTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setSpeaking(true);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setSpeaking(false);
      }
    };
    source.start(startAt);
  }, []);

  const teardownMic = useCallback(() => {
    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
      workletNodeRef.current = null;
    }
    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }
    if (captureCtxRef.current) {
      void captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setAudioLevel(0);
    setMicActive(false);
  }, []);

  const stopMic = useCallback(
    (notifyStreamEnd = true) => {
      teardownMic();
      const ws = wsRef.current;
      if (notifyStreamEnd && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      }
    },
    [teardownMic]
  );

  const startMic = useCallback(
    async (deviceId?: string): Promise<boolean> => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      teardownMic();
      setError(null);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          },
        });
        streamRef.current = stream;

        const AudioCtx =
          window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) {
          throw new Error("Web Audio API is not available in this browser.");
        }

        const ctx = new AudioCtx();
        captureCtxRef.current = ctx;
        if (ctx.state === "suspended") {
          await ctx.resume();
        }

        const blob = new Blob([PCM_WORKLET_CODE], { type: "application/javascript" });
        const url = URL.createObjectURL(blob);
        workletUrlRef.current = url;
        await ctx.audioWorklet.addModule(url);

        const source = ctx.createMediaStreamSource(stream);
        const worklet = new AudioWorkletNode(ctx, "edorax-pcm-processor");
        workletNodeRef.current = worklet;

        worklet.port.onmessage = (event: MessageEvent<{ pcm: ArrayBuffer; level: number }>) => {
          setAudioLevel(event.data.level);
          const socket = wsRef.current;
          if (!socket || socket.readyState !== WebSocket.OPEN) return;
          const b64 = bytesToBase64(new Uint8Array(event.data.pcm));
          socket.send(
            JSON.stringify({
              realtimeInput: {
                audio: {
                  data: b64,
                  mimeType: "audio/pcm;rate=16000",
                },
              },
            })
          );
        };

        source.connect(worklet);
        setMicActive(true);
        return true;
      } catch {
        teardownMic();
        setError("Could not access the microphone. Allow mic permissions or type your response below.");
        return false;
      }
    },
    [teardownMic]
  );

  const sendText = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      const ws = wsRef.current;
      if (!cleaned || !ws || ws.readyState !== WebSocket.OPEN) return;
      clearPlayback();
      userTurnBufRef.current = cleaned;
      setLiveUserText(cleaned);
      ws.send(JSON.stringify({ realtimeInput: { text: cleaned } }));
    },
    [clearPlayback]
  );

  const setMuted = useCallback(
    (next: boolean) => {
      mutedRef.current = next;
      setMutedState(next);
      if (next) clearPlayback();
    },
    [clearPlayback]
  );

  const disconnect = useCallback(() => {
    teardownMic();
    clearPlayback();
    if (playCtxRef.current) {
      void playCtxRef.current.close().catch(() => {});
      playCtxRef.current = null;
    }
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close(1000, "Session ended");
      } catch {
        // Ignore close errors.
      }
    }
    userTurnBufRef.current = "";
    assistantTurnBufRef.current = "";
    setLiveUserText("");
    setLiveAssistantText("");
    setConnected(false);
    setConnecting(false);
  }, [clearPlayback, teardownMic]);

  const connect = useCallback(
    async (liveToken: VoiceLiveTokenResponse): Promise<boolean> => {
      disconnect();
      if (typeof window === "undefined" || typeof WebSocket === "undefined") return false;

      setConnecting(true);
      setError(null);
      isOpeningTurnRef.current = true;
      userTurnBufRef.current = "";
      assistantTurnBufRef.current = "";

      return new Promise<boolean>((resolve) => {
        let settled = false;
        const finishConnect = (ok: boolean) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          setConnecting(false);
          resolve(ok);
        };

        const ws = new WebSocket(liveToken.wsUrl);
        wsRef.current = ws;

        const timeout = setTimeout(() => {
          disconnect();
          finishConnect(false);
        }, 12_000);

        ws.onopen = () => {
          ws.send(JSON.stringify({ setup: { model: `models/${liveToken.model}` } }));
        };

        ws.onmessage = async (event: MessageEvent) => {
          let text: string;
          if (event.data instanceof Blob) {
            text = await event.data.text();
          } else if (event.data instanceof ArrayBuffer) {
            text = new TextDecoder().decode(event.data);
          } else {
            text = String(event.data);
          }

          let msg: {
            setupComplete?: unknown;
            serverContent?: {
              modelTurn?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string }; text?: string }> };
              inputTranscription?: { text?: string };
              outputTranscription?: { text?: string };
              interrupted?: boolean;
              turnComplete?: boolean;
            };
            toolCall?: {
              functionCalls?: Array<{ id: string; name: string; args?: Record<string, unknown> }>;
            };
          };
          try {
            msg = JSON.parse(text);
          } catch {
            return;
          }

          if (msg.setupComplete !== undefined) {
            setConnected(true);
            finishConnect(true);
            // Trigger the tutor's opening greeting in its locked neural voice.
            ws.send(
              JSON.stringify({
                clientContent: {
                  turns: [{ role: "user", parts: [{ text: liveToken.openingPrompt }] }],
                  turnComplete: true,
                },
              })
            );
            return;
          }

          if (msg.toolCall?.functionCalls?.length) {
            const functionResponses = msg.toolCall.functionCalls.map((call) => {
              if (call.name === "update_board" && call.args) {
                const board = normalizeBoardFromToolArgs(call.args);
                if (board) {
                  onBoardRef.current?.(board);
                }
              }
              return { id: call.id, name: call.name, response: { ok: true } };
            });
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
            }
          }

          const content = msg.serverContent;
          if (!content) return;

          if (content.interrupted) {
            clearPlayback();
          }

          if (content.modelTurn?.parts) {
            for (const part of content.modelTurn.parts) {
              if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/")) {
                schedulePcm24k(part.inlineData.data);
              }
            }
          }

          if (content.inputTranscription?.text) {
            userTurnBufRef.current = appendTranscriptPiece(userTurnBufRef.current, content.inputTranscription.text);
            setLiveUserText(userTurnBufRef.current.trim());
          }

          if (content.outputTranscription?.text) {
            assistantTurnBufRef.current = appendTranscriptPiece(
              assistantTurnBufRef.current,
              content.outputTranscription.text
            );
            setLiveAssistantText(assistantTurnBufRef.current.trim());
          }

          if (content.turnComplete) {
            const userFinal = userTurnBufRef.current.trim();
            const assistantFinal = assistantTurnBufRef.current.trim();
            userTurnBufRef.current = "";
            assistantTurnBufRef.current = "";
            setLiveUserText("");

            if (isOpeningTurnRef.current) {
              isOpeningTurnRef.current = false;
            } else if (userFinal || assistantFinal) {
              onTurnCompleteRef.current?.({ userText: userFinal, assistantText: assistantFinal });
            }
          }
        };

        ws.onerror = () => {
          setError("Live voice connection encountered an error.");
          finishConnect(false);
        };

        ws.onclose = (ev) => {
          teardownMic();
          clearPlayback();
          setConnected(false);
          if (!settled) {
            finishConnect(false);
          } else if (ev.code !== 1000) {
            onDisconnectRef.current?.(ev.reason || "Live voice connection closed.");
          }
        };
      });
    },
    [clearPlayback, disconnect, schedulePcm24k, teardownMic]
  );

  useEffect(() => disconnect, [disconnect]);

  return {
    connected,
    connecting,
    micActive,
    speaking,
    muted,
    audioLevel,
    liveUserText,
    liveAssistantText,
    error,
    connect,
    disconnect,
    startMic,
    stopMic,
    sendText,
    setMuted,
    interrupt: clearPlayback,
  };
}
