"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ApiError } from "@/lib/api-client";
import {
  abandonVoiceSession,
  fetchVoiceTtsAudio,
  finishVoiceSession,
  getVoiceStatus,
  requestVoiceLiveToken,
  startVoiceSession,
  streamVoiceTurn,
  syncVoiceLiveTurns,
  transcribeVoiceAudio,
} from "@/lib/voice-client";
import {
  VoiceAiSession,
  type VoiceAiVariant,
  type VoiceLiveController,
  type VoiceStartOptions,
  type VoiceTurnCallbacks,
} from "@buildment/learning-ui/components/voice/VoiceAiSession";
import { useGeminiLive, type VoiceRnnoiseAssets } from "@buildment/learning-ui/lib/use-gemini-live";
import { VOICE_MODE_META, type VoiceMode } from "@/shared/voice/modes";

const RNNOISE_ASSETS: VoiceRnnoiseAssets = {
  workletUrl: "/vendor/rnnoise/rnnoiseWorklet.js",
  wasmUrl: "/vendor/rnnoise/rnnoise.wasm",
  simdWasmUrl: "/vendor/rnnoise/rnnoise_simd.wasm",
};
import type { VoiceBoard, VoiceLiveVoiceName, VoiceTurn } from "@/shared/voice/schema";
import type { VoiceSessionView, VoiceStatusResponse } from "@/shared/voice/api";
import { cn } from "@/lib/utils";

export type VoiceAiWidgetProps = {
  mode: VoiceMode;
  variant?: VoiceAiVariant;
  /** "button" shows a single Let's start button before the call, instead of the intro card. */
  startStyle?: "card" | "button";
  title?: string;
  topic?: string;
  description?: string;
  opening?: string;
  courseId?: string;
  chapterId?: string;
  blockId?: string;
  maxTurns?: number;
  initialBoard?: VoiceBoard | null;
  onComplete?: (session: VoiceSessionView) => void;
  className?: string;
};

function friendlyError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "VOICE_DAILY_LIMIT" || error.code === "VOICE_GLOBAL_LIMIT") {
      return "You have reached today's voice session limit. Add your own AI key in Settings for higher limits, or try again tomorrow.";
    }
    if (error.code === "AI_KEY_REQUIRED" || error.code === "VOICE_UNAVAILABLE") {
      return "Add an AI provider key in Settings to use Voice AI.";
    }
    if (error.code === "CHAPTER_LOCKED") {
      return "Unlock this chapter first to start a voice session for it.";
    }
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong with the voice session. Try again.";
}

