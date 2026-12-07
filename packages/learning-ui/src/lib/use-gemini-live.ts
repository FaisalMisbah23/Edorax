"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VoiceBoardSchema, type VoiceBoard } from "../shared/voice/schema";
import type { VoiceLiveTokenResponse } from "../shared/voice/api";

export type GeminiLiveTurnPair = {
  userText: string;
  assistantText: string;
};

export type VoiceRnnoiseAssets = {
  workletUrl: string;
  wasmUrl: string;
  simdWasmUrl: string;
};

export type UseGeminiLiveOptions = {
  onTurnComplete?: (pair: GeminiLiveTurnPair) => void;
  onBoard?: (board: VoiceBoard) => void;
  onDisconnect?: (reason?: string, resumeHandle?: string | null) => void;
  onSessionRotate?: (resumeHandle: string) => void;
  rnnoiseAssets?: VoiceRnnoiseAssets;
  headphonesMode?: boolean;
  noisyRoom?: boolean;
};

const CONNECT_TIMEOUT_MS = 15_000;
const REPLY_WATCHDOG_MS = 18_000;
const STT_FINALIZE_WAIT_MS = 750;
const RNNOISE_PROCESSOR_ID = "@sapphi-red/web-noise-suppressor/rnnoise";
const WASM_SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
]);

