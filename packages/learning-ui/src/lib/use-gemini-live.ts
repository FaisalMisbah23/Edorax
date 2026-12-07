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
  onDisconnect?: (reason?: string, resumeHandle?: string | null) => void;
  onSessionRotate?: (resumeHandle: string) => void;
};

const CONNECT_TIMEOUT_MS = 15_000;

// Anti-aliased boxcar downsampler: averages every hardware->16kHz window to remove >8kHz noise aliasing.
const PCM_CAPTURE_WORKLET_CODE = `
class EdoraxPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.chunkSamples = 1600;
    this.out = new Int16Array(this.chunkSamples);
    this.outIdx = 0;
    this.phase = 0;
    this.acc = 0;
    this.accCount = 0;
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
    this.acc = 0;
    this.accCount = 0;
    this.phase = 0;
    if (this.outIdx > 0) {
      const partial = this.out.slice(0, this.outIdx);
      const rms = this.sampleCount > 0 ? Math.sqrt(this.sumSq / this.sampleCount) : 0;
      this.out = new Int16Array(this.chunkSamples);
      this.outIdx = 0;
      this.sumSq = 0;
      this.sampleCount = 0;
      this.port.postMessage({ pcm: partial.buffer, level: Math.min(1, rms * 8), flushed: true }, [partial.buffer]);
    } else {
      this.sumSq = 0;
      this.sampleCount = 0;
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
      this.acc += v;
      this.accCount += 1;
      this.phase += 1;

      while (this.phase >= ratio) {
        const avg = this.accCount > 0 ? this.acc / this.accCount : v;
        const clamped = Math.max(-1, Math.min(1, avg));
        this.out[this.outIdx++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
        this.acc = 0;
        this.accCount = 0;
        this.phase -= ratio;

        if (this.outIdx >= this.chunkSamples) {
          const rms = this.sampleCount > 0 ? Math.sqrt(this.sumSq / this.sampleCount) : 0;
          const copy = this.out;
          this.out = new Int16Array(this.chunkSamples);
          this.outIdx = 0;
          this.sumSq = 0;
          this.sampleCount = 0;
          this.port.postMessage({ pcm: copy.buffer, level: Math.min(1, rms * 8) }, [copy.buffer]);
        }
      }
    }
    return true;
  }
}
registerProcessor("edorax-pcm-processor", EdoraxPcmProcessor);
`;

