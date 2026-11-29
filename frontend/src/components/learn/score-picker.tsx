"use client";

import { useRef, type KeyboardEvent } from "react";
import { COURSE_SCORE_MAX, COURSE_SCORE_MIN } from "@/shared/api/course-scores";
import { cn } from "@/lib/utils";

const SCORES = Array.from({ length: COURSE_SCORE_MAX - COURSE_SCORE_MIN + 1 }, (_, index) => COURSE_SCORE_MIN + index);

/**
 * The 1 to 10 choice as a radio group: arrow keys move it, 1 to 9 and 0 (for 10) set it, and each
 * choice is a large touch target. Shared by the course score and the chapter score forms.
 */
export function ScorePicker({
  value,
  onChange,
  labelId,
  autoFocus = false,
}: {
  value: number;
  onChange: (next: number) => void;
  labelId: string;
  autoFocus?: boolean;
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  function choose(next: number, focus: boolean) {
    const clamped = Math.min(COURSE_SCORE_MAX, Math.max(COURSE_SCORE_MIN, next));
    onChange(clamped);
    if (focus) buttons.current[clamped - COURSE_SCORE_MIN]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const key = event.key;
    if (key === "ArrowRight" || key === "ArrowUp") {
      event.preventDefault();
      choose((value || COURSE_SCORE_MIN - 1) + 1, true);
    } else if (key === "ArrowLeft" || key === "ArrowDown") {
      event.preventDefault();
      choose((value || COURSE_SCORE_MIN + 1) - 1, true);
    } else if (key === "Home") {
      event.preventDefault();
      choose(COURSE_SCORE_MIN, true);
    } else if (key === "End") {
      event.preventDefault();
      choose(COURSE_SCORE_MAX, true);
    } else if (/^[1-9]$/.test(key)) {
      event.preventDefault();
      choose(Number(key), true);
    } else if (key === "0") {
      event.preventDefault();
      choose(COURSE_SCORE_MAX, true);
    }
  }

  return (
    <div>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-required="true"
        onKeyDown={onKeyDown}
        className="mt-2 grid grid-cols-5 gap-2 sm:grid-cols-10"
      >
        {SCORES.map((score, index) => {
          const checked = value === score;
          return (
            <button
              key={score}
              ref={(node) => {
                buttons.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`${score} out of ${COURSE_SCORE_MAX}`}
              tabIndex={checked || (value === 0 && index === 0) ? 0 : -1}
              autoFocus={autoFocus && index === 0}
              onClick={() => choose(score, false)}
              className={cn(
                "flex h-12 items-center justify-center rounded-xl border text-base font-bold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow sm:h-11",
                checked
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-secondary",
              )}
            >
              {score}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted-foreground" aria-hidden>
        <span>1 = not good</span>
        <span>10 = excellent</span>
      </div>
    </div>
  );
}