function joinSttParts(committed: string[], interim: string): string {
  const parts = [...committed];
  const trimmed = interim.trim();
  if (trimmed && parts.at(-1) !== trimmed) {
    parts.push(trimmed);
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

let cachedRnnoiseBinary: Promise<ArrayBuffer | null> | null = null;

function loadRnnoiseWasm(assets: VoiceRnnoiseAssets): Promise<ArrayBuffer | null> {
  if (cachedRnnoiseBinary) return cachedRnnoiseBinary;
  cachedRnnoiseBinary = (async () => {
    try {
      const hasSimd = typeof WebAssembly !== "undefined" && WebAssembly.validate(WASM_SIMD_PROBE);
      const url = hasSimd ? assets.simdWasmUrl : assets.wasmUrl;
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.arrayBuffer();
    } catch {
      return null;
    }
  })();
  return cachedRnnoiseBinary;
}

// Anti-aliased 48kHz->16kHz downsampler + adaptive foreground speech gate + 300ms pre-roll + speaker echo guard.
// Streams pure 0x0000 digital silence whenever ambient background noise or speaker echo is present so Gemini
// never hears room noise or interrupts its own speech.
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
    this.aiSpeaking = false;
    this.headphonesMode = false;
    this.noisyRoom = false;
    this.reverbCooldownFrames = 0;
    this.noiseFloor = 0.006;
    this.noiseFloorFreezeFrames = 0;
    this.gateOpen = false;
    this.hangoverFrames = 0;
    this.bargeInStreak = 0;
    this.speechFramesInTurn = 0;
    this.postSpeechSilenceFrames = 0;
    this.silencePauseFrames = 0;
    this.userSpeaking = false;
    this.preRoll = [];
    this.maxPreRollFrames = 3;

    this.port.onmessage = (event) => {
      const data = event.data || {};
      if (data.type === "active") {
        this.active = Boolean(data.value);
        if (!this.active) {
          this.flush(false);
        } else {
          this.silencePauseFrames = 0;
          this.speechFramesInTurn = 0;
          this.postSpeechSilenceFrames = 0;
          this.userSpeaking = false;
        }
      } else if (data.type === "flush") {
        this.flush(Boolean(data.pauseUntilSpeech));
      } else if (data.type === "aiSpeaking") {
        const next = Boolean(data.value);
        if (this.aiSpeaking && !next) {
          this.reverbCooldownFrames = 6;
        }
        this.aiSpeaking = next;
        this.silencePauseFrames = 0;
        this.speechFramesInTurn = 0;
        this.postSpeechSilenceFrames = 0;
        this.userSpeaking = false;
        if (next && !this.headphonesMode) {
          this.gateOpen = false;
          this.hangoverFrames = 0;
          this.bargeInStreak = 0;
        }
      } else if (data.type === "headphones") {
        this.headphonesMode = Boolean(data.value);
      } else if (data.type === "noisyRoom") {
        this.noisyRoom = Boolean(data.value);
      }
    };
  }

  emitSilenceFrame() {
    const silence = new Int16Array(this.chunkSamples);
    this.port.postMessage({ pcm: silence.buffer, level: 0, userSpeaking: this.userSpeaking }, [silence.buffer]);
  }

  emitGatedFrame(frameInt16, rms) {
    const echoProtected = !this.headphonesMode && (this.aiSpeaking || this.reverbCooldownFrames > 0);
    if (this.reverbCooldownFrames > 0 && !this.aiSpeaking) {
      this.reverbCooldownFrames -= 1;
    }

    if (echoProtected) {
      const bargeThreshold = Math.max(0.085, this.noiseFloor * 6.5);
      if (rms >= bargeThreshold) {
        this.bargeInStreak += 1;
      } else {
        this.bargeInStreak = 0;
      }

      if (this.bargeInStreak >= 2) {
        this.silencePauseFrames = 0;
        this.noiseFloorFreezeFrames = 0;
        this.gateOpen = true;
        this.hangoverFrames = 5;
        this.speechFramesInTurn = Math.max(this.speechFramesInTurn, 2);
        this.postSpeechSilenceFrames = 0;
        this.userSpeaking = true;
        this.reverbCooldownFrames = 0;
        this.port.postMessage({ bargeIn: true, level: Math.min(1, rms * 8), userSpeaking: true });
        // Flush trailing pre-roll so deliberate barge-in words are never clipped.
        for (const buffered of this.preRoll) {
          this.port.postMessage(
            { pcm: buffered.buffer, level: Math.min(1, rms * 8), userSpeaking: true },
            [buffered.buffer]
          );
        }
        this.preRoll = [];
        this.port.postMessage(
          { pcm: frameInt16.buffer, level: Math.min(1, rms * 8), userSpeaking: true },
          [frameInt16.buffer]
        );
        return;
      }

      // Keep rolling pre-roll silently while emitting pure digital silence to Gemini.
      this.preRoll.push(frameInt16);
      if (this.preRoll.length > this.maxPreRollFrames) {
        this.preRoll.shift();
      }
      this.emitSilenceFrame();
      return;
    }

    const speechThreshold = this.noisyRoom
      ? Math.max(0.032, this.noiseFloor * 3.8)
      : Math.max(0.009, this.noiseFloor * 2.2);
    if (rms >= speechThreshold) {
      const justOpened = !this.gateOpen;
      this.silencePauseFrames = 0;
      this.noiseFloorFreezeFrames = 0;
      this.gateOpen = true;
      this.hangoverFrames = 5;
      this.speechFramesInTurn += 1;
      this.postSpeechSilenceFrames = 0;
      if (this.speechFramesInTurn >= 2) {
        this.userSpeaking = true;
      }
      if (justOpened && this.preRoll.length > 0) {
        for (const buffered of this.preRoll) {
          this.port.postMessage(
            { pcm: buffered.buffer, level: Math.min(1, rms * 8), userSpeaking: this.userSpeaking },
            [buffered.buffer]
          );
        }
        this.preRoll = [];
      }
      this.port.postMessage(
        { pcm: frameInt16.buffer, level: Math.min(1, rms * 8), userSpeaking: this.userSpeaking },
        [frameInt16.buffer]
      );
      return;
    }

    if (this.gateOpen) {
      if (this.hangoverFrames > 0) {
        this.hangoverFrames -= 1;
        this.port.postMessage(
          { pcm: frameInt16.buffer, level: Math.min(1, rms * 6), userSpeaking: this.userSpeaking },
          [frameInt16.buffer]
        );
        return;
      }
      this.gateOpen = false;
      this.noiseFloorFreezeFrames = 5;
    }

    // Track quiet ambient room noise floor with a strict ceiling and post-speech freeze
    // so decaying speech tails never ratchet up the threshold over 3-4 turns.
    const maxNoiseFloor = this.noisyRoom ? 0.022 : 0.012;
    if (this.noiseFloorFreezeFrames > 0) {
      this.noiseFloorFreezeFrames -= 1;
    } else {
      this.noiseFloor = Math.max(0.003, Math.min(maxNoiseFloor, this.noiseFloor * 0.96 + rms * 0.04));
    }
    this.preRoll.push(frameInt16);
    if (this.preRoll.length > this.maxPreRollFrames) {
      this.preRoll.shift();
    }

    // Adaptive Turn-Length Patience: short questions (<3.5s) finish after 1.4s clean silence,
    // while long explanations (>=3.5s) get 2.5s clean silence so mid-thought pauses never cut off answers.
    if (this.speechFramesInTurn >= 2) {
      this.postSpeechSilenceFrames += 1;
      const requiredSilenceFrames = this.speechFramesInTurn >= 35 ? 25 : 14;
      if (this.postSpeechSilenceFrames >= requiredSilenceFrames) {
        this.speechFramesInTurn = 0;
        this.postSpeechSilenceFrames = 0;
        this.userSpeaking = false;
        this.silencePauseFrames = 3;
        this.port.postMessage({ speechEnded: true, level: 0, userSpeaking: false });
        return;
      }
    } else if (this.speechFramesInTurn > 0) {
      this.postSpeechSilenceFrames += 1;
      if (this.postSpeechSilenceFrames >= 4) {
        this.speechFramesInTurn = 0;
        this.postSpeechSilenceFrames = 0;
      }
    }

    if (this.silencePauseFrames > 0) {
      this.silencePauseFrames -= 1;
      return;
    }
    this.emitSilenceFrame();
  }

  flush(pauseBriefly = false) {
    this.acc = 0;
    this.accCount = 0;
    this.phase = 0;
    this.preRoll = [];
    this.gateOpen = false;
    this.hangoverFrames = 0;
    this.bargeInStreak = 0;
    this.speechFramesInTurn = 0;
    this.postSpeechSilenceFrames = 0;
    this.userSpeaking = false;
    this.silencePauseFrames = pauseBriefly ? 3 : 0;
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
          this.emitGatedFrame(copy, rms);
        }
      }
    }
    return true;
  }
}
registerProcessor("edorax-pcm-processor", EdoraxPcmProcessor);
`;

// Direct, silky-smooth ring-buffer playback worklet: 43.6s ring buffer (zero burst overflow),
// 350ms initial jitter cushion (absorbs Turn 4+ network gaps), click-free 5ms underflow ramp +
// tiny 180ms micro-recushion, 24kHz->hardware linear resampler, and 25Hz output RMS metering.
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
    this.startBufferSamples = 8400;
    this.rebufferSamples = 4320;
    this.priming = true;
    this.rebuffering = false;
    this.underflowFading = false;
    this.lastSample = 0;
    this.turnComplete = false;
    this.fadingOut = false;
    this.gain = 0;
    this.fadeInStep = 1 / Math.max(1, Math.round(sampleRate * 0.012));
    this.fadeOutStep = 1 / Math.max(1, Math.round(sampleRate * 0.025));
    this.underflowFadeStep = 1 / Math.max(1, Math.round(sampleRate * 0.005));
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
        if (this.priming && this.available() >= this.startBufferSamples) {
          this.priming = false;
        }
        if (this.rebuffering && this.available() >= this.rebufferSamples) {
          this.rebuffering = false;
          this.underflowFading = false;
        }
      } else if (data.type === "turnComplete") {
        this.turnComplete = true;
        if ((this.priming || this.rebuffering) && this.available() > 0) {
          this.priming = false;
          this.rebuffering = false;
          this.underflowFading = false;
        } else if (this.available() === 0 && !this.fadingOut) {
          this.resetHard();
          this.emitZeroLevel();
          this.port.postMessage({ type: "drained" });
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

  resetHard() {
    this.readIdx = 0;
    this.writeIdx = 0;
    this.frac = 0;
    this.priming = true;
    this.rebuffering = false;
    this.underflowFading = false;
    this.lastSample = 0;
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

    if (this.rebuffering) {
      if (this.underflowFading && this.gain > 0) {
        for (let i = 0; i < ch0.length; i += 1) {
          this.gain = Math.max(0, this.gain - this.underflowFadeStep);
          ch0[i] = this.lastSample * this.gain;
        }
        if (this.gain <= 0) {
          this.underflowFading = false;
          this.lastSample = 0;
        }
        for (let c = 1; c < out.length; c += 1) out[c].set(ch0);
      } else {
        ch0.fill(0);
        for (let c = 1; c < out.length; c += 1) out[c].fill(0);
        this.emitZeroLevel();
      }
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
          this.resetHard();
          this.emitZeroLevel();
          this.port.postMessage({ type: "drained" });
        } else {
          // Rare mid-turn jitter spike: ramp smoothly to zero over 5ms (zero click/pop) and micro-recushion 180ms.
          this.rebuffering = true;
          this.underflowFading = this.gain > 0.001;
          if (this.underflowFading) {
            for (let j = i; j < ch0.length; j += 1) {
              this.gain = Math.max(0, this.gain - this.underflowFadeStep);
              ch0[j] = this.lastSample * this.gain;
              written = j + 1;
            }
            if (this.gain <= 0) {
              this.underflowFading = false;
              this.lastSample = 0;
            }
          }
        }
        break;
      }

      const s0 = this.buf[this.readIdx];
      const s1 = avail > 1 ? this.buf[(this.readIdx + 1) & this.mask] : s0;
      const sample = s0 + (s1 - s0) * this.frac;
      this.lastSample = sample;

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
  const [noiseFilterActive, setNoiseFilterActive] = useState(false);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [modelResponding, setModelResponding] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [isOpeningTurn, setIsOpeningTurn] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [aiAudioLevel, setAiAudioLevel] = useState(0);
  const [liveUserText, setLiveUserText] = useState("");
  const [livePreviewText, setLivePreviewText] = useState("");
  const [liveAssistantText, setLiveAssistantText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const sttWsRef = useRef<WebSocket | null>(null);
  const sttReadyRef = useRef(false);
  const sttCommittedPartsRef = useRef<string[]>([]);
  const sttInterimRef = useRef("");
  const sttWaitingFinalRef = useRef(false);
  const sttFinalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const replyWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectSeqRef = useRef(0);
  const mutedRef = useRef(false);
  const headphonesModeRef = useRef(Boolean(options.headphonesMode));
  const noisyRoomRef = useRef(Boolean(options.noisyRoom));
  const speakingRef = useRef(false);
  const awaitingReplyRef = useRef(false);
  const userSpeakingRef = useRef(false);
  const rnnoiseAssetsRef = useRef(options.rnnoiseAssets);
  const onTurnCompleteRef = useRef(options.onTurnComplete);
  const onBoardRef = useRef(options.onBoard);
  const onDisconnectRef = useRef(options.onDisconnect);
  const onSessionRotateRef = useRef(options.onSessionRotate);

  // Warm 4-stage mic capture refs
  const streamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const rnnoiseNodeRef = useRef<AudioWorkletNode | null>(null);
  const captureWorkletRef = useRef<AudioWorkletNode | null>(null);
  const captureWorkletUrlRef = useRef<string | null>(null);
  const activeDeviceIdRef = useRef<string | undefined>(undefined);
  const pendingStreamEndRef = useRef(false);

  // Direct ring-buffer playback refs (zero WebRTC Opus distortion)
  const playCtxRef = useRef<AudioContext | null>(null);
  const playbackNodeRef = useRef<AudioWorkletNode | null>(null);
  const playbackWorkletUrlRef = useRef<string | null>(null);
  const playbackInitPromiseRef = useRef<Promise<void> | null>(null);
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
  const pendingToolReplyRef = useRef(false);
  const resumeHandleRef = useRef<string | null>(null);
  const rotatingRef = useRef(false);

  const speaking = modelResponding || audioPlaying;

  useEffect(() => {
    onTurnCompleteRef.current = options.onTurnComplete;
    onBoardRef.current = options.onBoard;
    onDisconnectRef.current = options.onDisconnect;
    onSessionRotateRef.current = options.onSessionRotate;
    rnnoiseAssetsRef.current = options.rnnoiseAssets;
  }, [options.onTurnComplete, options.onBoard, options.onDisconnect, options.onSessionRotate, options.rnnoiseAssets]);

  // Keep capture worklet synced with Speakers vs Headphones and Quiet vs Noisy room mode.
  useEffect(() => {
    headphonesModeRef.current = Boolean(options.headphonesMode);
    captureWorkletRef.current?.port.postMessage({ type: "headphones", value: headphonesModeRef.current });
  }, [options.headphonesMode]);

  useEffect(() => {
    noisyRoomRef.current = Boolean(options.noisyRoom);
    captureWorkletRef.current?.port.postMessage({ type: "noisyRoom", value: noisyRoomRef.current });
  }, [options.noisyRoom]);

  // Keep capture worklet synced with real-time AI speaker state for echo protection.
  useEffect(() => {
    speakingRef.current = speaking;
    captureWorkletRef.current?.port.postMessage({ type: "aiSpeaking", value: speaking });
  }, [speaking]);

  useEffect(() => {
    awaitingReplyRef.current = awaitingReply;
  }, [awaitingReply]);

  const clearReplyWatchdog = useCallback(() => {
    if (replyWatchdogRef.current) {
      clearTimeout(replyWatchdogRef.current);
      replyWatchdogRef.current = null;
    }
  }, []);

  const armReplyWatchdog = useCallback(() => {
    clearReplyWatchdog();
    replyWatchdogRef.current = setTimeout(() => {
      replyWatchdogRef.current = null;
      if (!awaitingReplyRef.current) return;
      awaitingReplyRef.current = false;
      pendingToolReplyRef.current = false;
      setAwaitingReply(false);
      setModelResponding(false);
      setError("Tutor reply timed out. Speak again or click Reconnect if needed.");
    }, REPLY_WATCHDOG_MS);
  }, [clearReplyWatchdog]);

  const resetSttTurnBuffer = useCallback(() => {
    if (sttFinalizeTimerRef.current) {
      clearTimeout(sttFinalizeTimerRef.current);
      sttFinalizeTimerRef.current = null;
    }
    sttWaitingFinalRef.current = false;
    sttCommittedPartsRef.current = [];
    sttInterimRef.current = "";
    setLivePreviewText("");
  }, []);

  const closeSttSocket = useCallback(() => {
    sttReadyRef.current = false;
    resetSttTurnBuffer();
    const stt = sttWsRef.current;
    sttWsRef.current = null;
    if (stt) {
      stt.onopen = null;
      stt.onmessage = null;
      stt.onerror = null;
      stt.onclose = null;
      try {
        stt.close(1000, "Transcribe reset");
      } catch {
        // Ignore close errors.
      }
    }
  }, [resetSttTurnBuffer]);

  // Commits the accumulated gemini-3.5-transcribe-live transcript into gemini-3.8-live via
  // explicit clientContent (turnComplete=true), guaranteeing a spoken reply without proactive silent turns.
  const commitSttToTutor = useCallback(() => {
    if (sttFinalizeTimerRef.current) {
      clearTimeout(sttFinalizeTimerRef.current);
      sttFinalizeTimerRef.current = null;
    }
    sttWaitingFinalRef.current = false;

    const finalUserText = joinSttParts(sttCommittedPartsRef.current, sttInterimRef.current);
    sttCommittedPartsRef.current = [];
    sttInterimRef.current = "";
    setLivePreviewText("");
    userSpeakingRef.current = false;
    setUserSpeaking(false);

    if (finalUserText.length < 2) {
      awaitingReplyRef.current = false;
      setAwaitingReply(false);
      return;
    }

    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    setError(null);
    if (isOpeningTurnRef.current) {
      isOpeningTurnRef.current = false;
      openingProtocolDoneRef.current = false;
      setIsOpeningTurn(false);
      assistantTurnBufRef.current = "";
      setLiveAssistantText("");
    }
    userTurnBufRef.current = finalUserText;
    setLiveUserText(finalUserText);
    awaitingReplyRef.current = true;
    setAwaitingReply(true);
    armReplyWatchdog();
    ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: "user", parts: [{ text: finalUserText }] }],
          turnComplete: true,
        },
      })
    );
  }, [armReplyWatchdog]);

  const triggerSttTurnEnd = useCallback(() => {
    const stt = sttWsRef.current;
    if (sttReadyRef.current && stt && stt.readyState === WebSocket.OPEN) {
      if (sttWaitingFinalRef.current) return;
      const hasAnySpeech =
        sttCommittedPartsRef.current.length > 0 ||
        sttInterimRef.current.trim().length > 0 ||
        userSpeakingRef.current;
      if (!hasAnySpeech) return;
      sttWaitingFinalRef.current = true;
      stt.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      if (sttFinalizeTimerRef.current) clearTimeout(sttFinalizeTimerRef.current);
      sttFinalizeTimerRef.current = setTimeout(() => {
        commitSttToTutor();
      }, STT_FINALIZE_WAIT_MS);
      return;
    }

    // Fallback: direct single-socket audio end-of-turn when transcribe socket is unavailable.
    const ws = wsRef.current;
    if (!speakingRef.current && ws && ws.readyState === WebSocket.OPEN) {
      awaitingReplyRef.current = true;
      setAwaitingReply(true);
      armReplyWatchdog();
      ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    }
  }, [armReplyWatchdog, commitSttToTutor]);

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
      const startAt =
        fallbackSourcesRef.current.size === 0
          ? Math.max(now + 0.12, fallbackNextTimeRef.current)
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
   * at native OS hardware sample rate and pre-loads the direct ring-buffer AudioWorklet.
   */
  const primeAudio = useCallback((): Promise<void> => {
    if (typeof window === "undefined") return Promise.resolve();
    const AudioCtx =
      window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return Promise.resolve();

    if (!playCtxRef.current || playCtxRef.current.state === "closed") {
      try {
        playCtxRef.current = new AudioCtx({ latencyHint: "balanced" });
      } catch {
        playCtxRef.current = new AudioCtx();
      }
      playbackNodeRef.current = null;
      playbackInitPromiseRef.current = null;
      fallbackPlaybackRef.current = false;
    }

    const ctx = playCtxRef.current;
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

        // Direct connection to ctx.destination eliminates WebRTC Opus jitter/stuttering.
        node.connect(ctx.destination);
        playbackNodeRef.current = node;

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
    setNoiseFilterActive(false);
    if (rnnoiseNodeRef.current) {
      try {
        rnnoiseNodeRef.current.port.postMessage("destroy");
        rnnoiseNodeRef.current.disconnect();
      } catch {
        // Ignore RNNoise cleanup errors.
      }
      rnnoiseNodeRef.current = null;
    }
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
    userSpeakingRef.current = false;
    setUserSpeaking(false);
    setAudioLevel(0);
    setMicActive(false);
  }, []);

  const stopMic = useCallback(
    (notifyStreamEnd = true) => {
      userSpeakingRef.current = false;
      setUserSpeaking(false);
      setMicActive(false);
      setMicStarting(false);
      setAudioLevel(0);

      const worklet = captureWorkletRef.current;
      if (worklet) {
        pendingStreamEndRef.current = notifyStreamEnd;
        worklet.port.postMessage({ type: "active", value: false });
        return;
      }

      if (notifyStreamEnd) {
        triggerSttTurnEnd();
      }
    },
    [triggerSttTurnEnd]
  );

  const initMicPipeline = useCallback(
    async (deviceId: string | undefined, startActive: boolean): Promise<boolean> => {
      if (startActive) {
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return false;
        setError(null);
        setAwaitingReply(false);
      }

      // Fast path: reuse already-settled 4-stage capture pipeline with 0ms startup latency.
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
        captureWorkletRef.current.port.postMessage({ type: "aiSpeaking", value: speakingRef.current });
        captureWorkletRef.current.port.postMessage({ type: "headphones", value: headphonesModeRef.current });
        captureWorkletRef.current.port.postMessage({ type: "noisyRoom", value: noisyRoomRef.current });
        captureWorkletRef.current.port.postMessage({ type: "active", value: startActive });
        setMicActive(startActive);
        return true;
      }

      teardownMic();
      if (startActive) setMicStarting(true);

      try {
        const useRnnoise = Boolean(rnnoiseAssetsRef.current);
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            // Avoid double noise suppression when RNNoise WASM runs, and keep AGC off so pauses never boost distant voices.
            noiseSuppression: !useRnnoise,
            autoGainControl: false,
            channelCount: 1,
            sampleRate: 48_000,
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          },
        });
        if (startActive && (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN)) {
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

        // 48kHz capture context matches RNNoise's exact native training rate.
        let ctx: AudioContext;
        try {
          ctx = new AudioCtx({ sampleRate: 48_000 });
        } catch {
          ctx = new AudioCtx();
        }
        captureCtxRef.current = ctx;
        if (ctx.state === "suspended") {
          await ctx.resume();
        }

        // Stage 2: Voice bandpass (100Hz HP removes fan/AC hum, 7.5kHz LP removes hiss/aliasing).
        const source = ctx.createMediaStreamSource(stream);
        const highPass = ctx.createBiquadFilter();
        highPass.type = "highpass";
        highPass.frequency.value = 100;
        highPass.Q.value = 0.7;

        const lowPass = ctx.createBiquadFilter();
        lowPass.type = "lowpass";
        lowPass.frequency.value = 7500;
        lowPass.Q.value = 0.7;

        source.connect(highPass);
        highPass.connect(lowPass);

        // Stage 3: Single-stage neural noise suppression (RNNoise WASM at 48kHz, graceful fallback if absent).
        let tailNode: AudioNode = lowPass;
        const assets = rnnoiseAssetsRef.current;
        if (assets && ctx.sampleRate === 48_000) {
          try {
            const wasmBinary = await loadRnnoiseWasm(assets);
            if (wasmBinary && captureCtxRef.current === ctx) {
              await ctx.audioWorklet.addModule(assets.workletUrl);
              if (captureCtxRef.current === ctx) {
                const rnnoiseNode = new AudioWorkletNode(ctx, RNNOISE_PROCESSOR_ID, {
                  processorOptions: {
                    maxChannels: 1,
                    wasmBinary: wasmBinary.slice(0),
                  },
                });
                lowPass.connect(rnnoiseNode);
                rnnoiseNodeRef.current = rnnoiseNode;
                tailNode = rnnoiseNode;
                setNoiseFilterActive(true);
              }
            }
          } catch {
            setNoiseFilterActive(false);
          }
        }

        // Clean +5dB makeup gain after RNNoise strips room noise, then gentle dynamics compression
        // so soft questions stay clear without browser AGC pumping distant background voices.
        if (typeof ctx.createGain === "function") {
          const makeupGain = ctx.createGain();
          makeupGain.gain.value = 1.8;
          tailNode.connect(makeupGain);
          tailNode = makeupGain;
        }

        if (typeof ctx.createDynamicsCompressor === "function") {
          const compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -24;
          compressor.knee.value = 20;
          compressor.ratio.value = 4;
          compressor.attack.value = 0.005;
          compressor.release.value = 0.15;
          tailNode.connect(compressor);
          tailNode = compressor;
        }

        // Stage 4: Adaptive foreground speech gate + 300ms pre-roll + Hybrid VAD + boxcar 16kHz downsampler.
        const blob = new Blob([PCM_CAPTURE_WORKLET_CODE], { type: "application/javascript" });
        const url = URL.createObjectURL(blob);
        captureWorkletUrlRef.current = url;
        await ctx.audioWorklet.addModule(url);
        if (captureCtxRef.current !== ctx) return false;

        const worklet = new AudioWorkletNode(ctx, "edorax-pcm-processor");
        captureWorkletRef.current = worklet;

        worklet.port.onmessage = (
          event: MessageEvent<{
            pcm?: ArrayBuffer;
            level: number;
            flushed?: boolean;
            speechEnded?: boolean;
            userSpeaking?: boolean;
            bargeIn?: boolean;
          }>
        ) => {
          setAudioLevel(event.data.level);
          if (event.data.bargeIn) {
            clearPlayback(false);
            clearReplyWatchdog();
            speakingRef.current = false;
            awaitingReplyRef.current = false;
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
          if (typeof event.data.userSpeaking === "boolean" && event.data.userSpeaking !== userSpeakingRef.current) {
            userSpeakingRef.current = event.data.userSpeaking;
            setUserSpeaking(event.data.userSpeaking);
            // If learner resumes speaking during the short STT finalize settle window, keep capturing!
            if (event.data.userSpeaking && sttWaitingFinalRef.current) {
              sttWaitingFinalRef.current = false;
              if (sttFinalizeTimerRef.current) {
                clearTimeout(sttFinalizeTimerRef.current);
                sttFinalizeTimerRef.current = null;
              }
            }
          }
          if (event.data.speechEnded) {
            userSpeakingRef.current = false;
            setUserSpeaking(false);
            if (!speakingRef.current) {
              triggerSttTurnEnd();
            }
            return;
          }

          const sttSocket = sttWsRef.current;
          const useDualStt = sttReadyRef.current && sttSocket && sttSocket.readyState === WebSocket.OPEN;
          if (event.data.pcm) {
            if (useDualStt) {
              // Forward clean PCM to gemini-3.5-transcribe-live ONLY when learner can speak (never tutor echo).
              if (!speakingRef.current && !awaitingReplyRef.current && !sttWaitingFinalRef.current) {
                const b64 = bytesToBase64(new Uint8Array(event.data.pcm));
                sttSocket.send(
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
            } else {
              const socket = wsRef.current;
              if (socket && socket.readyState === WebSocket.OPEN) {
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
            }
          }
          if (event.data.flushed && pendingStreamEndRef.current) {
            pendingStreamEndRef.current = false;
            triggerSttTurnEnd();
          }
        };

        tailNode.connect(worklet);
        worklet.port.postMessage({ type: "aiSpeaking", value: speakingRef.current });
        worklet.port.postMessage({ type: "headphones", value: headphonesModeRef.current });
        worklet.port.postMessage({ type: "noisyRoom", value: noisyRoomRef.current });
        worklet.port.postMessage({ type: "active", value: startActive });
        setMicStarting(false);
        setMicActive(startActive);
        return true;
      } catch {
        teardownMic();
        if (startActive) {
          setError("Could not access the microphone. Allow mic permissions or type your response below.");
        }
        return false;
      }
    },
    [clearPlayback, clearReplyWatchdog, teardownMic, triggerSttTurnEnd]
  );

  // Pre-opens mic hardware + RNNoise paused BEFORE opening greeting starts so OS audio never re-clocks mid-greeting.
  const prepareMic = useCallback(
    (deviceId?: string): Promise<boolean> => initMicPipeline(deviceId, false),
    [initMicPipeline]
  );

  const startMic = useCallback(
    (deviceId?: string): Promise<boolean> => initMicPipeline(deviceId, true),
    [initMicPipeline]
  );

  // Immediately flushes trailing PCM and commits the current live transcript to the tutor while keeping the mic open.
  const sendNow = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    userSpeakingRef.current = false;
    setUserSpeaking(false);
    const worklet = captureWorkletRef.current;
    if (worklet) {
      pendingStreamEndRef.current = true;
      worklet.port.postMessage({ type: "flush", pauseUntilSpeech: true });
      return;
    }
    triggerSttTurnEnd();
  }, [triggerSttTurnEnd]);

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
      userSpeakingRef.current = false;
      setUserSpeaking(false);
      resetSttTurnBuffer();
      userTurnBufRef.current = cleaned;
      setLiveUserText(cleaned);
      awaitingReplyRef.current = true;
      setAwaitingReply(true);
      armReplyWatchdog();
      ws.send(
        JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: cleaned }] }],
            turnComplete: true,
          },
        })
      );
    },
    [armReplyWatchdog, clearPlayback, resetSttTurnBuffer]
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
    setModelResponding(false);
    if (isOpeningTurnRef.current) {
      isOpeningTurnRef.current = false;
      openingProtocolDoneRef.current = false;
      setIsOpeningTurn(false);
      assistantTurnBufRef.current = "";
      setLiveAssistantText("");
    }
  }, [clearPlayback]);

  // Closes active sockets while preserving the primed playback AudioContext across reconnects.
  const resetSocket = useCallback(
    (preserveMic = false) => {
      connectSeqRef.current += 1;
      clearReplyWatchdog();
      closeSttSocket();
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
      pendingToolReplyRef.current = false;
      rotatingRef.current = false;
      userSpeakingRef.current = false;
      awaitingReplyRef.current = false;
      setUserSpeaking(false);
      setIsOpeningTurn(false);
      setModelResponding(false);
      setLiveUserText("");
      setLivePreviewText("");
      setLiveAssistantText("");
      setAwaitingReply(false);
      setConnected(false);
      setConnecting(false);
    },
    [clearPlayback, clearReplyWatchdog, closeSttSocket, teardownMic]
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
        ws.binaryType = "arraybuffer";
        wsRef.current = ws;

        // Open dedicated gemini-3.5-transcribe-live WebSocket in parallel for true real-time word-by-word captions.
        if (liveToken.transcribeWsUrl) {
          const sttWs = new WebSocket(liveToken.transcribeWsUrl);
          sttWs.binaryType = "arraybuffer";
          sttWsRef.current = sttWs;
          const sttDecoder = new TextDecoder();
          const sttModelName = liveToken.transcribeModel ?? "gemini-3.5-transcribe-live";

          const handleSttText = (rawText: string) => {
            if (connectSeqRef.current !== seq) return;
            let sttMsg: {
              setupComplete?: unknown;
              serverContent?: {
                interimInputTranscription?: { text?: string };
                inputTranscription?: { text?: string };
              };
            };
            try {
              sttMsg = JSON.parse(rawText);
            } catch {
              return;
            }
            if (sttMsg.setupComplete !== undefined) {
              sttReadyRef.current = true;
              return;
            }
            const sc = sttMsg.serverContent;
            if (!sc) return;
            if (sc.interimInputTranscription?.text) {
              if (speakingRef.current || awaitingReplyRef.current) return;
              sttInterimRef.current = sc.interimInputTranscription.text;
              setLivePreviewText(joinSttParts(sttCommittedPartsRef.current, sttInterimRef.current));
            }
            if (sc.inputTranscription?.text) {
              const seg = sc.inputTranscription.text.trim();
              if (seg && sttCommittedPartsRef.current.at(-1) !== seg) {
                sttCommittedPartsRef.current.push(seg);
              }
              sttInterimRef.current = "";
              setLivePreviewText(joinSttParts(sttCommittedPartsRef.current, ""));
              if (sttWaitingFinalRef.current) {
                commitSttToTutor();
              }
            }
          };

          sttWs.onopen = () => {
            if (connectSeqRef.current !== seq) {
              sttWs.close(1000, "Superseded");
              return;
            }
            sttWs.send(JSON.stringify({ setup: { model: `models/${sttModelName}` } }));
          };
          sttWs.onmessage = (event: MessageEvent) => {
            if (connectSeqRef.current !== seq) return;
            if (typeof event.data === "string") {
              handleSttText(event.data);
            } else if (event.data instanceof ArrayBuffer) {
              handleSttText(sttDecoder.decode(event.data));
            } else if (event.data instanceof Blob) {
              void event.data.text().then(handleSttText).catch(() => {});
            }
          };
          sttWs.onerror = () => {
            if (sttWsRef.current === sttWs) {
              sttReadyRef.current = false;
            }
          };
          sttWs.onclose = () => {
            if (sttWsRef.current === sttWs) {
              sttReadyRef.current = false;
              sttWsRef.current = null;
            }
          };
        }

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
              interimInputTranscription?: { text?: string };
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
              speakingRef.current = true;
              captureWorkletRef.current?.port.postMessage({ type: "aiSpeaking", value: true });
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
            clearReplyWatchdog();
            pendingToolReplyRef.current = true;
            awaitingReplyRef.current = true;
            setAwaitingReply(true);
            armReplyWatchdog();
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
            clearReplyWatchdog();
            setModelResponding(false);
            awaitingReplyRef.current = false;
            setAwaitingReply(false);
            pendingToolReplyRef.current = false;
            assistantTurnBufRef.current = "";
            setLiveAssistantText("");
            if (isOpeningTurnRef.current) {
              isOpeningTurnRef.current = false;
              openingProtocolDoneRef.current = false;
              setIsOpeningTurn(false);
            }
          }

          if (content.interimInputTranscription?.text) {
            const interim = content.interimInputTranscription.text.trim();
            if (interim) {
              setLivePreviewText(interim);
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
                clearReplyWatchdog();
                pendingToolReplyRef.current = false;
                if (!speakingRef.current) {
                  speakingRef.current = true;
                  captureWorkletRef.current?.port.postMessage({ type: "aiSpeaking", value: true });
                }
                awaitingReplyRef.current = false;
                setAwaitingReply(false);
                setModelResponding(true);
                enqueuePcm24k(part.inlineData.data);
              }
            }
          }

          if (content.outputTranscription?.text) {
            clearReplyWatchdog();
            pendingToolReplyRef.current = false;
            if (!speakingRef.current) {
              speakingRef.current = true;
              captureWorkletRef.current?.port.postMessage({ type: "aiSpeaking", value: true });
            }
            awaitingReplyRef.current = false;
            setAwaitingReply(false);
            setModelResponding(true);
            assistantTurnBufRef.current = appendTranscriptPiece(
              assistantTurnBufRef.current,
              content.outputTranscription.text
            );
            setLiveAssistantText(assistantTurnBufRef.current.trim());
          }

          if (content.turnComplete) {
            const userFinal = userTurnBufRef.current.trim();
            const assistantFinal = assistantTurnBufRef.current.trim();

            // Gemini 3.8 Live emits an empty turnComplete right after an async toolCall before speaking.
            // Keep Tutor thinking active until the post-tool spoken reply actually starts.
            if (!assistantFinal && pendingToolReplyRef.current) {
              setModelResponding(false);
              return;
            }

            clearReplyWatchdog();
            pendingToolReplyRef.current = false;
            awaitingReplyRef.current = false;
            setAwaitingReply(false);
            setModelResponding(false);
            signalPlaybackTurnComplete();

            if (isOpeningTurnRef.current) {
              openingProtocolDoneRef.current = true;
              assistantTurnBufRef.current = "";
              setLiveAssistantText("");
              if (mutedRef.current) {
                finishOpeningIfReady();
              }
              return;
            }

            if (assistantFinal) {
              userTurnBufRef.current = "";
              assistantTurnBufRef.current = "";
              userSpeakingRef.current = false;
              setUserSpeaking(false);
              setLiveUserText("");
              resetSttTurnBuffer();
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
          clearReplyWatchdog();
          closeSttSocket();
          teardownMic();
          clearPlayback(true);
          awaitingReplyRef.current = false;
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
      armReplyWatchdog,
      clearPlayback,
      clearReplyWatchdog,
      closeSttSocket,
      commitSttToTutor,
      enqueuePcm24k,
      finishOpeningIfReady,
      primeAudio,
      resetSocket,
      resetSttTurnBuffer,
      signalPlaybackTurnComplete,
      teardownMic,
    ]
  );

  useEffect(() => disconnect, [disconnect]);

  const displayedLiveUserText = liveUserText || livePreviewText;
  const liveUserInterim = !liveUserText && Boolean(livePreviewText);

  return useMemo(
    () => ({
      connected,
      connecting,
      micActive,
      micStarting,
      noiseFilterActive,
      userSpeaking,
      awaitingReply,
      speaking,
      isOpeningTurn,
      muted,
      audioLevel,
      aiAudioLevel,
      liveUserText: displayedLiveUserText,
      liveUserInterim,
      liveAssistantText,
      error,
      primeAudio,
      prepareMic,
      connect,
      disconnect,
      startMic,
      stopMic,
      sendNow,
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
      displayedLiveUserText,
      error,
      interrupt,
      isOpeningTurn,
      liveAssistantText,
      liveUserInterim,
      micActive,
      micStarting,
      muted,
      noiseFilterActive,
      prepareMic,
      primeAudio,
      sendNow,
      sendText,
      setMuted,
      speaking,
      startMic,
      stopMic,
      userSpeaking,
    ]
  );
}
