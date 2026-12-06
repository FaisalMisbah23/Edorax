"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ApiError } from "@/lib/api-client";
import {
  abandonVoiceSession,
  fetchVoiceTtsAudio,
  finishVoiceSession,
  getVoiceStatus,
  startVoiceSession,
  streamVoiceTurn,
  transcribeVoiceAudio,
} from "@/lib/voice-client";
import {
  VoiceAiSession,
  type VoiceAiVariant,
  type VoiceTurnCallbacks,
} from "@buildment/learning-ui/components/voice/VoiceAiSession";
import { VOICE_MODE_META, type VoiceMode } from "@/shared/voice/modes";
import type { VoiceBoard } from "@/shared/voice/schema";
import type { VoiceSessionView, VoiceStatusResponse } from "@/shared/voice/api";
import { cn } from "@/lib/utils";

export type VoiceAiWidgetProps = {
  mode: VoiceMode;
  variant?: VoiceAiVariant;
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
  className,
}: VoiceAiWidgetProps) {
  const meta = VOICE_MODE_META[mode];
  const resolvedTitle = title ?? `${meta.label} voice session`;

  const [status, setStatus] = useState<VoiceStatusResponse | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [session, setSession] = useState<VoiceSessionView | null>(null);
  const [busy, setBusy] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const turnAbortRef = useRef<AbortController | null>(null);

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
    };
  }, []);

  const handleStart = useCallback(async () => {
    setBusy(true);
    setError(null);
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
      setSession(created);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setAuthRequired(true);
      } else {
        setError(friendlyError(caught));
      }
    } finally {
      setBusy(false);
    }
  }, [blockId, chapterId, courseId, maxTurns, mode, opening, resolvedTitle, topic]);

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
    turnAbortRef.current?.abort();
    setBusy(true);
    setError(null);
    try {
      const finished = await finishVoiceSession(session.id);
      setSession(finished);
      onComplete?.(finished);
    } catch (caught) {
      setError(friendlyError(caught));
    } finally {
      setBusy(false);
    }
  }, [onComplete, session]);

  const handleRestart = useCallback(() => {
    turnAbortRef.current?.abort();
    if (session && session.status === "ACTIVE") {
      void abandonVoiceSession(session.id).catch(() => {});
    }
    setSession(null);
    setStreamingText("");
    setError(null);
    refreshStatus();
  }, [refreshStatus, session]);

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
      transcribeAudio={status?.sttAvailable ? transcribeVoiceAudio : undefined}
      initialBoard={initialBoard}
      settingsHref="/settings"
      className={className}
    />
  );
}

export function VoiceAiWidget(props: VoiceAiWidgetProps) {
  const scopeKey = `${props.mode}:${props.topic ?? ""}:${props.chapterId ?? ""}:${props.blockId ?? ""}`;
  return <VoiceAiWidgetInner key={scopeKey} {...props} />;
}
