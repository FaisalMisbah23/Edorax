"use client";

import type { ComponentProps } from "react";
import { apiFetch } from "@/lib/api-client";
import { notifyChapterProgressChanged } from "@/lib/chapter-progress-sync";
import { playFeedback } from "@/lib/sound-feedback";
import { ExerciseVoiceHelper } from "@/components/voice/ExerciseVoiceHelper";
import { CodeExerciseClient as SharedCodeExerciseClient } from "@buildment/learning-ui/blocks/exercises/CodeExerciseClient";

type Props = ComponentProps<typeof SharedCodeExerciseClient>;
type CheckResult = { isCorrect: boolean | null; failedTestName?: string; errorMessage?: string; explanation?: string; solution?: string };

export function CodeExerciseClient(props: Props) {
  return (
    <div>
      <SharedCodeExerciseClient
        {...props}
        onRespond={(payload: Record<string, unknown>) => apiFetch<CheckResult>(`/api/v1/blocks/${props.id}/respond`, { method: "POST", json: payload })}
        onComplete={notifyChapterProgressChanged}
        onFeedback={playFeedback}
      />
      <ExerciseVoiceHelper blockId={props.id} title="Talk through this coding exercise" />
    </div>
  );
}
