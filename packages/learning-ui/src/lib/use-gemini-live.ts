"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  onSessionRotate?: (resumeHandle: string) => void;
};

const ECHO_BLACKOUT_MS = 250;
const BARGE_IN_FADE_SEC = 0.04;
const SPEECH_LEVEL_THRESHOLD = 0.16;
const BARGE_IN_LEVEL_THRESHOLD = 0.45;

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
    this.active = false;
    this.port.onmessage = (event) => {
      const data = event.data || {};
      if (data.type === "active") {
        this.active = Boolean(data.value);
        if (!this.active) {
          this.flush();
        }
      } else if (data.type === "flush") {
        this.flush();
      }
    };
  }

  flush() {
    if (this.outIdx > 0) {
      const partial = this.out.slice(0, this.outIdx);
      const rms = this.sampleCount > 0 ? Math.sqrt(this.sumSq / this.sampleCount) : 0;
      this.out = new Int16Array(this.chunkSamples);
      this.outIdx = 0;
      this.sumSq = 0;
      this.sampleCount = 0;
      this.port.postMessage({ pcm: partial.buffer, level: Math.min(1, rms * 8), flushed: true }, [partial.buffer]);
    } else {
      this.port.postMessage({ flushed: true, level: 0 });
    }
  }

  process(inputs) {
    if (!this.active) return true;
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
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [isOpeningTurn, setIsOpeningTurn] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveUserText, setLiveUserText] = useState("");
  const [liveAssistantText, setLiveAssistantText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const connectSeqRef = useRef(0);
  const mutedRef = useRef(false);
  const onTurnCompleteRef = useRef(options.onTurnComplete);
  const onBoardRef = useRef(options.onBoard);
  const onDisconnectRef = useRef(options.onDisconnect);
  const onSessionRotateRef = useRef(options.onSessionRotate);

  // Warm mic capture refs
  const streamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const activeDeviceIdRef = useRef<string | undefined>(undefined);
  const pendingStreamEndRef = useRef(false);

  // 24kHz playback refs
  const playCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const speakingRef = useRef(false);

  // Turn-taking, echo blackout, and session resumption refs
  const userTurnBufRef = useRef("");
  const assistantTurnBufRef = useRef("");
  const isOpeningTurnRef = useRef(false);
  const userActedSinceLastReplyRef = useRef(false);
  const speechFrameCountRef = useRef(0);
  const echoBlackoutUntilRef = useRef(0);
  const resumeHandleRef = useRef<string | null>(null);
  const rotatingRef = useRef(false);

  useEffect(() => {
    onTurnCompleteRef.current = options.onTurnComplete;
    onBoardRef.current = options.onBoard;
    onDisconnectRef.current = options.onDisconnect;
    onSessionRotateRef.current = options.onSessionRotate;
  }, [options.onTurnComplete, options.onBoard, options.onDisconnect, options.onSessionRotate]);

  const clearPlayback = useCallback((immediate = false) => {
    const sources = Array.from(activeSourcesRef.current);
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
    speakingRef.current = false;
    setSpeaking(false);

    const ctx = playCtxRef.current;
    const oldGain = masterGainRef.current;
    masterGainRef.current = null;

    if (!immediate && ctx && ctx.state === "running" && oldGain && sources.length > 0) {
      const now = ctx.currentTime;
      try {
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(oldGain.gain.value, now);
        oldGain.gain.linearRampToValueAtTime(0, now + BARGE_IN_FADE_SEC);
      } catch {
        // Ignore ramp errors on closing context.
      }
      for (const source of sources) {
        source.onended = null;
      }
      setTimeout(() => {
        for (const source of sources) {
          try {
            source.stop();
          } catch {
            // Ignore already-stopped nodes.
          }
        }
        try {
          oldGain.disconnect();
        } catch {
          // Ignore disconnect errors.
        }
      }, Math.ceil(BARGE_IN_FADE_SEC * 1000) + 5);
      return;
    }

    for (const source of sources) {
      try {
        source.onended = null;
        source.stop();
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    if (oldGain) {
      try {
        oldGain.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
  }, []);

  const schedulePcm24k = useCallback((base64Pcm: string) => {
    if (mutedRef.current || typeof window === "undefined") return;
    const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!playCtxRef.current || playCtxRef.current.state === "closed") {
      playCtxRef.current = new AudioCtx({ sampleRate: 24_000 });
      masterGainRef.current = null;
      nextPlayTimeRef.current = 0;
    }
    const ctx = playCtxRef.current;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    if (!masterGainRef.current) {
      const gain = ctx.createGain();
      gain.gain.value = 1;
      gain.connect(ctx.destination);
      masterGainRef.current = gain;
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
    source.connect(masterGainRef.current);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.005, nextPlayTimeRef.current);
    nextPlayTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    speakingRef.current = true;
    setSpeaking(true);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        speakingRef.current = false;
        setSpeaking(false);
        echoBlackoutUntilRef.current = Date.now() + ECHO_BLACKOUT_MS;
      }
    };
    source.start(startAt);
  }, []);

  const teardownMic = useCallback(() => {
    pendingStreamEndRef.current = false;
    activeDeviceIdRef.current = undefined;
    speechFrameCountRef.current = 0;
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

  const markLearnerActed = useCallback(() => {
    if (isOpeningTurnRef.current) {
      isOpeningTurnRef.current = false;
      setIsOpeningTurn(false);
      assistantTurnBufRef.current = "";
      setLiveAssistantText("");
    }
    userActedSinceLastReplyRef.current = true;
  }, []);

  const stopMic = useCallback(
    (notifyStreamEnd = true) => {
      setMicActive(false);
      setAudioLevel(0);
      speechFrameCountRef.current = 0;
      if (notifyStreamEnd) {
        markLearnerActed();
        setAwaitingReply(true);
      }

      const worklet = workletNodeRef.current;
      if (worklet) {
        pendingStreamEndRef.current = notifyStreamEnd;
        // Pause and flush trailing <100ms PCM samples cleanly before sending audioStreamEnd.
        worklet.port.postMessage({ type: "active", value: false });
        return;
      }

      const ws = wsRef.current;
      if (notifyStreamEnd && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      }
    },
    [markLearnerActed]
  );

  const startMic = useCallback(
    async (deviceId?: string): Promise<boolean> => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      setError(null);
      setAwaitingReply(false);
      speechFrameCountRef.current = 0;

      // Fast path: reuse warm mic pipeline with 0ms startup latency when device has not changed.
      if (
        workletNodeRef.current &&
        streamRef.current &&
        streamRef.current.active &&
        activeDeviceIdRef.current === deviceId
      ) {
        if (captureCtxRef.current?.state === "suspended") {
          await captureCtxRef.current.resume().catch(() => {});
        }
        pendingStreamEndRef.current = false;
        workletNodeRef.current.port.postMessage({ type: "active", value: true });
        setMicActive(true);
        return true;
      }

      teardownMic();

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
        activeDeviceIdRef.current = deviceId;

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

        worklet.port.onmessage = (event: MessageEvent<{ pcm?: ArrayBuffer; level: number; flushed?: boolean }>) => {
          const level = event.data.level;
          setAudioLevel(level);
          const socket = wsRef.current;

          const inEchoGuard = speakingRef.current || Date.now() < echoBlackoutUntilRef.current;
          const allowPcmPacket = Boolean(event.data.flushed) || !inEchoGuard || level >= BARGE_IN_LEVEL_THRESHOLD;

          if (!inEchoGuard && level >= SPEECH_LEVEL_THRESHOLD) {
            speechFrameCountRef.current += 1;
            if (speechFrameCountRef.current >= 2) {
              markLearnerActed();
            }
          } else if (inEchoGuard && level >= BARGE_IN_LEVEL_THRESHOLD) {
            markLearnerActed();
          } else {
            speechFrameCountRef.current = 0;
          }

          if (allowPcmPacket && event.data.pcm && socket && socket.readyState === WebSocket.OPEN) {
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
          }
          if (event.data.flushed && pendingStreamEndRef.current) {
            pendingStreamEndRef.current = false;
            if (socket && socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
            }
          }
        };

        source.connect(worklet);
        worklet.port.postMessage({ type: "active", value: true });
        setMicActive(true);
        return true;
      } catch {
        teardownMic();
        setError("Could not access the microphone. Allow mic permissions or type your response below.");
        return false;
      }
    },
    [markLearnerActed, teardownMic]
  );

  const sendText = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      const ws = wsRef.current;
      if (!cleaned || !ws || ws.readyState !== WebSocket.OPEN) return;
      clearPlayback(false);
      markLearnerActed();
      userTurnBufRef.current = cleaned;
      setLiveUserText(cleaned);
      setAwaitingReply(true);
      ws.send(JSON.stringify({ realtimeInput: { text: cleaned } }));
    },
    [clearPlayback, markLearnerActed]
  );

  const setMuted = useCallback(
    (next: boolean) => {
      mutedRef.current = next;
      setMutedState(next);
      if (next) clearPlayback(false);
    },
    [clearPlayback]
  );

  const interrupt = useCallback(() => {
    clearPlayback(false);
  }, [clearPlayback]);

  const disconnect = useCallback(() => {
    connectSeqRef.current += 1;
    teardownMic();
    clearPlayback(true);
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
    isOpeningTurnRef.current = false;
    userActedSinceLastReplyRef.current = false;
    echoBlackoutUntilRef.current = 0;
    resumeHandleRef.current = null;
    rotatingRef.current = false;
    setIsOpeningTurn(false);
    setLiveUserText("");
    setLiveAssistantText("");
    setAwaitingReply(false);
    setConnected(false);
    setConnecting(false);
  }, [clearPlayback, teardownMic]);

  const connect = useCallback(
    async (liveToken: VoiceLiveTokenResponse): Promise<boolean> => {
      disconnect();
      if (typeof window === "undefined" || typeof WebSocket === "undefined") return false;

      const seq = connectSeqRef.current;
      const openingPrompt = liveToken.openingPrompt.trim();
      const hasOpening = openingPrompt.length > 0;
      setConnecting(true);
      setError(null);
      isOpeningTurnRef.current = hasOpening;
      setIsOpeningTurn(hasOpening);
      userActedSinceLastReplyRef.current = false;
      userTurnBufRef.current = "";
      assistantTurnBufRef.current = "";
      setLiveUserText("");
      setLiveAssistantText("");

      return new Promise<boolean>((resolve) => {
        let settled = false;
        const finishConnect = (ok: boolean) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          if (connectSeqRef.current === seq) {
            setConnecting(false);
          }
          resolve(ok);
        };

        const ws = new WebSocket(liveToken.wsUrl);
        wsRef.current = ws;

        const timeout = setTimeout(() => {
          if (connectSeqRef.current === seq) disconnect();
          finishConnect(false);
        }, 12_000);

        ws.onopen = () => {
          if (connectSeqRef.current !== seq) {
            ws.close(1000, "Superseded");
            return;
          }
          ws.send(JSON.stringify({ setup: { model: `models/${liveToken.model}` } }));
        };

        ws.onmessage = async (event: MessageEvent) => {
          if (connectSeqRef.current !== seq) return;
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
            sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
            goAway?: { timeLeft?: string };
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
            rotatingRef.current = false;
            setConnected(true);
            finishConnect(true);
            if (hasOpening) {
              setAwaitingReply(true);
              ws.send(
                JSON.stringify({
                  clientContent: {
                    turns: [{ role: "user", parts: [{ text: openingPrompt }] }],
                    turnComplete: true,
                  },
                })
              );
            } else {
              setAwaitingReply(false);
            }
            return;
          }

          if (msg.sessionResumptionUpdate?.newHandle && msg.sessionResumptionUpdate.resumable !== false) {
            resumeHandleRef.current = msg.sessionResumptionUpdate.newHandle;
          }

          if (msg.goAway !== undefined && resumeHandleRef.current && !rotatingRef.current) {
            rotatingRef.current = true;
            onSessionRotateRef.current?.(resumeHandleRef.current);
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
            clearPlayback(false);
            setAwaitingReply(false);
          }

          if (content.inputTranscription?.text) {
            if (content.inputTranscription.text.trim()) {
              markLearnerActed();
            }
            userTurnBufRef.current = appendTranscriptPiece(userTurnBufRef.current, content.inputTranscription.text);
            setLiveUserText(userTurnBufRef.current.trim());
          }

          // Block unsolicited proactive audio/text after the opening turn if the learner has not spoken or typed.
          const allowAssistantOutput = isOpeningTurnRef.current || userActedSinceLastReplyRef.current;

          if (content.modelTurn?.parts && allowAssistantOutput) {
            for (const part of content.modelTurn.parts) {
              if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/")) {
                setAwaitingReply(false);
                schedulePcm24k(part.inlineData.data);
              }
            }
          }

          if (content.outputTranscription?.text && allowAssistantOutput) {
            setAwaitingReply(false);
            assistantTurnBufRef.current = appendTranscriptPiece(
              assistantTurnBufRef.current,
              content.outputTranscription.text
            );
            setLiveAssistantText(assistantTurnBufRef.current.trim());
          }

          if (content.turnComplete) {
            setAwaitingReply(false);
            const userFinal = userTurnBufRef.current.trim();
            const assistantFinal = assistantTurnBufRef.current.trim();

            if (isOpeningTurnRef.current) {
              isOpeningTurnRef.current = false;
              setIsOpeningTurn(false);
              userActedSinceLastReplyRef.current = false;
              assistantTurnBufRef.current = "";
              setLiveAssistantText("");
              return;
            }

            if (!allowAssistantOutput) {
              assistantTurnBufRef.current = "";
              setLiveAssistantText("");
              return;
            }

            // Only finalize and clear once the assistant reply has arrived so user text never disappears mid-turn.
            if (assistantFinal) {
              userTurnBufRef.current = "";
              assistantTurnBufRef.current = "";
              userActedSinceLastReplyRef.current = false;
              setLiveUserText("");
              setLiveAssistantText("");
              onTurnCompleteRef.current?.({ userText: userFinal, assistantText: assistantFinal });
            }
          }
        };

        ws.onerror = () => {
          if (connectSeqRef.current !== seq) return;
          setError("Live voice connection encountered an error.");
          setAwaitingReply(false);
          finishConnect(false);
        };

        ws.onclose = (ev) => {
          if (connectSeqRef.current !== seq) return;
          teardownMic();
          clearPlayback(true);
          setAwaitingReply(false);
          setConnected(false);
          if (!settled) {
            finishConnect(false);
          } else if (ev.code !== 1000) {
            onDisconnectRef.current?.(ev.reason || "Live voice connection closed.");
          }
        };
      });
    },
    [clearPlayback, disconnect, markLearnerActed, schedulePcm24k, teardownMic]
  );

  useEffect(() => disconnect, [disconnect]);

  return useMemo(
    () => ({
      connected,
      connecting,
      micActive,
      awaitingReply,
      speaking,
      isOpeningTurn,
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
      interrupt,
    }),
    [
      audioLevel,
      awaitingReply,
      connect,
      connected,
      connecting,
      disconnect,
      error,
      interrupt,
      isOpeningTurn,
      liveAssistantText,
      liveUserText,
      micActive,
      muted,
      sendText,
      setMuted,
      speaking,
      startMic,
      stopMic,
    ]
  );
}