function VoiceAiWidgetInner({
  mode,
  variant = "card",
  title,
  topic,
  description,
  opening,
  courseId,
  chapterId,
  blockId,
  maxTurns,
  initialBoard = null,
  onComplete,
  startStyle,
  className,
}: VoiceAiWidgetProps) {
  const meta = VOICE_MODE_META[mode];
  const resolvedTitle = title ?? `${meta.label} voice session`;

  const [status, setStatus] = useState<VoiceStatusResponse | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [session, setSession] = useState<VoiceSessionView | null>(null);
  const [voiceName, setVoiceName] = useState<VoiceLiveVoiceName>("Kore");
  // The learner's own picture and name for their call tile. A failed lookup just shows initials.
  const [caller, setCaller] = useState<{ image: string | null; name: string | null } | null>(null);
  useEffect(() => {
    let active = true;
    void fetch("/api/v1/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { data?: { user?: { image?: string | null; name?: string | null } } } | null) => {
        const user = body?.data?.user;
        if (active && user) setCaller({ image: user.image ?? null, name: user.name ?? null });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const [headphonesMode, setHeadphonesMode] = useState(false);
  const [noisyRoom, setNoisyRoom] = useState(false);
  const [livePreviewEnabled, setLivePreviewEnabled] = useState(true);
  const [livePending, setLivePending] = useState(false);
  const [sessionUsedLive, setSessionUsedLive] = useState(false);
  const [liveDropped, setLiveDropped] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const turnAbortRef = useRef<AbortController | null>(null);
  const sessionRef = useRef<VoiceSessionView | null>(null);
  const latestBoardRef = useRef<VoiceBoard | null>(null);
  const boardChangedRef = useRef(false);
  const voiceNameRef = useRef<VoiceLiveVoiceName>(voiceName);
  const finishingRef = useRef(false);
  const lastResumeHandleRef = useRef<string | null>(null);
  const autoReconnectTriedRef = useRef(false);
  const liveConnectRef = useRef<
    ((token: Awaited<ReturnType<typeof requestVoiceLiveToken>>, opts?: { preserveMic?: boolean }) => Promise<boolean>) | null
  >(null);
  const liveStartMicRef = useRef<(() => Promise<boolean>) | null>(null);
  const startingRef = useRef(false);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    voiceNameRef.current = voiceName;
  }, [voiceName]);

  const refreshStatus = useCallback(() => {
    void getVoiceStatus()
      .then((next) => {
        setStatus(next);
        setAuthRequired(false);
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status === 401) {
          setAuthRequired(true);
          setStatus(null);
        }
      });
  }, []);

  const live = useGeminiLive({
    rnnoiseAssets: RNNOISE_ASSETS,
    headphonesMode,
    noisyRoom,
    livePreviewEnabled,
    onBoard: (board) => {
      latestBoardRef.current = board;
      boardChangedRef.current = true;
      setSession((prev) => (prev ? { ...prev, board } : prev));
    },
    onSessionRotate: (resumeHandle) => {
      lastResumeHandleRef.current = resumeHandle;
      const current = sessionRef.current;
      if (!current || current.status !== "ACTIVE" || current.limitReached || finishingRef.current) return;
      void requestVoiceLiveToken(current.id, voiceNameRef.current, resumeHandle)
        .then((resumedToken) => liveConnectRef.current?.(resumedToken, { preserveMic: true }))
        .catch(() => {
          // If rotation fails, onDisconnect handles recovery.
        });
    },
    onDisconnect: (_reason, resumeHandle) => {
      if (resumeHandle) {
        lastResumeHandleRef.current = resumeHandle;
      }
      const current = sessionRef.current;
      if (!current || current.status !== "ACTIVE" || current.limitReached || finishingRef.current) return;

      if (!autoReconnectTriedRef.current) {
        autoReconnectTriedRef.current = true;
        const handleToUse = resumeHandle ?? lastResumeHandleRef.current ?? undefined;
        void requestVoiceLiveToken(current.id, voiceNameRef.current, handleToUse)
          .then(async (resumedToken) => {
            const ok = await liveConnectRef.current?.(resumedToken);
            if (ok) {
              autoReconnectTriedRef.current = false;
              setLiveDropped(false);
              setError(null);
              void liveStartMicRef.current?.();
            } else {
              setLiveDropped(true);
              setError("Live voice connection dropped. Tap Reconnect live or continue by typing.");
            }
          })
          .catch(() => {
            setLiveDropped(true);
            setError("Live voice connection dropped. Tap Reconnect live or continue by typing.");
          });
        return;
      }

      setLiveDropped(true);
      setError("Live voice connection dropped. Tap Reconnect live or continue by typing.");
    },
    onTurnComplete: ({ userText, assistantText }) => {
      const current = sessionRef.current;
      if (!current || current.status !== "ACTIVE") return;
      // Ignore stray empty-user completions before the learner has taken a turn so opening never duplicates.
      if (!userText && current.turnCount === 0) return;
      const nowIso = new Date().toISOString();
      const boardToSync = boardChangedRef.current ? latestBoardRef.current : undefined;
      boardChangedRef.current = false;

      const newTurns: VoiceTurn[] = [];
      if (userText) {
        newTurns.push({ role: "user", content: userText, at: nowIso, inputKind: "voice" });
      }
      if (assistantText) {
        newTurns.push({
          role: "assistant",
          content: assistantText,
          at: nowIso,
          inputKind: "voice",
          ...(boardToSync ? { board: boardToSync } : {}),
        });
      }
      if (newTurns.length === 0) return;

      // Optimistically append turns immediately so the live timeline never flickers while syncing.
      setSession((prev) =>
        prev
          ? {
              ...prev,
              transcript: [...prev.transcript, ...newTurns],
              turnCount: Math.min(prev.maxTurns, prev.turnCount + (userText ? 1 : 0)),
              canFinish: true,
            }
          : prev
      );

      void syncVoiceLiveTurns(current.id, newTurns, boardToSync)
        .then((updated) => {
          setSession(updated);
          if (updated.limitReached) {
            live.stopMic(false);
          }
        })
        .catch(() => {
          // Optimistic state already preserved above.
        });
    },
  });

  useEffect(() => {
    liveConnectRef.current = live.connect;
    liveStartMicRef.current = live.startMic;
  }, [live]);

  // Wait for the tutor's closing sentence to finish playing before disconnecting on turn limit.
  useEffect(() => {
    if (session?.limitReached && live.connected && !live.speaking) {
      live.disconnect();
    }
  }, [live, session?.limitReached]);

  useEffect(() => {
    let active = true;
    getVoiceStatus()
      .then((next) => {
        if (!active) return;
        setStatus(next);
        setAuthRequired(false);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) {
          setAuthRequired(true);
          setStatus(null);
          return;
        }
        setStatus(null);
      });
    return () => {
      active = false;
      turnAbortRef.current?.abort();
      const current = sessionRef.current;
      if (current && current.status === "ACTIVE" && current.turnCount === 0 && !finishingRef.current) {
        void abandonVoiceSession(current.id).catch(() => {});
      }
    };
  }, []);

  const handleStart = useCallback(
    async (options?: VoiceStartOptions) => {
      if (startingRef.current) return;
      startingRef.current = true;
      const tryLive = !options?.textOnly && Boolean(status?.liveAvailable);
      // Unlock playback AudioContext and settle mic hardware BEFORE opening greeting starts.
      let micPrepPromise: Promise<boolean> = Promise.resolve(false);
      if (tryLive) {
        void live.primeAudio();
        micPrepPromise = live.prepareMic();
        setLivePending(true);
      }
      setBusy(true);
      setError(null);
      setLiveDropped(false);
      setSessionUsedLive(false);
      finishingRef.current = false;
      setFinishing(false);
      lastResumeHandleRef.current = null;
      autoReconnectTriedRef.current = false;
      latestBoardRef.current = initialBoard;
      boardChangedRef.current = false;

      try {
        const created = await startVoiceSession({
          mode,
          title: resolvedTitle,
          topic,
          opening,
          courseId,
          chapterId,
          blockId,
          maxTurns,
        });

        let liveReady = false;
        if (tryLive) {
          // Ensure mic/RNNoise hardware has finished opening before greeting audio starts (avoids Linux audio re-clocking).
          await micPrepPromise.catch(() => false);
          for (let attempt = 0; attempt < 2 && !liveReady; attempt += 1) {
            try {
              const liveToken = await requestVoiceLiveToken(created.id, voiceName);
              liveReady = await live.connect(liveToken, { preserveMic: true });
            } catch {
              liveReady = false;
            }
          }
        }

        // Only mount the active session after Live finishes connecting so cascaded /tts never overlaps the live greeting.
        sessionRef.current = created;
        setSession(created);
        if (liveReady) {
          setSessionUsedLive(true);
          // Instant 0ms activation of the already-settled live mic pipeline.
          void live.startMic();
        } else {
          if (tryLive) {
            live.disconnect();
          }
          setLivePending(false);
        }
      } catch (caught) {
        if (tryLive) {
          await micPrepPromise.catch(() => false);
          live.disconnect();
        }
        setLivePending(false);
        if (caught instanceof ApiError && caught.status === 401) {
          setAuthRequired(true);
        } else {
          setError(friendlyError(caught));
        }
      } finally {
        startingRef.current = false;
        setBusy(false);
        setLivePending(false);
      }
    },
    [blockId, chapterId, courseId, initialBoard, live, maxTurns, mode, opening, resolvedTitle, status, topic, voiceName]
  );

  const handleReconnectLive = useCallback(() => {
    const current = sessionRef.current;
    if (!current || current.status !== "ACTIVE" || current.limitReached) return;
    void live.primeAudio();
    setError(null);
    setLivePending(true);
    autoReconnectTriedRef.current = false;
    const handle = lastResumeHandleRef.current ?? undefined;
    void requestVoiceLiveToken(current.id, voiceNameRef.current, handle)
      .then(async (token) => {
        const ok = await live.connect(token);
        if (ok) {
          setLiveDropped(false);
          setSessionUsedLive(true);
          void live.startMic();
        } else {
          setLiveDropped(true);
          setError("Could not reconnect live audio. Try again or type your response below.");
        }
      })
      .catch(() => {
        setLiveDropped(true);
        setError("Could not reconnect live audio. Try again or type your response below.");
      })
      .finally(() => {
        setLivePending(false);
      });
  }, [live]);

  const handleSendTurn = useCallback(
    async (text: string, callbacks?: VoiceTurnCallbacks) => {
      if (!session) return;
      turnAbortRef.current?.abort();
      const controller = new AbortController();
      turnAbortRef.current = controller;

      setBusy(true);
      setError(null);
      setStreamingText("");

      try {
        const updated = await streamVoiceTurn({
          sessionId: session.id,
          text,
          signal: controller.signal,
          onDelta: (soFar) => setStreamingText(soFar),
          onSentence: (sentence) => callbacks?.onSentence?.(sentence),
          onBoard: (board) => {
            setSession((prev) => (prev ? { ...prev, board } : prev));
          },
        });
        setSession(updated);
        refreshStatus();
      } catch (caught) {
        const aborted =
          controller.signal.aborted ||
          (caught instanceof Error && caught.name === "AbortError");
        if (!aborted) {
          setError(friendlyError(caught));
        }
      } finally {
        if (turnAbortRef.current === controller) {
          turnAbortRef.current = null;
        }
        setStreamingText("");
        setBusy(false);
      }
    },
    [refreshStatus, session]
  );

  const handleCancelTurn = useCallback(() => {
    turnAbortRef.current?.abort();
    turnAbortRef.current = null;
    setStreamingText("");
    setBusy(false);
  }, []);

  const handleFinish = useCallback(async () => {
    if (!session) return;
    finishingRef.current = true;
    live.disconnect();
    turnAbortRef.current?.abort();

    // If the learner has not completed a turn yet, end cleanly right away without requiring a response.
    if (!session.canFinish) {
      if (session.status === "ACTIVE") {
        void abandonVoiceSession(session.id).catch(() => {});
      }
      setSession(null);
      sessionRef.current = null;
      latestBoardRef.current = null;
      boardChangedRef.current = false;
      lastResumeHandleRef.current = null;
      autoReconnectTriedRef.current = false;
      setLivePending(false);
      setSessionUsedLive(false);
      setLiveDropped(false);
      setStreamingText("");
      setError(null);
      setBusy(false);
      setFinishing(false);
      finishingRef.current = false;
      refreshStatus();
      return;
    }

    setFinishing(true);
    setBusy(true);
    setError(null);
    try {
      const finished = await finishVoiceSession(session.id);
      setSession(finished);
      onComplete?.(finished);
    } catch (caught) {
      setError(friendlyError(caught));
    } finally {
      finishingRef.current = false;
      setFinishing(false);
      setBusy(false);
    }
  }, [live, onComplete, refreshStatus, session]);

  const handleRestart = useCallback(() => {
    finishingRef.current = false;
    setFinishing(false);
    live.disconnect();
    turnAbortRef.current?.abort();
    if (session && session.status === "ACTIVE") {
      void abandonVoiceSession(session.id).catch(() => {});
    }
    setSession(null);
    sessionRef.current = null;
    latestBoardRef.current = null;
    boardChangedRef.current = false;
    lastResumeHandleRef.current = null;
    autoReconnectTriedRef.current = false;
    setLivePending(false);
    setSessionUsedLive(false);
    setLiveDropped(false);
    setStreamingText("");
    setError(null);
    refreshStatus();
  }, [live, refreshStatus, session]);

  // Pass topic + last tutor question as contextHint for cascaded STT accuracy.
  const transcribeWithContext = useCallback(
    async (blob: Blob): Promise<string> => {
      const lastAssistant = sessionRef.current?.transcript
        .filter((t) => t.role === "assistant")
        .at(-1)?.content;
      const hint = [topic ? `Topic: ${topic}` : null, lastAssistant ? `Last tutor prompt: ${lastAssistant}` : null]
        .filter(Boolean)
        .join(". ");
      return transcribeVoiceAudio(blob, hint || undefined);
    },
    [topic]
  );

  const handleToggleHeadphonesMode = useCallback(() => {
    setHeadphonesMode((prev) => !prev);
  }, []);

  const handleToggleNoisyRoom = useCallback(() => {
    setNoisyRoom((prev) => !prev);
  }, []);

  const handleToggleLivePreview = useCallback(() => {
    setLivePreviewEnabled((prev) => !prev);
  }, []);

  const liveController: VoiceLiveController | null = useMemo(() => {
    if (!live.connected && !live.connecting && !liveDropped) return null;
    return {
      connected: live.connected,
      connecting: live.connecting,
      micActive: live.micActive,
      micStarting: live.micStarting,
      noiseFilterActive: live.noiseFilterActive,
      headphonesMode,
      noisyRoom,
      livePreviewEnabled,
      userSpeaking: live.userSpeaking,
      awaitingReply: live.awaitingReply,
      speaking: live.speaking,
      isOpeningTurn: live.isOpeningTurn,
      muted: live.muted,
      audioLevel: live.audioLevel,
      aiAudioLevel: live.aiAudioLevel,
      liveUserText: live.liveUserText,
      liveUserInterim: live.liveUserInterim,
      liveAssistantText: live.liveAssistantText,
      error: live.error,
      onStartMic: live.startMic,
      onStopMic: live.stopMic,
      onSendNow: live.sendNow,
      onSendText: live.sendText,
      onSetMuted: live.setMuted,
      onInterrupt: live.interrupt,
      onReconnect: liveDropped ? handleReconnectLive : undefined,
      onToggleHeadphonesMode: handleToggleHeadphonesMode,
      onToggleNoisyRoom: handleToggleNoisyRoom,
      onToggleLivePreview: handleToggleLivePreview,
    };
  }, [
    handleReconnectLive,
    handleToggleHeadphonesMode,
    handleToggleLivePreview,
    handleToggleNoisyRoom,
    headphonesMode,
    live,
    liveDropped,
    livePreviewEnabled,
    noisyRoom,
  ]);

  if (authRequired) {
    return (
      <div className={cn("border border-border bg-card p-5 text-card-foreground", className)}>
        <h3 className="font-heading text-base font-bold text-foreground">{resolvedTitle}</h3>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Sign in to start a live voice session and save your summary and takeaways.
        </p>
        <div className="mt-4">
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center bg-primary px-5 text-sm font-bold text-primary-foreground hover:bg-primary/90"
          >
            Sign in to start
          </Link>
        </div>
      </div>
    );
  }

  return (
    <VoiceAiSession
      mode={mode}
      variant={variant}
      title={resolvedTitle}
      topic={topic}
      description={description}
      status={status}
      session={session}
      busy={busy}
      streamingText={streamingText}
      error={error}
      onStart={handleStart}
      onSendTurn={handleSendTurn}
      onCancelTurn={handleCancelTurn}
      onFinish={handleFinish}
      onRestart={handleRestart}
      fetchTtsAudio={status?.ttsAvailable ? fetchVoiceTtsAudio : undefined}
      transcribeAudio={status?.sttAvailable ? transcribeWithContext : undefined}
      live={liveController}
      suppressLocalSpeaker={livePending || sessionUsedLive || finishing || live.connected || live.connecting}
      voiceName={voiceName}
      onVoiceNameChange={setVoiceName}
      initialBoard={initialBoard}
      userImage={caller?.image}
      userName={caller?.name}
      settingsHref="/settings"
      startStyle={startStyle}
      className={className}
    />
  );
}

export function VoiceAiWidget(props: VoiceAiWidgetProps) {
  const scopeKey = `${props.mode}:${props.topic ?? ""}:${props.chapterId ?? ""}:${props.blockId ?? ""}`;
  return <VoiceAiWidgetInner key={scopeKey} {...props} />;
}
