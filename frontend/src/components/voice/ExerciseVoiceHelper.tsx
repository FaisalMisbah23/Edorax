"use client";

import { useState } from "react";
import { ChevronDown, Mic } from "lucide-react";
import { VoiceAiWidget } from "@/components/voice/VoiceAiWidget";
import { cn } from "@/lib/utils";

export function ExerciseVoiceHelper({
  blockId,
  title = "Talk through this exercise",
}: {
  blockId: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);

  if (!blockId || blockId.startsWith("preview-")) return null;

  return (
    <div className="not-prose mt-3">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="inline-flex min-h-11 items-center gap-2 border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground transition-colors hover:border-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow"
      >
        <Mic className="size-4 text-primary" aria-hidden />
        <span>Talk through this exercise</span>
        <ChevronDown
          className={cn("size-4 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")}
          aria-hidden
        />
      </button>

      {open ? (
        <div className="mt-2">
          <VoiceAiWidget
            mode="exercise"
            variant="inline"
            blockId={blockId}
            title={title}
            description="Explain your approach out loud. The voice partner gives Socratic hints without giving away the answer."
          />
        </div>
      ) : null}
    </div>
  );
}
