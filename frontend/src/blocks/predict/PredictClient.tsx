"use client";

import type { ComponentProps } from "react";
import { apiFetch } from "@/lib/api-client";
import { notifyChapterProgressChanged } from "@/lib/chapter-progress-sync";
import { playFeedback } from "@/lib/sound-feedback";
import { PredictClient as SharedPredictClient } from "@buildment/learning-ui/blocks/exercises/PredictClient";

type Props = ComponentProps<typeof SharedPredictClient>;
type RespondResult = { isCorrect: boolean | null; score: number | null; maxScore: number | null; explanation?: string };

export function PredictClient(props: Props) {
  return (
    <SharedPredictClient
      {...props}
      onRespond={(payload) => apiFetch<RespondResult>(`/api/v1/blocks/${props.id}/respond`, { method: "POST", json: payload })}
      onComplete={notifyChapterProgressChanged}
      onFeedback={playFeedback}
    />
  );
}
