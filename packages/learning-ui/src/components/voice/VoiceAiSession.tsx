"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Keyboard,
  LayoutPanelLeft,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Radio,
  Send,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Dot } from "../brand/dot";
import { Button } from "../ui/button";
import { VOICE_MODE_META, type VoiceMode } from "../../shared/voice/modes";
import {
  VOICE_LIMITS,
  VOICE_LIVE_VOICES,
  type VoiceBoard as VoiceBoardData,
  type VoiceLiveVoiceName,
} from "../../shared/voice/schema";
import type { VoiceSessionView, VoiceStatusResponse } from "../../shared/voice/api";
import { useVoiceInput, type VoiceAudioTranscriber } from "../../lib/use-voice-input";
import { useVoiceSpeaker, type VoiceTtsFetcher } from "../../lib/use-voice-speaker";
import { cn } from "../../lib/utils";
import { VoiceBoard } from "./VoiceBoard";
import { VoiceSummaryCard } from "./VoiceSummaryCard";

export type VoiceAiVariant = "split" | "card" | "drawer" | "inline";

export type VoiceTurnCallbacks = {
  onSentence?: (sentence: string) => void;
};

export type VoiceStartOptions = {
  textOnly?: boolean;
};

export type VoiceLiveController = {
  connected: boolean;
  connecting: boolean;
  micActive: boolean;
  speaking: boolean;
  muted: boolean;
  audioLevel: number;
  liveUserText: string;
  liveAssistantText: string;
  error: string | null;
  onStartMic: (deviceId?: string) => Promise<boolean>;
  onStopMic: (notifyStreamEnd?: boolean) => void;
  onSendText: (text: string) => void;
  onSetMuted: (muted: boolean) => void;
  onInterrupt: () => void;
};

