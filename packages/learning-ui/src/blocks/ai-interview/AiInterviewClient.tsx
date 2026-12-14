"use client";

import { useEffect, useRef, useState } from "react";
import type { AiInterviewInitialState, AiInterviewSessionView } from "../../shared/api/ai";
import type { SanitizedAiInterviewConfig } from "../../shared/blocks/ai-interview/schema";
import { fireMiniConfetti } from "../../components/learn/mini-confetti";
import { checkpointAttrs } from "../../components/learn/checkpoint-marker";
import { useVoiceSpeaker, type VoiceTtsFetcher } from "../../lib/use-voice-speaker";
import { AiInterviewView, type InterviewBusy } from "./AiInterviewView";
import { friendlyError, type ContextDrafts } from "./interview-model";

// Owns the network calls and the drafts for one interview block. Everything it
// shows comes from the API; the learner's key is never in the browser.

export function AiInterviewClient({
  id,
  config,
  initialState,
  request,
  onComplete,
  onFeedback,
  fetchTtsAudio,
}: {
  id?: string;
  config: SanitizedAiInterviewConfig;
  initialState: AiInterviewInitialState;
  request: (action: "start" | "answer" | "finish" | "abandon", json: unknown) => Promise<AiInterviewSessionView>;
  onComplete?: () => void;
  onFeedback?: (kind: "success" | "error") => void;
  fetchTtsAudio?: VoiceTtsFetcher;
}) {
  const [session, setSession] = useState<AiInterviewSessionView | null>(initialState.session);
  const [hasKey, setHasKey] = useState(initialState.hasKey);
  const [contextDrafts, setContextDrafts] = useState<ContextDrafts>({
    context: initialState.session?.context ?? "",
    contextWork: initialState.session?.contextWork ?? "",
  });
  const [answerDraft, setAnswerDraft] = useState("");
  const [busy, setBusy] = useState<InterviewBusy>(null);
  const [error, setError] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const lastSpokenRef = useRef<string | null>(null);
  const speaker = useVoiceSpeaker({ fetchAudio: fetchTtsAudio });

  useEffect(() => {
    if (!voiceMode || !session || session.status !== "ACTIVE") {
      speaker.stop();
      return;
    }
    const lastIdx = session.transcript.length - 1;
    if (lastIdx < 0) return;
    const latest = session.transcript[lastIdx];
    if (latest.role !== "interviewer") return;
    const key = `${session.id}:${lastIdx}`;
    if (lastSpokenRef.current === key) return;
    lastSpokenRef.current = key;
    speaker.speakNow(latest.content);
  }, [session, speaker, voiceMode]);

  function toggleVoiceMode() {
    setVoiceMode((prev) => {
      const next = !prev;
      if (!next) {
        speaker.stop();
      } else {
        lastSpokenRef.current = null;
      }
      return next;
    });
  }

  async function call(kind: Exclude<InterviewBusy, null>, path: string, json: unknown): Promise<AiInterviewSessionView | null> {
    setBusy(kind);
    setError(null);
    try {
      return await request(path as "start" | "answer" | "finish" | "abandon", json);
    } catch (err) {
      onFeedback?.("error");
      if (err && typeof err === "object" && "code" in err && err.code === "AI_KEY_REQUIRED") setHasKey(false);
      setError(friendlyError(err));
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function start() {
    const next = await call("starting", "start", config.context === "none"
      ? {}
      : { context: contextDrafts.context, contextWork: config.context === "resume-and-project" ? contextDrafts.contextWork : null });
    if (next) {
      setSession(next);
      setAnswerDraft("");
    }
  }

  async function send() {
    if (!session) return;
    const next = await call("answering", "answer", { sessionId: session.id, answer: answerDraft.trim() });
    if (next) {
      setSession(next);
      setAnswerDraft("");
    }
  }

  async function finish() {
    if (!session) return;
    const next = await call("finishing", "finish", { sessionId: session.id });
    if (next) {
      setSession(next);
      if (cardRef.current) fireMiniConfetti(cardRef.current);
      onFeedback?.("success");
      onComplete?.();
    }
  }

  async function startOver() {
    if (!session) return;
    if (typeof window !== "undefined" && !window.confirm("Start over? This conversation will be discarded.")) return;
    const next = await call("starting", "abandon", { sessionId: session.id });
    if (next) {
      setSession(null);
      setAnswerDraft("");
    }
  }

  const checkpointDone = session?.status === "FINISHED";

  return (
    <div
      ref={cardRef}
      {...(id && !id.startsWith("preview-") ? checkpointAttrs(id, checkpointDone) : {})}
      className="scroll-mt-24"
    >
      <AiInterviewView
        config={config}
        configured={initialState.configured}
        hasKey={hasKey}
        session={session}
        contextDrafts={contextDrafts}
        answerDraft={answerDraft}
        busy={busy}
        error={error}
        onContextChange={(field, value) => setContextDrafts((drafts) => ({ ...drafts, [field]: value }))}
        onAnswerChange={setAnswerDraft}
        onStart={start}
        onSend={send}
        onFinish={finish}
        onStartOver={startOver}
        onPracticeAgain={() => {
          speaker.stop();
          setSession(null);
          setError(null);
        }}
        voiceMode={voiceMode}
        voiceSpeaking={speaker.speaking}
        onToggleVoiceMode={toggleVoiceMode}
        onStopSpeaking={speaker.stop}
      />
    </div>
  );
}
