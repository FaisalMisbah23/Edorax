"use client";

import { ApiError, apiFetch } from "@/lib/api-client";
import { notifyChapterProgressChanged } from "@/lib/chapter-progress-sync";
import { playFeedback } from "@/lib/sound-feedback";
import { fetchVoiceTtsAudio } from "@/lib/voice-client";
import { AiInterviewClient as SharedAiInterviewClient } from "@buildment/learning-ui/blocks/ai-interview/AiInterviewClient";
import type { AiInterviewInitialState, AiInterviewSessionResult } from "@/shared/api/ai";
import type { SanitizedAiInterviewConfig } from "@/shared/blocks/ai-interview/schema";

export function AiInterviewClient({ id, config, initialState }: {
  id: string;
  config: SanitizedAiInterviewConfig;
  initialState: AiInterviewInitialState;
}) {
  return (
    <SharedAiInterviewClient
      id={id}
      config={config}
      initialState={initialState}
      request={async (action, json) => {
        try {
          return (await apiFetch<AiInterviewSessionResult>(`/api/v1/blocks/${encodeURIComponent(id)}/ai-interview/${action}`, { method: "POST", json })).session;
        } catch (error) {
          if (error instanceof ApiError) throw Object.assign(new Error(error.message), { code: error.code });
          throw error;
        }
      }}
      onComplete={notifyChapterProgressChanged}
      onFeedback={playFeedback}
      fetchTtsAudio={fetchVoiceTtsAudio}
    />
  );
}
