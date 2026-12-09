"use client";

import { RotateCcw } from "lucide-react";
import { Dot } from "../brand/dot";
import { Button } from "../ui/button";
import { VOICE_MODE_META, type VoiceMode } from "../../shared/voice/modes";
import type { VoiceSessionSummary } from "../../shared/voice/schema";
import { cn } from "../../lib/utils";

const UNDERSTANDING_LABEL: Record<"solid" | "partial" | "revisit", string> = {
  solid: "Solid understanding",
  partial: "Getting there",
  revisit: "Worth revisiting",
};

export function VoiceSummaryCard({
  mode,
  summary,
  onRestart,
  className,
}: {
  mode: VoiceMode;
  summary: VoiceSessionSummary;
  onRestart?: () => void;
  className?: string;
}) {
  const needsRetry = summary.understanding === "revisit";
  const mood = needsRetry ? "determined" : "cheer";

  return (
    <div
      className={cn("space-y-5 border border-border bg-card p-5 text-card-foreground", className)}
      data-testid="voice-summary"
    >
      <div className="flex flex-wrap items-center gap-4 border-b border-border pb-4">
        <Dot mood={mood} size={56} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-secondary px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-secondary-foreground">
              {VOICE_MODE_META[mode].label} complete
            </span>
            {summary.recallScore ? (
              <span className="bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground tabular-nums">
                {summary.recallScore.recalled} / {summary.recallScore.total} recalled
              </span>
            ) : null}
            {summary.understanding ? (
              <span className="border border-border bg-background px-2 py-0.5 text-xs font-semibold text-foreground">
                {UNDERSTANDING_LABEL[summary.understanding]}
              </span>
            ) : null}
            {summary.level ? (
              <span className="border border-border bg-background px-2 py-0.5 text-xs font-semibold capitalize text-foreground">
                Level: {summary.level}
              </span>
            ) : null}
          </div>
          <h4 className="font-heading text-base font-bold leading-snug text-foreground">{summary.headline}</h4>
        </div>
      </div>

      {summary.strengths.length > 0 ? (
        <section className="space-y-1.5">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">What went well</h5>
          <ul className="space-y-1.5 text-sm leading-relaxed">
            {summary.strengths.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 bg-ok" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {summary.decisions && summary.decisions.length > 0 ? (
        <section className="space-y-1.5">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Key decisions</h5>
          <ul className="space-y-1.5 text-sm leading-relaxed">
            {summary.decisions.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 bg-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {summary.missedRisks && summary.missedRisks.length > 0 ? (
        <section className="space-y-1.5">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Risks to watch</h5>
          <ul className="space-y-1.5 text-sm leading-relaxed">
            {summary.missedRisks.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 bg-brand-yellow" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {summary.takeaways && summary.takeaways.length > 0 ? (
        <section className="space-y-1.5">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Key takeaways</h5>
          <ul className="space-y-1.5 text-sm leading-relaxed">
            {summary.takeaways.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 bg-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {summary.missedConcepts && summary.missedConcepts.length > 0 ? (
        <section className="space-y-1.5">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Concepts to review again</h5>
          <div className="flex flex-wrap gap-1.5">
            {summary.missedConcepts.map((concept, i) => (
              <span key={i} className="border border-border bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                {concept}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {summary.misconceptions && summary.misconceptions.length > 0 ? (
        <section className="space-y-1.5">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Assumptions to double-check</h5>
          <ul className="space-y-1.5 text-sm leading-relaxed">
            {summary.misconceptions.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 bg-brand-yellow" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {summary.improvements.length > 0 ? (
        <section className="space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">What to do better</h5>
          <ul className="space-y-2 text-sm">
            {summary.improvements.map((item, i) => (
              <li key={i} className="border border-border bg-background p-3">
                <p className="font-semibold text-foreground">{item.point}</p>
                <p className="mt-1 text-muted-foreground">Try next: {item.fix}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {summary.flags && summary.flags.length > 0 ? (
        <section className="space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Things to watch</h5>
          <ul className="space-y-2 text-sm">
            {summary.flags.map((flag, i) => (
              <li key={i} className="border border-border bg-background p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{flag.kind}</p>
                <p className="mt-1 italic text-foreground">&ldquo;{flag.quote}&rdquo;</p>
                <p className="mt-1 text-muted-foreground">{flag.note}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {summary.nextSteps.length > 0 ? (
        <section className="space-y-1.5">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Next steps</h5>
          <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-foreground">
            {summary.nextSteps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </section>
      ) : null}

      {onRestart ? (
        <div className="pt-1">
          <Button type="button" variant="outline" onClick={onRestart} className="min-h-11">
            <RotateCcw className="size-4" aria-hidden />
            Practice again
          </Button>
        </div>
      ) : null}
    </div>
  );
}
