"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Headphones,
  Keyboard,
  LayoutPanelLeft,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Radio,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  PhoneOff,
  Minimize2,
  Maximize2,
} from "lucide-react";
import { Dot } from "../brand/dot";
import { Button } from "../ui/button";
import { playCallSound, primeCallSounds } from "../../lib/call-sounds";
import { TutorAvatar } from "./TutorAvatar";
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
  micStarting?: boolean;
  noiseFilterActive?: boolean;
  headphonesMode?: boolean;
  noisyRoom?: boolean;
  livePreviewEnabled?: boolean;
  userSpeaking?: boolean;
  awaitingReply?: boolean;
  speaking: boolean;
  isOpeningTurn?: boolean;
  muted: boolean;
  audioLevel: number;
  aiAudioLevel?: number;
  liveUserText: string;
  liveUserInterim?: boolean;
  liveAssistantText: string;
  error: string | null;
  onStartMic: (deviceId?: string) => Promise<boolean>;
  onStopMic: (notifyStreamEnd?: boolean) => void;
  onSendNow?: () => void;
  onSendText: (text: string) => void;
  onSetMuted: (muted: boolean) => void;
  onInterrupt: () => void;
  onReconnect?: () => void;
  onToggleHeadphonesMode?: () => void;
  onToggleNoisyRoom?: () => void;
  onToggleLivePreview?: () => void;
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
  suppressLocalSpeaker?: boolean;
  voiceName?: VoiceLiveVoiceName;
  onVoiceNameChange?: (voice: VoiceLiveVoiceName) => void;
  initialBoard?: VoiceBoardData | null;
  settingsHref?: string;
  /** "button" shows a single Let's start button instead of the full intro card. */
  startStyle?: "card" | "button";
  /** The signed-in learner's picture and name, shown on their call tile. */
  userImage?: string | null;
  userName?: string | null;
  className?: string;
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** The learner's picture, or their initials when there is no picture or it does not load. */
function UserPicture({ image, name }: { image?: string | null; name?: string | null }) {
  const [failed, setFailed] = useState(false);
  const initials =
    (name ?? "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() ?? "")
      .join("") || "You";
  if (image && !failed) {
    // A plain img keeps this shared package free of Next.js imports.
    return <img src={image} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-full object-cover" />;
  }
  return <span className="flex size-full items-center justify-center bg-primary text-3xl font-bold text-primary-foreground">{initials}</span>;
}

const CHAT_QUICK_REPLIES: Record<VoiceMode, string[]> = {
  "learn-new": ["Explain it simpler", "Give me an example", "Test me on this"],
  scenario: ["What do the logs show?", "Give me a hint", "What would you do?"],
  interview: ["Can you repeat the question?", "Let me think for a moment"],
  exercise: ["Give me a hint", "Check my approach", "What should I do first?"],
  recall: ["Give me a hint", "Skip this one"],
};

const LEVEL_BAR_SHAPE = [0.35, 0.6, 0.85, 1, 0.8, 0.55, 0.9, 0.7, 0.45, 0.75, 0.5, 0.3];

/** Sound bars that move with a voice level (0 to 1). Flat and dim when nobody is speaking. */
function LevelBars({ level, active }: { level: number; active: boolean }) {
  const boosted = Math.min(1, Math.sqrt(Math.max(0, level)));
  return (
    <div className="flex h-10 items-center justify-center gap-1.5" aria-hidden>
      {LEVEL_BAR_SHAPE.map((shape, index) => (
        <span
          key={index}
          className="w-1.5 rounded-full bg-current"
          style={{
            height: `${active ? 14 + boosted * shape * 86 : 10}%`,
            opacity: active ? 1 : 0.3,
            transition: "height 90ms ease-out, opacity 150ms ease-out",
          }}
        />
      ))}
    </div>
  );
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
  suppressLocalSpeaker = false,
  voiceName = "Kore",
  onVoiceNameChange,
  initialBoard = null,
  settingsHref = "/settings",
  startStyle = "card",
  userImage,
  userName,
  className,
}: VoiceAiSessionProps) {
  const meta = VOICE_MODE_META[mode];
  const compact = variant === "drawer" || variant === "inline";
  const isSplit = variant === "split";
  const isLive = Boolean(live?.connected);
  const isLiveDropped = Boolean(live && !live.connected && !live.connecting && live.onReconnect);
  const localSpeakerDisabled = suppressLocalSpeaker || isLive || isLiveDropped || Boolean(live?.connecting);

  const [handsFree, setHandsFree] = useState(false);
  const [liveTapToTalk, setLiveTapToTalk] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [textStarted, setTextStarted] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [boardVisible, setBoardVisible] = useState(true);
  const [draft, setDraft] = useState("");
  const [pendingUserText, setPendingUserText] = useState<string | null>(null);
  const [elapsedTick, setElapsedTick] = useState(0);

  const streamedCurrentTurnRef = useRef(false);
  const lastSpokenKeyRef = useRef<string | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const timelineContainerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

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
  const showComposer = composerOpen || (!isLive && !isLiveDropped && !voiceInput.supported);

  // Strict single-audio-owner guard: stop local TTS immediately whenever Live is active or pending.
  useEffect(() => {
    if (localSpeakerDisabled) {
      speaker.stop();
      return;
    }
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
  }, [localSpeakerDisabled, session, speaker]);

  const { stop: stopSpeaker } = speaker;
  const { cancel: cancelVoiceInput, listening: voiceListening } = voiceInput;
  const liveMicActive = Boolean(live?.micActive);
  const stopLiveMic = live?.onStopMic;

  // Stop audio and mic when session ends, reaches turn limit, or unmounts.
  useEffect(() => {
    if (!session || session.status !== "ACTIVE") {
      stopSpeaker();
      if (voiceListening) {
        cancelVoiceInput();
      }
      if (liveMicActive && stopLiveMic) {
        stopLiveMic(false);
      }
      return;
    }
    if (session.limitReached) {
      if (voiceListening) {
        cancelVoiceInput();
      }
      if (liveMicActive && stopLiveMic) {
        stopLiveMic(false);
      }
    }
  }, [cancelVoiceInput, liveMicActive, session, stopLiveMic, stopSpeaker, voiceListening]);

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
  const isListening = isLive ? Boolean(live?.micActive) : voiceInput.listening;
  const isSpeaking = isLive ? Boolean(live?.speaking) : speaker.speaking;
  const isMuted = isLive ? Boolean(live?.muted) : speaker.muted;
  const isAwaitingReply = isLive ? Boolean(live?.awaitingReply) : busy;
  const currentAudioLevel = isLive ? (live?.audioLevel ?? 0) : voiceInput.audioLevel;
  const currentAiAudioLevel = isLive ? (live?.aiAudioLevel ?? 0) : 0;
  const liveUserCaption = (isLive ? live?.liveUserText : voiceInput.liveTranscript || pendingUserText)?.trim() || "";
  const liveAssistantCaption = (isLive ? live?.liveAssistantText : streamingText)?.trim() || "";

  const latestAssistantIndex = useMemo(() => {
    if (!session) return -1;
    for (let i = session.transcript.length - 1; i >= 0; i -= 1) {
      if (session.transcript[i].role === "assistant") return i;
    }
    return -1;
  }, [session]);

  // Scroll only the inner timeline container (never hijacks outer page scroll),
  // and pause auto-scroll while the learner is reading older messages above.
  useEffect(() => {
    const el = timelineContainerRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [session?.transcript.length, liveUserCaption, liveAssistantCaption, isAwaitingReply]);

  const handleMicToggle = async () => {
    if (!session || session.status !== "ACTIVE" || session.limitReached) return;
    if (isLive && live) {
      if (live.micStarting) return;
      if (live.micActive) {
        // In full-duplex live mode, toggling mic simply mutes/unmutes without forcing turn end.
        live.onStopMic(liveTapToTalk);
      } else {
        if (liveTapToTalk && live.speaking) live.onInterrupt();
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

  const handleMicToggleRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    handleMicToggleRef.current = handleMicToggle;
  });

  // Desktop Spacebar shortcut for mic mute/talk toggle when focus is outside form controls.
  useEffect(() => {
    if (!session || session.status !== "ACTIVE" || session.limitReached) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      void handleMicToggleRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [session]);

  const handleHandsFreeToggle = async () => {
    if (isLive && live) {
      const nextTapToTalk = !liveTapToTalk;
      setLiveTapToTalk(nextTapToTalk);
      if (!nextTapToTalk && !live.micActive) {
        await live.onStartMic(voiceInput.selectedDeviceId || undefined);
      } else if (nextTapToTalk && live.micActive) {
        live.onStopMic(false);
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
    setTextStarted(true);
    setComposerOpen(true);
    speaker.setMuted(true);
    void onStart({ textOnly: true });
  };

  const handleRestart = () => {
    setTextStarted(false);
    speaker.stop();
    voiceInput.cancel();
    voiceInput.clear();
    setHandsFree(false);
    setLiveTapToTalk(false);
    setDraft("");
    setTranscriptOpen(false);
    onRestart();
  };

  // A live call fills the window (like a video call). The interview is also locked and full screen:
  // the learner can only leave with the red button. Other modes can be minimized with the button or Esc.
  // The small drawer and inline versions never take over the page.
  const immersive = mode === "interview" && isLive;
  const [minimized, setMinimized] = useState(false);
  const overlay = isLive && !compact && (immersive || !minimized);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!overlay) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [overlay]);

  useEffect(() => {
    if (!overlay || immersive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMinimized(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [overlay, immersive]);

  useEffect(() => {
    if (!isLive) setMinimized(false);
  }, [isLive]);

  useEffect(() => {
    if (!immersive) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    onFullscreenChange();
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [immersive]);

  // A short sound when the live call connects, and one when the learner ends it.
  const wasLiveRef = useRef(false);
  useEffect(() => {
    if (isLive && !wasLiveRef.current) playCallSound("start");
    wasLiveRef.current = isLive;
  }, [isLive]);
  const endCall = () => {
    playCallSound("end");
    void onFinish();
  };

  // Typing is the main way to talk: show a chat app instead of the call stage.
  const chatMode = !isLive && !isLiveDropped && Boolean(session) && (textStarted || !voiceInput.supported);
  const chatSessionId = session?.id;
  useEffect(() => {
    if (chatMode) textInputRef.current?.focus();
  }, [chatMode, chatSessionId]);
  // The message box grows with the text. Shrink it back after a message is sent.
  useEffect(() => {
    if (!draft && textInputRef.current) textInputRef.current.style.height = "auto";
  }, [draft]);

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
    if (startStyle === "button") {
      return (
        <div className={cn("flex flex-col items-center gap-4 py-2 text-center", className)} data-testid="voice-session-ready">
          {error ? (
            <p role="alert" className="w-full max-w-xl border border-destructive bg-destructive/5 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          ) : null}
          {unavailable ? (
            <div className="flex w-full max-w-xl flex-wrap items-center justify-between gap-3 border border-border bg-card p-3 text-sm">
              <span className="text-muted-foreground">Add an AI provider key in Settings to start a voice session.</span>
              <a
                href={settingsHref}
                className="inline-flex min-h-10 items-center bg-primary px-4 text-sm font-bold text-primary-foreground hover:bg-primary/90"
              >
                Open Settings
              </a>
            </div>
          ) : (
            <>
              <Button
                type="button"
                onClick={() => {
                  // Browsers allow full screen and sound only right after a click, so ask for both here.
                  if (mode === "interview") void document.documentElement.requestFullscreen?.().catch(() => undefined);
                  primeCallSounds();
                  void onStart();
                }}
                disabled={busy}
                className="h-14 min-w-64 px-10 text-base font-bold"
              >
                {busy ? <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden /> : <Mic className="size-5" aria-hidden />}
                {busy ? "Connecting..." : "Let's start"}
              </Button>
              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-semibold text-muted-foreground">
                {onVoiceNameChange && status?.liveAvailable ? (
                  <label className="flex items-center gap-2">
                    <span>Voice</span>
                    <select
                      aria-label="Tutor voice"
                      value={voiceName}
                      onChange={(e) => onVoiceNameChange(e.target.value as VoiceLiveVoiceName)}
                      disabled={busy}
                      className="min-h-9 border border-border bg-background px-2 text-xs font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      {VOICE_LIVE_VOICES.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <button
                  type="button"
                  onClick={handleStartWithText}
                  disabled={busy}
                  className="flex min-h-9 items-center gap-1.5 text-foreground underline underline-offset-4 hover:text-primary disabled:opacity-50"
                >
                  <Keyboard className="size-3.5" aria-hidden />
                  Type instead
                </button>
                {status?.source === "platform" && status.remainingTurns !== null ? (
                  <span className="tabular-nums">{status.remainingTurns} turns left today</span>
                ) : null}
              </div>
              <p className="max-w-md text-xs text-muted-foreground">Audio is not stored. Only the text transcript is saved.</p>
            </>
          )}
        </div>
      );
    }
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
                onClick={() => {
                  // Browsers allow full screen and sound only right after a click, so ask for both here.
                  if (mode === "interview") void document.documentElement.requestFullscreen?.().catch(() => undefined);
                  primeCallSounds();
                  void onStart();
                }}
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

  // 3. Active session UI with a reactive Live Call Stage and chronological timeline.
  const isMicStarting = Boolean(live?.micStarting);
  const working = isAwaitingReply || voiceInput.transcribing || Boolean(live?.connecting) || isMicStarting;
  const stageKind =
    live?.connecting || isMicStarting
      ? "connecting"
      : session.limitReached
        ? "limit"
        : isLiveDropped
          ? "muted"
          : isLive
            ? isSpeaking
              ? "speaking"
              : isAwaitingReply
                ? "thinking"
                : isListening
                  ? "listening"
                  : "muted"
            : isListening
              ? "listening"
              : voiceInput.transcribing || isAwaitingReply
                ? "thinking"
                : isSpeaking
                  ? "speaking"
                  : "ready";

  const statusLabel = live?.connecting
    ? "Connecting live..."
    : isMicStarting
      ? "Opening mic..."
      : session.limitReached
        ? "Session limit reached"
        : isLiveDropped
          ? "Live paused"
          : isLive
            ? isSpeaking
              ? "Tutor speaking"
              : isAwaitingReply
                ? "Tutor thinking"
                : isListening
                  ? "Listening to you"
                  : "Mic muted"
            : isListening
              ? "Listening to you"
              : voiceInput.transcribing
                ? "Transcribing..."
                : isAwaitingReply
                  ? "Thinking..."
                  : isSpeaking
                    ? "Tutor speaking"
                    : "Your turn";

  const statusHint = isMicStarting
    ? "Initializing microphone..."
    : isLiveDropped
      ? "Live voice connection paused. Tap Reconnect live to continue."
      : isLive
        ? isSpeaking
          ? liveTapToTalk
            ? "Tap Stop anytime to interrupt."
            : live?.headphonesMode
              ? "Live call active. Speak clearly or tap Stop to interrupt."
              : "Tutor is speaking. Tap Stop anytime to interrupt."
          : isAwaitingReply
            ? "Got your point. Tutor is replying..."
            : isListening
              ? liveTapToTalk
                ? "Speak clearly, then tap the mic or press Space to send."
                : "Speak naturally. Take pauses while explaining, or tap Done speaking when finished."
              : "Mic is muted. Click Unmute or press Space to speak, or type below."
        : isListening
          ? handsFree
            ? "Speak naturally; pause and the tutor replies right away."
            : "Speak clearly, then tap the mic or press Space to send."
          : isAwaitingReply
            ? "Preparing your tutor's response..."
            : isSpeaking
              ? "Tap Mic or Stop anytime to interrupt."
              : "Tap the mic or press Space to speak, or click Type below.";

  const waveBarWeights = [0.42, 0.78, 1.0, 0.86, 0.96, 0.7, 0.48];
  const activeWaveLevel =
    stageKind === "speaking"
      ? Math.max(0.22, currentAiAudioLevel)
      : stageKind === "listening"
        ? Math.max(0.14, currentAudioLevel)
        : 0;

  const showBoardPanel = Boolean(activeBoard) && (isSplit ? boardVisible : boardVisible && meta.supportsBoard);
  const boardInCall = overlay && showBoardPanel && Boolean(activeBoard);
  const PARTNER_LABEL: Record<VoiceMode, string> = {
    interview: "Interviewer",
    scenario: "Teammate",
    exercise: "Coach",
    "learn-new": "Tutor",
    recall: "Quiz coach",
  };
  const partnerLabel = PARTNER_LABEL[mode];
  const activeError = error ?? live?.error ?? voiceInput.error;
  const isOpeningTurn = isLive && Boolean(live?.isOpeningTurn);
  const showIncomingTutorBubble = !isOpeningTurn && (Boolean(liveAssistantCaption) || (isAwaitingReply && !isSpeaking));

  const composerNode = showComposer && !session.limitReached ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitMessage(draft);
            }}
            className={cn("flex items-end gap-2 border-t p-3", overlay ? "border-background/15 bg-foreground sm:px-8" : "border-border")}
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
  ) : null;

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
        {isLive ? (
          <div
            className={cn("flex min-w-0 flex-1 flex-col", overlay && "fixed inset-0 bg-foreground text-background")}
            style={overlay ? { zIndex: 1000 } : compact ? undefined : { minHeight: isSplit ? "min(70vh, 640px)" : "min(78vh, 760px)" }}
            role={overlay ? "dialog" : undefined}
            aria-modal={overlay ? true : undefined}
            aria-label={overlay ? (immersive ? "Interview in progress" : `${meta.label} call`) : undefined}
            data-testid="voice-live-call"
          >
            <div className={cn("flex items-center justify-between gap-3 border-b px-4 py-3", overlay ? "border-background/15 sm:px-8" : "border-border")}>
              <div className="flex min-w-0 items-center gap-3">
                {overlay ? (
                  <span className="flex shrink-0 items-center gap-2 text-xs font-bold uppercase tracking-wider">
                    <span className={cn("size-2.5 rounded-full motion-safe:animate-pulse", immersive ? "bg-destructive" : "bg-brand-yellow")} aria-hidden />
                    {immersive ? "Interview in progress" : `${meta.label} call`}
                  </span>
                ) : null}
                <span className={cn("truncate text-sm font-semibold", overlay ? "text-background/70" : "text-foreground")}>{session.title}</span>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {immersive && !isFullscreen ? (
                  <button
                    type="button"
                    onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}
                    className="border border-background/30 px-3 py-1.5 text-xs font-bold hover:bg-background/10"
                  >
                    Go full screen
                  </button>
                ) : null}
                {!immersive && !compact ? (
                  <button
                    type="button"
                    onClick={() => setMinimized((value) => !value)}
                    aria-label={overlay ? "Minimize call" : "Open call in full window"}
                    title={overlay ? "Minimize (Esc)" : "Full window"}
                    className={cn(
                      "flex items-center gap-1.5 border px-2.5 py-1.5 text-xs font-bold",
                      overlay ? "border-background/30 hover:bg-background/10" : "border-border hover:bg-muted"
                    )}
                  >
                    {overlay ? <Minimize2 className="size-3.5" aria-hidden /> : <Maximize2 className="size-3.5" aria-hidden />}
                    {overlay ? "Minimize" : "Full window"}
                  </button>
                ) : null}
                <span className={cn("text-sm font-semibold tabular-nums", overlay ? "text-background" : "text-muted-foreground")} aria-label="Elapsed time">
                  {formatClock(elapsedTick)}
                </span>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className={cn("flex min-h-0 flex-1 items-center justify-center bg-foreground", compact ? "p-3" : boardInCall ? "min-h-72 p-4" : "p-4 sm:p-8")}>
              <div className={cn("grid w-full gap-3 sm:gap-4", compact ? "grid-cols-2" : boardInCall ? "h-full max-w-xl grid-cols-2 lg:grid-cols-1 lg:grid-rows-2" : "max-w-5xl grid-cols-1 sm:grid-cols-2")}>
                <div
                  data-testid="voice-tile-tutor"
                  className={cn(
                    cn("relative flex flex-col items-center justify-center gap-2 rounded-xl border bg-background/5 text-background transition-colors", compact ? "min-h-36 p-3 pb-9" : boardInCall ? "min-h-0 p-3 pb-9" : "aspect-video min-h-48 p-4"),
                    isSpeaking ? "border-brand-yellow ring-2 ring-brand-yellow" : "border-background/15"
                  )}
                >
                  <div
                    className={cn("overflow-hidden rounded-full border-2 border-background/30", compact ? "size-14" : boardInCall ? "size-16 sm:size-20" : "size-28 sm:size-32")}
                    style={{ transform: `scale(${1 + (isSpeaking ? Math.min(1, Math.sqrt(live?.aiAudioLevel ?? 0)) * 0.12 : 0)})`, transition: "transform 90ms ease-out" }}
                  >
                    <TutorAvatar voice={voiceName} className="size-full" />
                  </div>
                  <div className={isSpeaking ? "text-brand-yellow" : "text-background/60"}>
                    <LevelBars level={live?.aiAudioLevel ?? 0} active={isSpeaking} />
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="bg-foreground/70 px-2 py-0.5 font-bold">{partnerLabel}</span>
                    <span className="flex items-center gap-1.5 text-background/80">
                      {working ? <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden /> : <Volume2 className="size-3.5" aria-hidden />}
                      {isSpeaking ? "Speaking" : working ? "Thinking" : "Listening"}
                    </span>
                  </div>
                </div>

                <div
                  data-testid="voice-tile-you"
                  className={cn(
                    cn("relative flex flex-col items-center justify-center gap-2 rounded-xl border bg-background/5 text-background transition-colors", compact ? "min-h-36 p-3 pb-9" : boardInCall ? "min-h-0 p-3 pb-9" : "aspect-video min-h-48 p-4"),
                    isListening && live?.userSpeaking ? "border-primary ring-2 ring-primary" : "border-background/15"
                  )}
                >
                  <div
                    className={cn("overflow-hidden rounded-full border-2 border-background/30", compact ? "size-14" : boardInCall ? "size-16 sm:size-20" : "size-28 sm:size-32")}
                    style={{ transform: `scale(${1 + (isListening && live?.userSpeaking ? Math.min(1, Math.sqrt(live?.audioLevel ?? 0)) * 0.12 : 0)})`, transition: "transform 90ms ease-out" }}
                  >
                    <UserPicture image={userImage} name={userName} />
                  </div>
                  <div className={isListening && live?.userSpeaking ? "text-primary-foreground" : "text-background/60"}>
                    <LevelBars level={live?.audioLevel ?? 0} active={Boolean(isListening && live?.userSpeaking)} />
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="bg-foreground/70 px-2 py-0.5 font-bold">{userName?.trim().split(/\s+/)[0] || "You"}</span>
                    <span className="flex items-center gap-1.5 text-background/80">
                      {isListening ? <Mic className="size-3.5" aria-hidden /> : <MicOff className="size-3.5" aria-hidden />}
                      {isMicStarting ? "Opening mic..." : !isListening ? "Mic is off" : live?.userSpeaking ? "Speaking" : "Mic is on"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {boardInCall && activeBoard ? (
              <div className="max-h-[45vh] overflow-auto border-t border-background/15 bg-background text-foreground lg:max-h-none lg:w-[46%] lg:border-l lg:border-t-0">
                <VoiceBoard board={activeBoard} className="border-0" />
              </div>
            ) : null}
            </div>

            <div
              className={cn("min-h-20 border-t px-4 py-4 text-sm leading-relaxed", overlay ? "border-background/15 bg-foreground text-center text-base text-background sm:px-8" : "border-border bg-card text-foreground")}
              aria-live="polite"
              data-testid="voice-live-caption"
            >
              {liveAssistantCaption && !isAwaitingReply ? (
                <p className="mx-auto line-clamp-3 max-w-3xl">{liveAssistantCaption}</p>
              ) : liveUserCaption ? (
                <p className={cn("mx-auto line-clamp-3 max-w-3xl", overlay ? "text-background/70" : "text-muted-foreground")}>{liveUserCaption}</p>
              ) : (
                <p className={cn("mx-auto max-w-3xl", overlay ? "text-background/60" : "text-muted-foreground")}>{statusHint}</p>
              )}
            </div>

            {overlay ? composerNode : null}

            <div className={cn("flex flex-wrap items-center justify-center gap-3 px-4 py-4", overlay ? "border-t border-background/15 bg-foreground" : "bg-background")}>
              {live?.onSendNow && (live.userSpeaking || liveUserCaption) && !isSpeaking && !isAwaitingReply && !session.limitReached ? (
                <Button type="button" variant="secondary" size="sm" onClick={live.onSendNow} className="min-h-11 text-xs font-bold">
                  <Send className="size-3.5" aria-hidden />
                  Done speaking
                </Button>
              ) : null}
              {isSpeaking ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleInterrupt}
                  aria-label="Interrupt AI response"
                  className="min-h-11 text-xs font-bold"
                >
                  <Square className="size-3.5" aria-hidden />
                  Stop
                </Button>
              ) : null}
              <Button
                type="button"
                variant={isListening ? "default" : "destructive"}
                size="icon"
                onClick={() => void handleMicToggle()}
                disabled={session.limitReached || isMicStarting || Boolean(live?.connecting)}
                aria-label={isListening ? "Mute microphone" : "Unmute microphone"}
                title={isListening ? "Mute mic" : "Unmute mic"}
                className={cn("rounded-full", !isListening && "bg-destructive text-white hover:bg-destructive/90")}
              >
                {isListening ? <Mic className="size-5" aria-hidden /> : <MicOff className="size-5" aria-hidden />}
              </Button>
              <Button
                type="button"
                variant={showComposer ? "secondary" : "outline"}
                size="icon"
                onClick={() => setComposerOpen((open) => !open)}
                aria-label="Type a message"
                aria-pressed={showComposer}
                title="Type instead"
                className={cn("rounded-full", overlay && !showComposer && "border-background/30 bg-transparent text-background hover:bg-background/10 hover:text-background")}
              >
                <Keyboard className="size-5" aria-hidden />
              </Button>
              {immersive ? (
                confirmEnd ? (
                  <div className="flex flex-wrap items-center justify-center gap-2" role="alertdialog" aria-label="End the interview?">
                    <span className="text-sm font-semibold">End the interview?</span>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => endCall()}
                      disabled={busy && session.canFinish}
                      className="h-12 rounded-full bg-destructive px-6 text-sm font-bold text-white hover:bg-destructive/90"
                    >
                      <PhoneOff className="size-4" aria-hidden />
                      Yes, end it
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setConfirmEnd(false)}
                      className="h-12 rounded-full border-background/30 bg-transparent px-5 text-sm font-bold text-background hover:bg-background/10 hover:text-background"
                    >
                      Keep going
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setConfirmEnd(true)}
                    className="h-12 rounded-full bg-destructive px-6 text-sm font-bold text-white hover:bg-destructive/90"
                  >
                    <PhoneOff className="size-4" aria-hidden />
                    {session.canFinish ? meta.finishCta : "End interview"}
                  </Button>
                )
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => endCall()}
                  disabled={busy && session.canFinish}
                  className="h-12 rounded-full bg-destructive px-5 text-sm font-bold text-white hover:bg-destructive/90"
                >
                  <PhoneOff className="size-4" aria-hidden />
                  {session.canFinish ? meta.finishCta : "End call"}
                </Button>
              )}
            </div>
          </div>
        ) : chatMode ? (
          <div
            className="flex min-w-0 shrink-0 flex-col bg-card"
            style={{ height: compact ? "min(70vh, 30rem)" : isSplit ? "min(72vh, 640px)" : "min(78vh, 720px)" }}
            data-testid="voice-chat"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="size-10 shrink-0 overflow-hidden rounded-full border border-border">
                  <TutorAvatar voice={voiceName} className="size-full" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">{partnerLabel}</p>
                  <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                    <span className={cn("size-2 rounded-full", working ? "bg-brand-yellow motion-safe:animate-pulse" : "bg-primary")} aria-hidden />
                    {working ? "Typing..." : session.title}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className={cn("hidden text-xs font-semibold tabular-nums text-muted-foreground", !compact && "sm:inline")} aria-label="Turn count">
                  {session.turnCount} / {session.maxTurns} turns
                </span>
                {activeBoard && (meta.supportsBoard || isSplit) ? (
                  <button
                    type="button"
                    onClick={() => setBoardVisible((v) => !v)}
                    aria-pressed={boardVisible}
                    className="inline-flex min-h-9 items-center gap-1.5 border border-border bg-background px-2.5 text-xs font-bold text-foreground hover:border-foreground"
                  >
                    <LayoutPanelLeft className="size-3.5" aria-hidden />
                    Board
                  </button>
                ) : null}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => void onFinish()}
                  disabled={busy && session.canFinish}
                  className="min-h-9 bg-destructive font-bold text-white hover:bg-destructive/90"
                >
                  {session.canFinish ? meta.finishCta : "End chat"}
                </Button>
              </div>
            </div>

            <div
              ref={timelineContainerRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 64;
              }}
              role="log"
              aria-live="polite"
              aria-label="Conversation"
              className="min-h-0 flex-1 space-y-1.5 overflow-y-auto bg-muted/40 px-3 py-4 sm:px-5"
              data-testid="voice-timeline"
            >
              {session.transcript.length === 0 && !working && !liveAssistantCaption ? (
                <p className="py-10 text-center text-sm text-muted-foreground">Say hello to start the chat.</p>
              ) : null}

              {session.transcript.map((turn, idx) => {
                const isUser = turn.role === "user";
                const previous = session.transcript[idx - 1];
                const startsGroup = !previous || previous.role !== turn.role;
                const time = new Date(turn.at);
                return (
                  <div key={`${turn.at}-${idx}`} className={cn("flex items-end gap-2", isUser ? "justify-end" : "justify-start", startsGroup && idx > 0 && "pt-2")}>
                    {!isUser ? (
                      <div className={cn("size-7 shrink-0 overflow-hidden rounded-full", !startsGroup && "invisible")} aria-hidden>
                        <TutorAvatar voice={voiceName} className="size-full" />
                      </div>
                    ) : null}
                    <div className={cn("flex max-w-[82%] flex-col", isUser ? "items-end" : "items-start")}>
                      <div
                        className={cn(
                          "whitespace-pre-wrap break-words border px-3.5 py-2 text-sm leading-relaxed",
                          isUser
                            ? "rounded-2xl rounded-br-sm border-primary bg-primary text-primary-foreground"
                            : "rounded-2xl rounded-bl-sm border-border bg-card text-foreground"
                        )}
                        data-testid={!isUser && idx === latestAssistantIndex ? "voice-caption" : undefined}
                      >
                        {turn.content}
                      </div>
                      {!Number.isNaN(time.getTime()) ? (
                        <span className="mt-0.5 px-1 text-[10px] text-muted-foreground">
                          {time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}

              {pendingUserText && session.transcript[session.transcript.length - 1]?.content !== pendingUserText ? (
                <div className="flex justify-end pt-2">
                  <div className="max-w-[82%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm border border-primary bg-primary px-3.5 py-2 text-sm leading-relaxed text-primary-foreground opacity-80">
                    {pendingUserText}
                  </div>
                </div>
              ) : null}

              {liveAssistantCaption && isAwaitingReply ? (
                <div className="flex items-end gap-2 pt-2">
                  <div className="size-7 shrink-0 overflow-hidden rounded-full" aria-hidden>
                    <TutorAvatar voice={voiceName} className="size-full" />
                  </div>
                  <div className="max-w-[82%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-sm border border-border bg-card px-3.5 py-2 text-sm leading-relaxed text-foreground">
                    {liveAssistantCaption}
                  </div>
                </div>
              ) : working ? (
                <div className="flex items-end gap-2 pt-2" aria-label={`${partnerLabel} is typing`}>
                  <div className="size-7 shrink-0 overflow-hidden rounded-full" aria-hidden>
                    <TutorAvatar voice={voiceName} className="size-full" />
                  </div>
                  <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm border border-border bg-card px-4 py-3" aria-hidden>
                    {[0, 1, 2].map((dot) => (
                      <span
                        key={dot}
                        className="size-1.5 rounded-full bg-muted-foreground motion-safe:animate-bounce"
                        style={{ animationDelay: `${dot * 140}ms` }}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {!working && !session.limitReached && session.transcript[session.transcript.length - 1]?.role === "assistant" ? (
                <div className="flex flex-wrap gap-2 pl-9 pt-2">
                  {CHAT_QUICK_REPLIES[mode].map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      onClick={() => void submitMessage(reply)}
                      className="border border-primary bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {session.limitReached ? (
              <p className="border-t border-border bg-card px-4 py-3 text-center text-sm text-muted-foreground">
                You reached the turn limit. End the chat to see your summary.
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitMessage(draft);
                }}
                className="border-t border-border bg-card px-3 py-3 sm:px-5"
              >
                <div className="flex items-end gap-2 rounded-2xl border border-border bg-background py-1.5 pl-4 pr-1.5 focus-within:border-primary">
                  <label htmlFor={`chat-input-${session.id}`} className="sr-only">
                    Message
                  </label>
                  <textarea
                    id={`chat-input-${session.id}`}
                    ref={textInputRef}
                    value={draft}
                    rows={1}
                    maxLength={VOICE_LIMITS.turnTextMax}
                    placeholder={`Message ${partnerLabel.toLowerCase()}...`}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      e.currentTarget.style.height = "auto";
                      e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 128)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void submitMessage(draft);
                      }
                    }}
                    className="max-h-32 min-h-9 flex-1 resize-none bg-transparent py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground"
                  />
                  {busy ? (
                    <button
                      type="button"
                      onClick={handleInterrupt}
                      aria-label="Interrupt AI response"
                      title="Stop"
                      className="flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-foreground bg-background text-foreground transition-colors hover:bg-muted"
                    >
                      <Square className="size-3.5 fill-current" aria-hidden />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!draft.trim()}
                      aria-label="Send message"
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity disabled:opacity-40"
                    >
                      <Send className="size-4" aria-hidden />
                    </button>
                  )}
                </div>
                <p className="mt-1.5 px-1 text-[11px] text-muted-foreground">Enter to send, Shift and Enter for a new line.</p>
              </form>
            )}
          </div>
        ) : (
          <>
        {/* Header bar */}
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

        {/* Reactive Live Call Stage */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-4 border-b border-border border-l-4 px-4 py-3.5 transition-colors",
            stageKind === "speaking"
              ? "border-l-brand-yellow bg-background"
              : stageKind === "listening"
                ? "border-l-primary bg-secondary/40"
                : stageKind === "muted"
                  ? "border-l-destructive bg-destructive/5"
                  : "border-l-border bg-background"
          )}
          data-testid="voice-call-stage"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                stageKind === "speaking"
                  ? "border-foreground bg-brand-yellow text-foreground"
                  : stageKind === "listening"
                    ? "border-primary bg-primary text-primary-foreground"
                    : stageKind === "muted"
                      ? "border-destructive bg-destructive text-destructive-foreground"
                      : "border-border bg-card text-foreground"
              )}
              aria-hidden
            >
              {working ? (
                <Loader2 className="size-5 motion-safe:animate-spin" />
              ) : stageKind === "speaking" ? (
                <Volume2 className="size-5" />
              ) : stageKind === "listening" ? (
                <Mic className="size-5" />
              ) : stageKind === "muted" ? (
                <MicOff className="size-5" />
              ) : (
                <Radio className="size-5" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider",
                    stageKind === "speaking"
                      ? "bg-brand-yellow text-foreground"
                      : stageKind === "listening"
                        ? "bg-primary text-primary-foreground"
                        : stageKind === "muted"
                          ? "bg-destructive text-destructive-foreground"
                          : "bg-secondary text-secondary-foreground"
                  )}
                  aria-live="polite"
                >
                  {statusLabel}
                </span>
                {stageKind === "listening" && currentAudioLevel >= 0.12 ? (
                  <span className="text-[11px] font-semibold text-primary">Voice detected</span>
                ) : null}
                {isLive && live?.noiseFilterActive ? (
                  <span className="inline-flex items-center gap-1 border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    <ShieldCheck className="size-3 text-primary" aria-hidden />
                    Voice Focus
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{statusHint}</p>
              {handsFree && !isLive ? (
                <p className="mt-1 text-[11px] font-medium text-muted-foreground" data-testid="voice-handsfree-tip">
                  Tip: Use headphones in hands-free mode to avoid speaker echo.
                </p>
              ) : null}
            </div>
          </div>

          {/* 7-bar reactive audio equalizer (Cobalt for your voice, Marker Yellow for tutor) */}
          <div
            className="flex h-10 shrink-0 items-center gap-1 border border-border bg-card px-2.5"
            aria-label={stageKind === "speaking" ? "Tutor voice level" : "Microphone level"}
            data-testid="voice-waveform"
          >
            {waveBarWeights.map((weight, idx) => {
              const barHeight =
                stageKind === "speaking" || stageKind === "listening"
                  ? Math.max(6, Math.min(32, Math.round(6 + activeWaveLevel * 28 * weight)))
                  : stageKind === "thinking" || stageKind === "connecting"
                    ? Math.round(8 + (idx % 3) * 5)
                    : 6;
              return (
                <span
                  key={idx}
                  aria-hidden
                  className={cn(
                    "w-1.5 transition-[height,background-color] duration-75",
                    stageKind === "speaking"
                      ? "bg-brand-yellow"
                      : stageKind === "listening"
                        ? "bg-primary"
                        : stageKind === "thinking" || stageKind === "connecting"
                          ? "bg-muted-foreground/60 motion-safe:animate-pulse"
                          : stageKind === "muted"
                            ? "bg-destructive/40"
                            : "bg-border"
                  )}
                  style={{ height: `${barHeight}px` }}
                />
              );
            })}
          </div>
        </div>

        {/* Always-visible chronological live conversation timeline */}
        <div
          ref={timelineContainerRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 64;
          }}
          role="log"
          aria-live="polite"
          aria-label="Live conversation"
          className={cn(
            "flex-1 space-y-3 overflow-y-auto px-4 py-4",
            compact ? "min-h-[13rem] max-h-[20rem]" : "min-h-[16rem] max-h-[25rem]"
          )}
          data-testid="voice-timeline"
        >
          {session.transcript.map((turn, idx) => {
            const isUser = turn.role === "user";
            const isLatestTutor = !isUser && idx === latestAssistantIndex && !showIncomingTutorBubble;
            return (
              <div
                key={`${turn.at}-${idx}`}
                className={cn("flex flex-col", isUser ? "items-end" : "items-start")}
              >
                <div
                  className={cn(
                    "max-w-[88%] border px-3.5 py-2.5 text-sm leading-relaxed",
                    isUser
                      ? "border-primary bg-secondary text-secondary-foreground"
                      : "border-border bg-background text-foreground"
                  )}
                  data-testid={isLatestTutor ? "voice-caption" : undefined}
                >
                  <div className="mb-1 flex items-center gap-2">
                    <span
                      className={cn(
                        "text-[11px] font-bold uppercase tracking-wider",
                        isUser ? "text-primary" : "text-muted-foreground"
                      )}
                    >
                      {isUser ? "You" : meta.label}
                    </span>
                    {isLatestTutor && isSpeaking ? (
                      <span className="bg-brand-yellow px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground">
                        Speaking
                      </span>
                    ) : null}
                  </div>
                  <p>{turn.content}</p>
                </div>
              </div>
            );
          })}

          {/* Live / pending learner speech bubble */}
          {liveUserCaption || (isLive && Boolean(live?.userSpeaking) && !isSpeaking && !isAwaitingReply) ? (
            <div className="flex flex-col items-end" data-testid="voice-live-user">
              <div className="max-w-[88%] border-2 border-primary bg-secondary px-3.5 py-2.5 text-sm leading-relaxed text-secondary-foreground">
                <div className="mb-1 flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-primary">You</span>
                  <span className="inline-flex items-center gap-1 bg-primary px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary-foreground">
                    {isLive && (live?.liveUserInterim || live?.userSpeaking) ? (
                      <>
                        <span className="size-1.5 rounded-full bg-brand-yellow motion-safe:animate-pulse" aria-hidden />
                        Speaking live
                      </>
                    ) : isListening ? (
                      "Live"
                    ) : (
                      "Heard"
                    )}
                  </span>
                </div>
                {liveUserCaption ? (
                  <p className={cn(isLive && live?.liveUserInterim ? "text-secondary-foreground/85" : "")}>
                    {liveUserCaption}
                  </p>
                ) : (
                  <p className="text-muted-foreground">Listening to your answer...</p>
                )}
              </div>
            </div>
          ) : null}

          {/* Incoming / streaming tutor reply bubble */}
          {showIncomingTutorBubble ? (
            <div className="flex flex-col items-start" data-testid="voice-live-assistant">
              <div
                className="max-w-[88%] border-2 border-brand-yellow bg-background px-3.5 py-2.5 text-sm leading-relaxed text-foreground"
                data-testid="voice-caption"
              >
                <div className="mb-1 flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    {meta.label}
                  </span>
                  <span className="bg-brand-yellow px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground">
                    {liveAssistantCaption ? "Speaking" : "Thinking"}
                  </span>
                </div>
                {liveAssistantCaption ? (
                  <p>{liveAssistantCaption}</p>
                ) : (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden />
                    Formulating reply...
                  </p>
                )}
              </div>
            </div>
          ) : null}

          {session.limitReached ? (
            <div className="border border-brand-yellow bg-secondary px-3.5 py-2.5 text-left text-sm text-foreground">
              You have reached the turn limit for this session. Finish now to see your summary and next steps.
            </div>
          ) : null}

          {activeError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 border border-destructive bg-destructive/5 px-3 py-2 text-left text-xs text-destructive"
            >
              <span>{activeError}</span>
              {live?.onReconnect && !live.connected && !live.connecting ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={live.onReconnect}
                  className="min-h-8 text-xs"
                >
                  Reconnect live
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Control bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {isLiveDropped && live?.onReconnect ? (
              <Button
                type="button"
                onClick={live.onReconnect}
                disabled={session.limitReached}
                size="sm"
                className="min-h-11 px-3.5 text-xs font-bold"
              >
                <Radio className="size-4" aria-hidden />
                Reconnect live
              </Button>
            ) : isLive && !liveTapToTalk ? (
              <Button
                type="button"
                onClick={() => void handleMicToggle()}
                disabled={session.limitReached || isMicStarting || Boolean(live?.connecting)}
                variant={isListening ? "default" : "destructive"}
                size="sm"
                aria-label={isListening ? "Mute microphone" : "Unmute microphone"}
                title={isListening ? "Mute mic (Space)" : "Unmute mic (Space)"}
                className="min-h-11 px-3.5 text-xs font-bold"
              >
                {isListening ? <Mic className="size-4" aria-hidden /> : <MicOff className="size-4" aria-hidden />}
                {isListening ? "Mute mic" : "Unmute mic"}
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => void handleMicToggle()}
                disabled={
                  session.limitReached ||
                  voiceInput.transcribing ||
                  isMicStarting ||
                  Boolean(live?.connecting) ||
                  (!isLive && busy && !isListening)
                }
                variant={isListening ? "destructive" : "default"}
                size="sm"
                aria-label={isListening ? "Stop and send voice answer" : "Start speaking"}
                title={isListening ? "Stop and send" : "Speak"}
                className="min-h-11 px-3.5 text-xs font-bold"
              >
                {isListening ? <MicOff className="size-4" aria-hidden /> : <Mic className="size-4" aria-hidden />}
                {isListening ? "Send voice" : "Speak"}
              </Button>
            )}

            {isLive &&
            live?.onSendNow &&
            (Boolean(live.userSpeaking) || Boolean(liveUserCaption)) &&
            !isSpeaking &&
            !isAwaitingReply &&
            !session.limitReached ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={live.onSendNow}
                className="min-h-11 text-xs font-bold"
              >
                <Send className="size-3.5" aria-hidden />
                Done speaking
              </Button>
            ) : null}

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
              size="sm"
              onClick={() => setComposerOpen((open) => !open)}
              aria-label="Toggle text input"
              aria-pressed={showComposer}
              title="Type answer"
              className="min-h-11 text-xs"
            >
              <Keyboard className="size-4" aria-hidden />
              <span className="hidden sm:inline">Type</span>
            </Button>

            {(isLive || voiceInput.usingRecorder) && voiceInput.devices.length > 1 ? (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="sr-only">Select microphone</span>
                <select
                  aria-label="Microphone device"
                  value={voiceInput.selectedDeviceId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    voiceInput.setSelectedDeviceId(nextId);
                    if (isLive && live?.micActive) {
                      void live.onStartMic(nextId || undefined);
                    }
                  }}
                  disabled={Boolean(live?.connecting) || isMicStarting || voiceInput.transcribing || (!isLive && isListening)}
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
            disabled={busy && session.canFinish}
            className="min-h-11"
          >
            <CheckCircle2 className="size-4" aria-hidden />
            {session.canFinish ? meta.finishCta : "End call"}
          </Button>
        </div>

          </>
        )}

        {/* Text fallback / hybrid composer */}
        {!overlay && !chatMode ? composerNode : null}
      </div>

      {/* Visual board panel */}
      {showBoardPanel && activeBoard && !overlay ? (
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