export type VoiceAiSessionProps = {
  mode: VoiceMode;
  variant?: VoiceAiVariant;
  title: string;
  topic?: string;
  description?: string;
  status: VoiceStatusResponse | null;
  session: VoiceSessionView | null;
  busy: boolean;
  streamingText?: string;
  error?: string | null;
  onStart: (options?: VoiceStartOptions) => void | Promise<void>;
  onSendTurn: (text: string, callbacks?: VoiceTurnCallbacks) => void | Promise<void>;
  onCancelTurn?: () => void;
  onFinish: () => void | Promise<void>;
  onRestart: () => void;
  fetchTtsAudio?: VoiceTtsFetcher;
  transcribeAudio?: VoiceAudioTranscriber;
  live?: VoiceLiveController | null;
  voiceName?: VoiceLiveVoiceName;
  onVoiceNameChange?: (voice: VoiceLiveVoiceName) => void;
  initialBoard?: VoiceBoardData | null;
  settingsHref?: string;
  className?: string;
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function VoiceAiSession({
  mode,
  variant = "card",
  title,
  topic,
  description,
  status,
  session,
  busy,
  streamingText,
  error,
  onStart,
  onSendTurn,
  onCancelTurn,
  onFinish,
  onRestart,
  fetchTtsAudio,
  transcribeAudio,
  live = null,
  voiceName = "Kore",
  onVoiceNameChange,
  initialBoard = null,
  settingsHref = "/settings",
  className,
}: VoiceAiSessionProps) {
  const meta = VOICE_MODE_META[mode];
  const compact = variant === "drawer" || variant === "inline";
  const isSplit = variant === "split";
  const isLive = Boolean(live?.connected);

  const [handsFree, setHandsFree] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [boardVisible, setBoardVisible] = useState(true);
  const [draft, setDraft] = useState("");
  const [pendingUserText, setPendingUserText] = useState<string | null>(null);
  const [elapsedTick, setElapsedTick] = useState(0);

  const streamedCurrentTurnRef = useRef(false);
  const lastSpokenKeyRef = useRef<string | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);

  const speaker = useVoiceSpeaker({ fetchAudio: fetchTtsAudio });

  const submitMessage = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned || !session || session.status !== "ACTIVE" || session.limitReached) return;
      if (live?.connected) {
        setDraft("");
        live.onSendText(cleaned);
        return;
      }
      if (busy) return;
      speaker.stop();
      streamedCurrentTurnRef.current = false;
      setPendingUserText(cleaned);
      setDraft("");
      try {
        await onSendTurn(
          cleaned,
          // Keep server TTS to one single call per full reply so voice identity never drifts between sentences.
          fetchTtsAudio
            ? undefined
            : {
                onSentence: (sentence) => {
                  streamedCurrentTurnRef.current = true;
                  speaker.enqueue(sentence);
                },
              }
        );
      } finally {
        setPendingUserText(null);
      }
    },
    [busy, fetchTtsAudio, live, onSendTurn, session, speaker]
  );

  const voiceInput = useVoiceInput({
    handsFree,
    transcribeAudio,
    onFinalCommit: (committed) => {
      void submitMessage(committed);
    },
  });

  // Automatically open text composer when browser lacks speech/mic support in cascaded mode.
  const showComposer = composerOpen || (!isLive && !voiceInput.supported);

  // Speak new assistant messages in cascaded mode (skipped when Gemini Live streams its own audio).
  useEffect(() => {
    if (isLive || live?.connecting) return;
    if (!session || session.status !== "ACTIVE") {
      lastSpokenKeyRef.current = null;
      return;
    }
    const lastIndex = session.transcript.length - 1;
    if (lastIndex < 0) return;
    const lastTurn = session.transcript[lastIndex];
    if (lastTurn.role !== "assistant") return;

    const key = `${session.id}:${lastIndex}`;
    if (lastSpokenKeyRef.current === key) return;
    lastSpokenKeyRef.current = key;

    if (streamedCurrentTurnRef.current) {
      streamedCurrentTurnRef.current = false;
      return;
    }

    if (!speaker.muted) {
      speaker.speakNow(lastTurn.content);
    }
  }, [isLive, live?.connecting, session, speaker]);

  // Stop audio and mic when session ends or unmounts.
  useEffect(() => {
    if (!session || session.status !== "ACTIVE") {
      speaker.stop();
      if (voiceInput.listening) {
        voiceInput.cancel();
      }
    }
  }, [session, speaker, voiceInput]);

  // Session timer tick.
  useEffect(() => {
    if (!session || session.status !== "ACTIVE") return;
    const startedMs = Date.parse(session.startedAt);
    const compute = () => {
      if (Number.isNaN(startedMs)) return session.elapsedSeconds;
      return Math.max(session.elapsedSeconds, Math.floor((Date.now() - startedMs) / 1000));
    };
    setElapsedTick(compute());
    const id = setInterval(() => setElapsedTick(compute()), 1000);
    return () => clearInterval(id);
  }, [session]);

  const activeBoard = session?.board ?? initialBoard;
  const latestAssistant = useMemo(() => {
    if (!session) return null;
    for (let i = session.transcript.length - 1; i >= 0; i -= 1) {
      if (session.transcript[i].role === "assistant") return session.transcript[i].content;
    }
    return null;
  }, [session]);

  const captionText =
    (isLive ? live?.liveAssistantText.trim() : "") ||
    streamingText?.trim() ||
    latestAssistant ||
    meta.openingFallback;

  const isListening = isLive ? Boolean(live?.micActive) : voiceInput.listening;
  const isSpeaking = isLive ? Boolean(live?.speaking) : speaker.speaking;
  const isMuted = isLive ? Boolean(live?.muted) : speaker.muted;
  const currentAudioLevel = isLive ? (live?.audioLevel ?? 0) : voiceInput.audioLevel;
  const liveUserCaption = isLive ? live?.liveUserText : voiceInput.liveTranscript || pendingUserText;

  const handleMicToggle = async () => {
    if (!session || session.status !== "ACTIVE" || session.limitReached) return;
    if (isLive && live) {
      if (live.micActive) {
        setHandsFree(false);
        live.onStopMic(true);
      } else {
        if (live.speaking) live.onInterrupt();
        await live.onStartMic(voiceInput.selectedDeviceId || undefined);
      }
      return;
    }

    if (voiceInput.transcribing) return;
    if (voiceInput.listening) {
      const spoken = await voiceInput.stop();
      voiceInput.clear();
      if (spoken) {
        void submitMessage(spoken);
      }
      return;
    }
    if (speaker.speaking || busy) {
      speaker.stop();
      onCancelTurn?.();
    }
    if (!voiceInput.supported) {
      setComposerOpen(true);
      textInputRef.current?.focus();
      return;
    }
    await voiceInput.start();
  };

  const handleHandsFreeToggle = async () => {
    if (isLive && live) {
      const next = !handsFree;
      setHandsFree(next);
      if (next && !live.micActive) {
        await live.onStartMic(voiceInput.selectedDeviceId || undefined);
      } else if (!next && live.micActive) {
        live.onStopMic(true);
      }
      return;
    }
    setHandsFree((prev) => !prev);
  };

  const handleMuteToggle = () => {
    if (isLive && live) {
      live.onSetMuted(!live.muted);
      return;
    }
    speaker.setMuted(!speaker.muted);
  };

  const handleInterrupt = () => {
    if (isLive && live) {
      live.onInterrupt();
      return;
    }
    speaker.stop();
    if (busy) {
      onCancelTurn?.();
    }
  };

  const handleStartWithText = () => {
    setComposerOpen(true);
    speaker.setMuted(true);
    void onStart({ textOnly: true });
  };

  const handleRestart = () => {
    speaker.stop();
    voiceInput.cancel();
    voiceInput.clear();
    setHandsFree(false);
    setDraft("");
    setTranscriptOpen(false);
    onRestart();
  };

  // 1. Finished summary screen.
  if (session && session.status === "FINISHED" && session.summary) {
    return (
      <div className={cn("space-y-4", className)} data-testid="voice-session-finished">
        <VoiceSummaryCard mode={mode} summary={session.summary} onRestart={handleRestart} />
        <div className="border border-border bg-card">
          <button
            type="button"
            onClick={() => setTranscriptOpen((open) => !open)}
            className="flex min-h-11 w-full items-center justify-between px-4 py-2.5 text-left text-sm font-semibold text-foreground hover:bg-muted"
            aria-expanded={transcriptOpen}
          >
            <span className="flex items-center gap-2">
              <MessageSquareText className="size-4 text-primary" aria-hidden />
              Session transcript ({session.transcript.length} messages)
            </span>
            <span className="text-xs text-muted-foreground">{transcriptOpen ? "Hide" : "Show"}</span>
          </button>
          {transcriptOpen ? (
            <div
              role="log"
              aria-live="polite"
              className="max-h-72 space-y-2.5 overflow-y-auto border-t border-border p-4 text-sm"
            >
              {session.transcript.map((turn, idx) => (
                <div key={idx} className="space-y-0.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {turn.role === "user" ? "You" : meta.label}
                  </p>
                  <p className="leading-relaxed text-foreground">{turn.content}</p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // 2. Explicit start / consent state.
  if (!session) {
    const unavailable = status !== null && !status.available;
    return (
      <div
        className={cn(
          "border border-border bg-card text-card-foreground",
          compact ? "p-4" : "p-5 sm:p-6",
          className
        )}
        data-testid="voice-session-ready"
      >
        <div className="flex items-start gap-4">
          <div className="shrink-0">
            <Dot mood={meta.readyMood} size={compact ? 44 : 56} />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-secondary px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-secondary-foreground">
                {meta.label}
              </span>
              {status?.liveAvailable ? (
                <span className="bg-primary px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-primary-foreground">
                  Live voice
                </span>
              ) : null}
              {status?.source === "platform" && status.remainingTurns !== null ? (
                <span className="border border-border bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                  {status.remainingTurns} turns left today
                </span>
              ) : null}
            </div>
            <h3 className={cn("font-heading font-bold text-foreground", compact ? "text-base" : "text-lg")}>
              {title}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{description ?? meta.description}</p>
            {topic ? (
              <p className="border border-border bg-background px-3 py-2 text-xs text-foreground">
                <span className="font-semibold text-muted-foreground">Focus: </span>
                {topic}
              </p>
            ) : null}
          </div>
        </div>

        <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
          Audio is not stored. Only the text transcript is saved. You can switch between speaking and typing at any time.
        </p>

        {error ? (
          <p role="alert" className="mt-3 border border-destructive bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        ) : null}

        {unavailable ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-border bg-background p-3 text-sm">
            <span className="text-muted-foreground">
              Add an AI provider key in Settings to start a voice session.
            </span>
            <a
              href={settingsHref}
              className="inline-flex min-h-10 items-center bg-primary px-4 text-sm font-bold text-primary-foreground hover:bg-primary/90"
            >
              Open Settings
            </a>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                onClick={() => void onStart()}
                disabled={busy}
                size={compact ? "sm" : "default"}
                className="min-h-11"
              >
                {busy ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> : <Mic className="size-4" aria-hidden />}
                {busy ? "Connecting..." : meta.startCta}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleStartWithText}
                disabled={busy}
                size={compact ? "sm" : "default"}
                className="min-h-11"
              >
                <Keyboard className="size-4" aria-hidden />
                Type instead
              </Button>
            </div>

            {onVoiceNameChange && status?.liveAvailable ? (
              <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <span>Voice</span>
                <select
                  aria-label="Tutor voice"
                  value={voiceName}
                  onChange={(e) => onVoiceNameChange(e.target.value as VoiceLiveVoiceName)}
                  disabled={busy}
                  className="min-h-10 border border-border bg-background px-2.5 text-xs font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {VOICE_LIVE_VOICES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  // 3. Active session UI.
  const orbActive = isListening || isSpeaking;
  const working = busy || voiceInput.transcribing || Boolean(live?.connecting);
  const statusLabel = live?.connecting
    ? "Connecting live..."
    : isListening
      ? handsFree && isLive
        ? "Live mic open..."
        : "Listening..."
      : voiceInput.transcribing
        ? "Transcribing..."
        : busy
          ? "Thinking..."
          : isSpeaking
            ? "Speaking..."
            : session.limitReached
              ? "Turn limit reached"
              : "Your turn";

  const showBoardPanel = Boolean(activeBoard) && (isSplit ? boardVisible : boardVisible && meta.supportsBoard);
  const activeError = error ?? live?.error ?? voiceInput.error;

  return (
    <div
      className={cn(
        "border border-border bg-card text-card-foreground",
        isSplit && showBoardPanel ? "grid gap-0 lg:grid-cols-12" : "flex flex-col",
        className
      )}
      data-testid="voice-session-active"
    >
      <div className={cn("flex min-w-0 flex-col", isSplit && showBoardPanel ? "lg:col-span-6 lg:border-r lg:border-border" : "")}>
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="bg-primary px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-primary-foreground">
              {meta.shortLabel}
            </span>
            {isLive ? (
              <span className="border border-primary bg-secondary px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary">
                Live
              </span>
            ) : null}
            <span className="truncate text-sm font-semibold text-foreground">{session.title}</span>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground tabular-nums">
            <span aria-label="Elapsed time">{formatClock(elapsedTick)}</span>
            <span aria-label="Turn count">
              {session.turnCount} / {session.maxTurns} turns
            </span>
            {activeBoard ? (
              <button
                type="button"
                onClick={() => setBoardVisible((v) => !v)}
                className="inline-flex min-h-8 items-center gap-1 border border-border bg-background px-2 text-xs font-semibold text-foreground hover:bg-muted"
                aria-pressed={boardVisible}
              >
                <LayoutPanelLeft className="size-3.5" aria-hidden />
                Board
              </button>
            ) : null}
          </div>
        </div>

        {/* Center stage: flat Cobalt orb + live caption */}
        <div className={cn("flex flex-1 flex-col items-center justify-center text-center", compact ? "gap-3 p-4" : "gap-4 p-5 sm:p-6")}>
          <div className="flex flex-col items-center gap-2">
            <div
              className={cn(
                "flex items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors",
                compact ? "size-16" : "size-20",
                orbActive ? "ring-4 ring-brand-yellow ring-offset-2 ring-offset-card" : "border-2 border-foreground"
              )}
              aria-hidden
            >
              {working ? (
                <Loader2 className={cn("motion-safe:animate-spin", compact ? "size-7" : "size-8")} />
              ) : isListening ? (
                <Mic className={compact ? "size-7" : "size-8"} />
              ) : isSpeaking ? (
                <Volume2 className={compact ? "size-7" : "size-8"} />
              ) : (
                <Radio className={compact ? "size-7" : "size-8"} />
              )}
            </div>
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground" aria-live="polite">
              {statusLabel}
            </span>
            {isListening && (isLive || voiceInput.usingRecorder) ? (
              <div className="flex flex-col items-center gap-1">
                <div
                  className="h-2 w-40 overflow-hidden border border-border bg-secondary"
                  aria-label="Microphone level"
                >
                  <div
                    className="h-full bg-primary transition-[width] duration-75"
                    style={{ width: `${Math.max(8, Math.round(currentAudioLevel * 100))}%` }}
                  />
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {handsFree
                    ? "Speak naturally; pause and the tutor replies right away"
                    : "Speak clearly, then tap mic again to send"}
                </span>
              </div>
            ) : null}
          </div>

          <div
            className="w-full max-w-xl border border-border bg-background px-4 py-3 text-left text-sm leading-relaxed text-foreground"
            aria-live="polite"
            data-testid="voice-caption"
          >
            {captionText}
          </div>

          {liveUserCaption ? (
            <div className="w-full max-w-xl border border-primary bg-secondary px-3.5 py-2 text-left text-sm text-secondary-foreground">
              <span className="text-xs font-bold uppercase tracking-wider text-primary">You: </span>
              {liveUserCaption}
            </div>
          ) : null}

          {session.limitReached ? (
            <div className="w-full max-w-xl border border-brand-yellow bg-secondary px-3.5 py-2.5 text-left text-sm text-foreground">
              You have reached the turn limit for this session. Finish now to see your summary and next steps.
            </div>
          ) : null}

          {activeError ? (
            <p
              role="alert"
              className="w-full max-w-xl border border-destructive bg-destructive/5 px-3 py-2 text-left text-xs text-destructive"
            >
              {activeError}
            </p>
          ) : null}
        </div>

        {/* Control bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={() => void handleMicToggle()}
              disabled={session.limitReached || voiceInput.transcribing || Boolean(live?.connecting) || (!isLive && busy && !isListening)}
              variant={isListening ? "destructive" : "default"}
              size="icon"
              aria-label={isListening ? "Stop and send voice answer" : "Start speaking"}
              title={isListening ? "Stop and send" : "Speak"}
              className="size-12 rounded-full"
            >
              {isListening ? <MicOff className="size-5" aria-hidden /> : <Mic className="size-5" aria-hidden />}
            </Button>

            {isLive || voiceInput.supported ? (
              <Button
                type="button"
                variant={handsFree ? "secondary" : "outline"}
                size="sm"
                onClick={() => void handleHandsFreeToggle()}
                aria-pressed={handsFree}
                className="min-h-11 text-xs"
              >
                {handsFree ? "Hands-free on" : "Hands-free"}
              </Button>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleMuteToggle}
              aria-label={isMuted ? "Unmute AI voice" : "Mute AI voice"}
              aria-pressed={isMuted}
              title={isMuted ? "Unmute" : "Mute"}
              className="size-12 rounded-full"
            >
              {isMuted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
            </Button>

            {isSpeaking || (!isLive && busy) ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleInterrupt}
                aria-label="Interrupt AI response"
                className="min-h-11 text-xs"
              >
                <Square className="size-3.5" aria-hidden />
                Stop
              </Button>
            ) : null}

            <Button
              type="button"
              variant={showComposer ? "secondary" : "outline"}
              size="icon"
              onClick={() => setComposerOpen((open) => !open)}
              aria-label="Toggle text input"
              aria-pressed={showComposer}
              title="Type answer"
              className="size-12 rounded-full"
            >
              <Keyboard className="size-5" aria-hidden />
            </Button>

            <Button
              type="button"
              variant={transcriptOpen ? "secondary" : "outline"}
              size="icon"
              onClick={() => setTranscriptOpen((open) => !open)}
              aria-label="Toggle transcript"
              aria-pressed={transcriptOpen}
              title="Transcript"
              className="size-12 rounded-full"
            >
              <MessageSquareText className="size-5" aria-hidden />
            </Button>

            {(isLive || voiceInput.usingRecorder) && voiceInput.devices.length > 1 ? (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="sr-only">Select microphone</span>
                <select
                  aria-label="Microphone device"
                  value={voiceInput.selectedDeviceId}
                  onChange={(e) => voiceInput.setSelectedDeviceId(e.target.value)}
                  disabled={isListening || working}
                  className="min-h-11 max-w-44 truncate border border-border bg-card px-2.5 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <option value="">Default mic</option>
                  {voiceInput.devices.map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <Button
            type="button"
            variant={session.limitReached ? "default" : "outline"}
            size="sm"
            onClick={() => void onFinish()}
            disabled={busy}
            className="min-h-11"
          >
            <CheckCircle2 className="size-4" aria-hidden />
            {session.canFinish ? meta.finishCta : "End session"}
          </Button>
        </div>

        {/* Text fallback / hybrid composer */}
        {showComposer && !session.limitReached ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitMessage(draft);
            }}
            className="flex items-end gap-2 border-t border-border p-3"
          >
            <label htmlFor={`voice-input-${session.id}`} className="sr-only">
              Type your response
            </label>
            <textarea
              id={`voice-input-${session.id}`}
              ref={textInputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submitMessage(draft);
                }
              }}
              rows={2}
              maxLength={VOICE_LIMITS.turnTextMax}
              placeholder={
                isLive || voiceInput.supported
                  ? "Or type your response here (Enter to send)..."
                  : "Speech recognition is not available in this browser. Type your response..."
              }
              disabled={!isLive && busy}
              className="min-h-11 flex-1 resize-none border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-primary"
            />
            <Button
              type="submit"
              size="sm"
              disabled={(!isLive && busy) || !draft.trim()}
              aria-label="Send response"
              className="min-h-11 shrink-0"
            >
              <Send className="size-4" aria-hidden />
              Send
            </Button>
          </form>
        ) : null}

        {/* Collapsible transcript log */}
        {transcriptOpen ? (
          <div
            role="log"
            aria-live="polite"
            aria-label="Conversation transcript"
            className="max-h-60 space-y-2.5 overflow-y-auto border-t border-border bg-background p-4 text-sm"
            data-testid="voice-transcript"
          >
            {session.transcript.map((turn, idx) => (
              <div key={idx} className="space-y-0.5">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {turn.role === "user" ? "You" : meta.label}
                </p>
                <p className="leading-relaxed text-foreground">{turn.content}</p>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Visual board panel */}
      {showBoardPanel && activeBoard ? (
        <div
          className={cn(
            isSplit ? "border-t border-border lg:col-span-6 lg:border-t-0" : "border-t border-border"
          )}
        >
          <VoiceBoard board={activeBoard} className="border-0" />
        </div>
      ) : null}
    </div>
  );
}