// Dedicated real-time ring-buffer playback worklet with 43.6s ring capacity (zero burst overflow),
// adaptive jitter buffering (500ms initial -> 900ms/1300ms underflow recovery -> decays to 350ms),
// 24kHz->hardware linear resampler, click-free fades, and 25Hz output RMS level metering.
const PCM_PLAYBACK_WORKLET_CODE = `
class EdoraxPlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 1048576;
    this.mask = this.size - 1;
    this.buf = new Float32Array(this.size);
    this.readIdx = 0;
    this.writeIdx = 0;
    this.frac = 0;
    this.sourceRate = 24000;
    this.minBaseWatermark = 8400;
    this.maxBaseWatermark = 21600;
    this.baseWatermark = 12000;
    this.watermark = this.baseWatermark;
    this.underflowsThisTurn = 0;
    this.priming = true;
    this.turnComplete = false;
    this.fadingOut = false;
    this.gain = 0;
    this.fadeInStep = 1 / Math.max(1, Math.round(sampleRate * 0.015));
    this.fadeOutStep = 1 / Math.max(1, Math.round(sampleRate * 0.025));
    this.levelSumSq = 0;
    this.levelCount = 0;
    this.levelEmitEvery = Math.max(128, Math.round(sampleRate * 0.04));
    this.lastLevelNonZero = false;

    this.port.onmessage = (event) => {
      const data = event.data || {};
      if (data.type === "append" && data.samples) {
        if (this.fadingOut) {
          this.resetHard();
        }
        this.turnComplete = false;
        this.pushSamples(data.samples);
        if (this.priming && this.available() >= this.watermark) {
          this.priming = false;
        }
      } else if (data.type === "turnComplete") {
        this.turnComplete = true;
        if (this.priming && this.available() > 0) {
          this.priming = false;
        } else if (this.available() === 0 && !this.fadingOut) {
          this.finishTurnCleanly();
        }
      } else if (data.type === "clear") {
        if (!this.priming && this.available() > 0 && this.gain > 0.001) {
          this.fadingOut = true;
        } else {
          this.resetHard();
          this.emitZeroLevel();
        }
      } else if (data.type === "reset") {
        this.resetHard();
        this.emitZeroLevel();
      }
    };
  }

  available() {
    return (this.writeIdx - this.readIdx) & this.mask;
  }

  emitZeroLevel() {
    this.levelSumSq = 0;
    this.levelCount = 0;
    if (this.lastLevelNonZero) {
      this.lastLevelNonZero = false;
      this.port.postMessage({ type: "level", value: 0 });
    }
  }

  finishTurnCleanly() {
    if (this.underflowsThisTurn === 0) {
      this.baseWatermark = Math.max(this.minBaseWatermark, this.baseWatermark - 2400);
    }
    this.resetHard();
    this.emitZeroLevel();
    this.port.postMessage({ type: "drained" });
  }

  resetHard() {
    this.readIdx = 0;
    this.writeIdx = 0;
    this.frac = 0;
    this.underflowsThisTurn = 0;
    this.watermark = this.baseWatermark;
    this.priming = true;
    this.turnComplete = false;
    this.fadingOut = false;
    this.gain = 0;
  }

  pushSamples(samples) {
    for (let i = 0; i < samples.length; i += 1) {
      const nextWrite = (this.writeIdx + 1) & this.mask;
      if (nextWrite === this.readIdx) {
        this.readIdx = (this.readIdx + 1) & this.mask;
      }
      this.buf[this.writeIdx] = samples[i];
      this.writeIdx = nextWrite;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const ch0 = out[0];

    if (this.priming) {
      ch0.fill(0);
      for (let c = 1; c < out.length; c += 1) out[c].fill(0);
      this.emitZeroLevel();
      return true;
    }

    const step = this.sourceRate / sampleRate;
    let written = 0;

    for (let i = 0; i < ch0.length; i += 1) {
      const avail = this.available();
      if (avail < 1) {
        if (this.fadingOut) {
          this.resetHard();
          this.emitZeroLevel();
        } else if (this.turnComplete) {
          this.finishTurnCleanly();
        } else {
          // Adaptive mid-turn underflow recovery: escalate cushion (900ms -> 1300ms) so rest of reply plays unbroken.
          this.underflowsThisTurn += 1;
          this.baseWatermark = Math.min(this.maxBaseWatermark, this.baseWatermark + 4800);
          this.watermark = this.underflowsThisTurn === 1 ? 21600 : 31200;
          this.priming = true;
          this.gain = 0;
          this.frac = 0;
          this.emitZeroLevel();
        }
        break;
      }

      const s0 = this.buf[this.readIdx];
      const s1 = avail > 1 ? this.buf[(this.readIdx + 1) & this.mask] : s0;
      const sample = s0 + (s1 - s0) * this.frac;

      this.frac += step;
      while (this.frac >= 1) {
        this.frac -= 1;
        this.readIdx = (this.readIdx + 1) & this.mask;
        if (this.readIdx === this.writeIdx) {
          this.frac = 0;
          break;
        }
      }

      let outSample = 0;
      if (this.fadingOut) {
        this.gain = Math.max(0, this.gain - this.fadeOutStep);
        outSample = sample * this.gain;
        ch0[i] = outSample;
        written = i + 1;
        if (this.gain <= 0) {
          this.resetHard();
          this.emitZeroLevel();
          break;
        }
      } else {
        if (this.gain < 1) {
          this.gain = Math.min(1, this.gain + this.fadeInStep);
        }
        outSample = sample * this.gain;
        ch0[i] = outSample;
        written = i + 1;
      }

      this.levelSumSq += outSample * outSample;
      this.levelCount += 1;
    }

    if (written < ch0.length) {
      ch0.fill(0, written);
    }
    for (let c = 1; c < out.length; c += 1) {
      out[c].set(ch0);
    }

    if (this.levelCount >= this.levelEmitEvery) {
      const rms = Math.sqrt(this.levelSumSq / this.levelCount);
      const normalized = Math.min(1, rms * 6);
      this.levelSumSq = 0;
      this.levelCount = 0;
      if (normalized > 0.005 || this.lastLevelNonZero) {
        this.lastLevelNonZero = normalized > 0.005;
        this.port.postMessage({ type: "level", value: normalized });
      }
    }
    return true;
  }
}
registerProcessor("edorax-playback-processor", EdoraxPlaybackProcessor);
`;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(b64: string): Float32Array | null {
  const binary = atob(b64);
  const byteLen = binary.length;
  const sampleCount = Math.floor(byteLen / 2);
  if (sampleCount === 0) return null;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const pcm16 = new Int16Array(bytes.buffer, bytes.byteOffset, sampleCount);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    float32[i] = pcm16[i] / 32768;
  }
  return float32;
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
  const [micStarting, setMicStarting] = useState(false);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [modelResponding, setModelResponding] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [isOpeningTurn, setIsOpeningTurn] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [aiAudioLevel, setAiAudioLevel] = useState(0);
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
  const captureWorkletRef = useRef<AudioWorkletNode | null>(null);
  const captureWorkletUrlRef = useRef<string | null>(null);
  const activeDeviceIdRef = useRef<string | undefined>(undefined);
  const pendingStreamEndRef = useRef(false);

  // Real-time ring-buffer playback + local WebRTC AEC loopback refs
  const playCtxRef = useRef<AudioContext | null>(null);
  const playbackNodeRef = useRef<AudioWorkletNode | null>(null);
  const playbackWorkletUrlRef = useRef<string | null>(null);
  const playbackInitPromiseRef = useRef<Promise<void> | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const loopbackPc1Ref = useRef<RTCPeerConnection | null>(null);
  const loopbackPc2Ref = useRef<RTCPeerConnection | null>(null);
  const loopbackAudioElRef = useRef<HTMLAudioElement | null>(null);
  const pendingPlaybackChunksRef = useRef<Float32Array[]>([]);
  const pendingTurnCompleteSignalRef = useRef(false);
  const fallbackPlaybackRef = useRef(false);
  const fallbackNextTimeRef = useRef(0);
  const fallbackSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  // Protocol & transcript refs
  const userTurnBufRef = useRef("");
  const assistantTurnBufRef = useRef("");
  const isOpeningTurnRef = useRef(false);
  const openingProtocolDoneRef = useRef(false);
  const resumeHandleRef = useRef<string | null>(null);
  const rotatingRef = useRef(false);

  useEffect(() => {
    onTurnCompleteRef.current = options.onTurnComplete;
    onBoardRef.current = options.onBoard;
    onDisconnectRef.current = options.onDisconnect;
    onSessionRotateRef.current = options.onSessionRotate;
  }, [options.onTurnComplete, options.onBoard, options.onDisconnect, options.onSessionRotate]);

  const finishOpeningIfReady = useCallback(() => {
    if (isOpeningTurnRef.current && openingProtocolDoneRef.current) {
      isOpeningTurnRef.current = false;
      openingProtocolDoneRef.current = false;
      setIsOpeningTurn(false);
    }
  }, []);

  const clearFallbackPlayback = useCallback(() => {
    for (const source of fallbackSourcesRef.current) {
      try {
        source.onended = null;
        source.stop();
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    fallbackSourcesRef.current.clear();
    fallbackNextTimeRef.current = 0;
  }, []);

  const clearPlayback = useCallback(
    (immediate = false) => {
      pendingPlaybackChunksRef.current = [];
      pendingTurnCompleteSignalRef.current = false;
      if (playbackNodeRef.current) {
        playbackNodeRef.current.port.postMessage({ type: immediate ? "reset" : "clear" });
      }
      clearFallbackPlayback();
      setAudioPlaying(false);
      setAiAudioLevel(0);
    },
    [clearFallbackPlayback]
  );

  const scheduleFallbackPcm = useCallback(
    (float32: Float32Array) => {
      const ctx = playCtxRef.current;
      if (!ctx || ctx.state === "closed") return;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      const buffer = ctx.createBuffer(1, float32.length, 24_000);
      buffer.copyToChannel(new Float32Array(float32), 0);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      // 100ms initial jitter cushion when starting from idle.
      const startAt =
        fallbackSourcesRef.current.size === 0
          ? Math.max(now + 0.1, fallbackNextTimeRef.current)
          : Math.max(now + 0.01, fallbackNextTimeRef.current);
      fallbackNextTimeRef.current = startAt + buffer.duration;

      fallbackSourcesRef.current.add(source);
      setAudioPlaying(true);
      source.onended = () => {
        fallbackSourcesRef.current.delete(source);
        if (fallbackSourcesRef.current.size === 0) {
          setAudioPlaying(false);
          finishOpeningIfReady();
        }
      };
      source.start(startAt);
    },
    [finishOpeningIfReady]
  );

  /**
   * Unlocks the playback AudioContext synchronously inside a user click gesture
   * at the native OS hardware rate, loads the ring-buffer AudioWorklet, and routes
   * output through a zero-network local WebRTC RTCPeerConnection loopback so Chromium's
   * native hardware Acoustic Echo Cancellation subtracts AI speech from the mic.
   */
  const primeAudio = useCallback((): Promise<void> => {
    if (typeof window === "undefined") return Promise.resolve();
    const AudioCtx =
      window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return Promise.resolve();

    if (!playCtxRef.current || playCtxRef.current.state === "closed") {
      try {
        // Use native hardware sample rate (48kHz on Linux) with balanced latency to prevent Linux PipeWire/Pulse glitches.
        playCtxRef.current = new AudioCtx({ latencyHint: "balanced" });
      } catch {
        playCtxRef.current = new AudioCtx();
      }
      playbackNodeRef.current = null;
      playbackInitPromiseRef.current = null;
      fallbackPlaybackRef.current = false;
    }

    // Create the loopback <audio> sink synchronously while user-gesture activation is active.
    if (!loopbackAudioElRef.current && typeof Audio !== "undefined") {
      const el = new Audio();
      el.autoplay = true;
      el.muted = mutedRef.current;
      el.setAttribute("playsinline", "true");
      loopbackAudioElRef.current = el;
    }

    const ctx = playCtxRef.current;
    // Call resume synchronously while user-gesture activation is active.
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    if (playbackNodeRef.current || fallbackPlaybackRef.current) {
      return Promise.resolve();
    }
    if (playbackInitPromiseRef.current) {
      return playbackInitPromiseRef.current;
    }

    if (!ctx.audioWorklet) {
      fallbackPlaybackRef.current = true;
      return Promise.resolve();
    }

    const initPromise = (async () => {
      try {
        const blob = new Blob([PCM_PLAYBACK_WORKLET_CODE], { type: "application/javascript" });
        const url = URL.createObjectURL(blob);
        playbackWorkletUrlRef.current = url;
        await ctx.audioWorklet.addModule(url);
        if (playCtxRef.current !== ctx || ctx.state === "closed") return;

        const node = new AudioWorkletNode(ctx, "edorax-playback-processor", {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        node.port.onmessage = (event: MessageEvent<{ type?: string; value?: number }>) => {
          if (event.data?.type === "drained") {
            setAudioPlaying(false);
            setAiAudioLevel(0);
            finishOpeningIfReady();
          } else if (event.data?.type === "level" && typeof event.data.value === "number") {
            setAiAudioLevel(event.data.value);
          }
        };

        // Route playback through a local RTCPeerConnection loopback so Chromium applies native AEC to Web Audio.
        let routedViaWebRtc = false;
        const audioEl = loopbackAudioElRef.current;
        if (
          audioEl &&
          typeof RTCPeerConnection !== "undefined" &&
          typeof ctx.createMediaStreamDestination === "function"
        ) {
          let pc1: RTCPeerConnection | null = null;
          let pc2: RTCPeerConnection | null = null;
          let mediaDest: MediaStreamAudioDestinationNode | null = null;
          try {
            mediaDest = ctx.createMediaStreamDestination();
            node.connect(mediaDest);

            pc1 = new RTCPeerConnection();
            pc2 = new RTCPeerConnection();
            const localPc1 = pc1;
            const localPc2 = pc2;

            localPc1.onicecandidate = (e) => {
              if (e.candidate) void localPc2.addIceCandidate(e.candidate).catch(() => {});
            };
            localPc2.onicecandidate = (e) => {
              if (e.candidate) void localPc1.addIceCandidate(e.candidate).catch(() => {});
            };

            const trackReady = new Promise<boolean>((resolve) => {
              let done = false;
              const finish = (ok: boolean) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(ok);
              };
              const timer = setTimeout(() => finish(false), 1500);
              localPc2.ontrack = (ev) => {
                audioEl.srcObject = ev.streams[0] ?? new MediaStream([ev.track]);
                audioEl.muted = mutedRef.current;
                void audioEl
                  .play()
                  .then(() => finish(true))
                  .catch(() => finish(false));
              };
            });

            for (const track of mediaDest.stream.getAudioTracks()) {
              localPc1.addTrack(track, mediaDest.stream);
            }

            const offer = await localPc1.createOffer();
            await localPc1.setLocalDescription(offer);
            await localPc2.setRemoteDescription(offer);
            const answer = await localPc2.createAnswer();
            await localPc2.setLocalDescription(answer);
            await localPc1.setRemoteDescription(answer);

            routedViaWebRtc = await trackReady;
            if (routedViaWebRtc && playCtxRef.current === ctx) {
              mediaDestRef.current = mediaDest;
              loopbackPc1Ref.current = localPc1;
              loopbackPc2Ref.current = localPc2;
              const localDest = mediaDest;
              localPc2.oniceconnectionstatechange = () => {
                if (
                  (localPc2.iceConnectionState === "failed" || localPc2.iceConnectionState === "disconnected") &&
                  playCtxRef.current === ctx &&
                  playbackNodeRef.current === node
                ) {
                  try {
                    node.disconnect(localDest);
                    node.connect(ctx.destination);
                  } catch {
                    // Ignore failover errors.
                  }
                }
              };
            } else {
              try {
                node.disconnect(mediaDest);
              } catch {
                // Ignore disconnect errors.
              }
              localPc1.close();
              localPc2.close();
            }
          } catch {
            if (mediaDest) {
              try {
                node.disconnect(mediaDest);
              } catch {
                // Ignore disconnect errors.
              }
            }
            pc1?.close();
            pc2?.close();
            routedViaWebRtc = false;
          }
        }

        if (!routedViaWebRtc) {
          node.connect(ctx.destination);
        }
        playbackNodeRef.current = node;

        // Flush any chunks that arrived while the worklet module was loading.
        if (pendingPlaybackChunksRef.current.length > 0) {
          for (const queued of pendingPlaybackChunksRef.current) {
            node.port.postMessage({ type: "append", samples: queued }, [queued.buffer]);
          }
          pendingPlaybackChunksRef.current = [];
        }
        if (pendingTurnCompleteSignalRef.current) {
          pendingTurnCompleteSignalRef.current = false;
          node.port.postMessage({ type: "turnComplete" });
        }
      } catch {
        fallbackPlaybackRef.current = true;
        const queued = pendingPlaybackChunksRef.current;
        pendingPlaybackChunksRef.current = [];
        pendingTurnCompleteSignalRef.current = false;
        for (const chunk of queued) {
          scheduleFallbackPcm(chunk);
        }
      }
    })();

    playbackInitPromiseRef.current = initPromise;
    return initPromise;
  }, [finishOpeningIfReady, scheduleFallbackPcm]);

  const enqueuePcm24k = useCallback(
    (base64Pcm: string) => {
      if (mutedRef.current || typeof window === "undefined") return;
      const float32 = base64ToFloat32Pcm(base64Pcm);
      if (!float32) return;

      if (!playCtxRef.current || playCtxRef.current.state === "closed") {
        void primeAudio();
      } else if (playCtxRef.current.state === "suspended") {
        void playCtxRef.current.resume().catch(() => {});
      }

      setAudioPlaying(true);

      if (playbackNodeRef.current) {
        playbackNodeRef.current.port.postMessage({ type: "append", samples: float32 }, [float32.buffer]);
        return;
      }
      if (fallbackPlaybackRef.current) {
        scheduleFallbackPcm(float32);
        return;
      }
      // Worklet is still loading (~10-20ms); buffer in strict FIFO order.
      pendingPlaybackChunksRef.current.push(float32);
    },
    [primeAudio, scheduleFallbackPcm]
  );

  const signalPlaybackTurnComplete = useCallback(() => {
    if (playbackNodeRef.current) {
      playbackNodeRef.current.port.postMessage({ type: "turnComplete" });
    } else if (!fallbackPlaybackRef.current && playbackInitPromiseRef.current) {
      pendingTurnCompleteSignalRef.current = true;
    } else if (fallbackSourcesRef.current.size === 0) {
      setAudioPlaying(false);
      finishOpeningIfReady();
    }
  }, [finishOpeningIfReady]);

  const teardownPlayback = useCallback(() => {
    clearPlayback(true);
    if (playbackNodeRef.current) {
      try {
        playbackNodeRef.current.port.onmessage = null;
        playbackNodeRef.current.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
      playbackNodeRef.current = null;
    }
    if (mediaDestRef.current) {
      try {
        mediaDestRef.current.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
      mediaDestRef.current = null;
    }
    if (loopbackPc1Ref.current) {
      try {
        loopbackPc1Ref.current.close();
      } catch {
        // Ignore close errors.
      }
      loopbackPc1Ref.current = null;
    }
    if (loopbackPc2Ref.current) {
      try {
        loopbackPc2Ref.current.close();
      } catch {
        // Ignore close errors.
      }
      loopbackPc2Ref.current = null;
    }
    if (loopbackAudioElRef.current) {
      try {
        loopbackAudioElRef.current.pause();
        loopbackAudioElRef.current.srcObject = null;
      } catch {
        // Ignore media cleanup errors.
      }
      loopbackAudioElRef.current = null;
    }
    if (playbackWorkletUrlRef.current) {
      URL.revokeObjectURL(playbackWorkletUrlRef.current);
      playbackWorkletUrlRef.current = null;
    }
    playbackInitPromiseRef.current = null;
    fallbackPlaybackRef.current = false;
    if (playCtxRef.current) {
      void playCtxRef.current.close().catch(() => {});
      playCtxRef.current = null;
    }
  }, [clearPlayback]);

  const teardownMic = useCallback(() => {
    pendingStreamEndRef.current = false;
    activeDeviceIdRef.current = undefined;
    setMicStarting(false);
    if (captureWorkletRef.current) {
      try {
        captureWorkletRef.current.port.onmessage = null;
        captureWorkletRef.current.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
      captureWorkletRef.current = null;
    }
    if (captureWorkletUrlRef.current) {
      URL.revokeObjectURL(captureWorkletUrlRef.current);
      captureWorkletUrlRef.current = null;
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

  const stopMic = useCallback((notifyStreamEnd = true) => {
    setMicActive(false);
    setMicStarting(false);
    setAudioLevel(0);
    if (notifyStreamEnd) {
      setAwaitingReply(true);
    }

    const worklet = captureWorkletRef.current;
    if (worklet) {
      pendingStreamEndRef.current = notifyStreamEnd;
      worklet.port.postMessage({ type: "active", value: false });
      return;
    }

    const ws = wsRef.current;
    if (notifyStreamEnd && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    }
  }, []);

  const startMic = useCallback(
    async (deviceId?: string): Promise<boolean> => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      setError(null);
      setAwaitingReply(false);

      // Fast path: reuse warm mic pipeline with 0ms startup latency when device has not changed.
      if (
        captureWorkletRef.current &&
        streamRef.current &&
        streamRef.current.active &&
        activeDeviceIdRef.current === deviceId
      ) {
        if (captureCtxRef.current?.state === "suspended") {
          await captureCtxRef.current.resume().catch(() => {});
        }
        pendingStreamEndRef.current = false;
        captureWorkletRef.current.port.postMessage({ type: "active", value: true });
        setMicActive(true);
        return true;
      }

      teardownMic();
      setMicStarting(true);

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
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          for (const track of stream.getTracks()) track.stop();
          setMicStarting(false);
          return false;
        }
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

        const blob = new Blob([PCM_CAPTURE_WORKLET_CODE], { type: "application/javascript" });
        const url = URL.createObjectURL(blob);
        captureWorkletUrlRef.current = url;
        await ctx.audioWorklet.addModule(url);

        const source = ctx.createMediaStreamSource(stream);
        const worklet = new AudioWorkletNode(ctx, "edorax-pcm-processor");
        captureWorkletRef.current = worklet;

        worklet.port.onmessage = (event: MessageEvent<{ pcm?: ArrayBuffer; level: number; flushed?: boolean }>) => {
          setAudioLevel(event.data.level);
          const socket = wsRef.current;
          if (event.data.pcm && socket && socket.readyState === WebSocket.OPEN) {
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
        setMicStarting(false);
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
      clearPlayback(false);
      setModelResponding(false);
      if (isOpeningTurnRef.current) {
        isOpeningTurnRef.current = false;
        openingProtocolDoneRef.current = false;
        setIsOpeningTurn(false);
        assistantTurnBufRef.current = "";
        setLiveAssistantText("");
      }
      userTurnBufRef.current = cleaned;
      setLiveUserText(cleaned);
      setAwaitingReply(true);
      ws.send(JSON.stringify({ realtimeInput: { text: cleaned } }));
    },
    [clearPlayback]
  );

  const setMuted = useCallback(
    (next: boolean) => {
      mutedRef.current = next;
      setMutedState(next);
      if (loopbackAudioElRef.current) {
        loopbackAudioElRef.current.muted = next;
      }
      if (next) clearPlayback(false);
    },
    [clearPlayback]
  );

  const interrupt = useCallback(() => {
    clearPlayback(false);
    setModelResponding(false);
    if (isOpeningTurnRef.current) {
      isOpeningTurnRef.current = false;
      openingProtocolDoneRef.current = false;
      setIsOpeningTurn(false);
      assistantTurnBufRef.current = "";
      setLiveAssistantText("");
    }
  }, [clearPlayback]);

  // Closes only the active socket while preserving the primed playback AudioContext across reconnects.
  const resetSocket = useCallback(
    (preserveMic = false) => {
      connectSeqRef.current += 1;
      if (!preserveMic) {
        teardownMic();
      }
      clearPlayback(true);
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close(1000, "Session reset");
        } catch {
          // Ignore close errors.
        }
      }
      userTurnBufRef.current = "";
      assistantTurnBufRef.current = "";
      isOpeningTurnRef.current = false;
      openingProtocolDoneRef.current = false;
      rotatingRef.current = false;
      setIsOpeningTurn(false);
      setModelResponding(false);
      setLiveUserText("");
      setLiveAssistantText("");
      setAwaitingReply(false);
      setConnected(false);
      setConnecting(false);
    },
    [clearPlayback, teardownMic]
  );

  const disconnect = useCallback(() => {
    resetSocket(false);
    resumeHandleRef.current = null;
    teardownPlayback();
  }, [resetSocket, teardownPlayback]);

  const connect = useCallback(
    async (liveToken: VoiceLiveTokenResponse, connectOptions: { preserveMic?: boolean } = {}): Promise<boolean> => {
      resetSocket(Boolean(connectOptions.preserveMic));
      if (typeof window === "undefined" || typeof WebSocket === "undefined") return false;

      // Ensure playback worklet is initialized if caller did not call primeAudio() earlier.
      void primeAudio();

      const seq = connectSeqRef.current;
      const openingPrompt = liveToken.openingPrompt.trim();
      const hasOpening = openingPrompt.length > 0;
      setConnecting(true);
      setError(null);
      isOpeningTurnRef.current = hasOpening;
      openingProtocolDoneRef.current = false;
      setIsOpeningTurn(hasOpening);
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
        // Synchronous ArrayBuffer delivery prevents async Blob.text() out-of-order chunk races.
        ws.binaryType = "arraybuffer";
        wsRef.current = ws;

        const textDecoder = new TextDecoder();
        let blobQueue = Promise.resolve();

        const timeout = setTimeout(() => {
          if (connectSeqRef.current === seq) resetSocket(false);
          finishConnect(false);
        }, CONNECT_TIMEOUT_MS);

        const handleMessageText = (text: string) => {
          if (connectSeqRef.current !== seq) return;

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
            setModelResponding(false);
            setAwaitingReply(false);
            if (isOpeningTurnRef.current) {
              isOpeningTurnRef.current = false;
              openingProtocolDoneRef.current = false;
              setIsOpeningTurn(false);
              assistantTurnBufRef.current = "";
              setLiveAssistantText("");
            }
          }

          if (content.inputTranscription?.text) {
            if (isOpeningTurnRef.current && content.inputTranscription.text.trim()) {
              isOpeningTurnRef.current = false;
              openingProtocolDoneRef.current = false;
              setIsOpeningTurn(false);
              assistantTurnBufRef.current = "";
              setLiveAssistantText("");
            }
            userTurnBufRef.current = appendTranscriptPiece(userTurnBufRef.current, content.inputTranscription.text);
            setLiveUserText(userTurnBufRef.current.trim());
          }

          if (content.modelTurn?.parts) {
            for (const part of content.modelTurn.parts) {
              if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/")) {
                setAwaitingReply(false);
                setModelResponding(true);
                enqueuePcm24k(part.inlineData.data);
              }
            }
          }

          if (content.outputTranscription?.text) {
            setAwaitingReply(false);
            setModelResponding(true);
            assistantTurnBufRef.current = appendTranscriptPiece(
              assistantTurnBufRef.current,
              content.outputTranscription.text
            );
            setLiveAssistantText(assistantTurnBufRef.current.trim());
          }

          if (content.turnComplete) {
            setAwaitingReply(false);
            setModelResponding(false);
            signalPlaybackTurnComplete();

            const userFinal = userTurnBufRef.current.trim();
            const assistantFinal = assistantTurnBufRef.current.trim();

            if (isOpeningTurnRef.current) {
              openingProtocolDoneRef.current = true;
              assistantTurnBufRef.current = "";
              setLiveAssistantText("");
              // If audio is muted or already drained, clear opening flag immediately.
              if (mutedRef.current) {
                finishOpeningIfReady();
              }
              return;
            }

            if (assistantFinal) {
              userTurnBufRef.current = "";
              assistantTurnBufRef.current = "";
              setLiveUserText("");
              setLiveAssistantText("");
              onTurnCompleteRef.current?.({ userText: userFinal, assistantText: assistantFinal });
            }
          }
        };

        ws.onopen = () => {
          if (connectSeqRef.current !== seq) {
            ws.close(1000, "Superseded");
            return;
          }
          ws.send(JSON.stringify({ setup: { model: `models/${liveToken.model}` } }));
        };

        ws.onmessage = (event: MessageEvent) => {
          if (connectSeqRef.current !== seq) return;
          if (typeof event.data === "string") {
            handleMessageText(event.data);
          } else if (event.data instanceof ArrayBuffer) {
            handleMessageText(textDecoder.decode(event.data));
          } else if (event.data instanceof Blob) {
            const blob = event.data;
            blobQueue = blobQueue.then(async () => {
              const decoded = await blob.text();
              handleMessageText(decoded);
            });
          }
        };

        ws.onerror = () => {
          if (connectSeqRef.current !== seq) return;
          setError("Live voice connection encountered an error.");
          setAwaitingReply(false);
          setModelResponding(false);
          finishConnect(false);
        };

        ws.onclose = (ev) => {
          if (connectSeqRef.current !== seq) return;
          const handle = resumeHandleRef.current;
          teardownMic();
          clearPlayback(true);
          setAwaitingReply(false);
          setModelResponding(false);
          setConnected(false);
          if (!settled) {
            finishConnect(false);
          } else if (ev.code !== 1000) {
            onDisconnectRef.current?.(ev.reason || "Live voice connection closed.", handle);
          }
        };
      });
    },
    [
      clearPlayback,
      enqueuePcm24k,
      finishOpeningIfReady,
      primeAudio,
      resetSocket,
      signalPlaybackTurnComplete,
      teardownMic,
    ]
  );

  useEffect(() => disconnect, [disconnect]);

  const speaking = modelResponding || audioPlaying;

  return useMemo(
    () => ({
      connected,
      connecting,
      micActive,
      micStarting,
      awaitingReply,
      speaking,
      isOpeningTurn,
      muted,
      audioLevel,
      aiAudioLevel,
      liveUserText,
      liveAssistantText,
      error,
      primeAudio,
      connect,
      disconnect,
      startMic,
      stopMic,
      sendText,
      setMuted,
      interrupt,
    }),
    [
      aiAudioLevel,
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
      micStarting,
      muted,
      primeAudio,
      sendText,
      setMuted,
      speaking,
      startMic,
      stopMic,
    ]
  );
}
