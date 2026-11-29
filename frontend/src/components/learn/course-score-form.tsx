"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { saveCourseScoreAction } from "@/server/actions/course-score";
import {
  COURSE_SCORE_COMMENT_MAX,
  COURSE_SCORE_COMMENT_MIN,
  COURSE_SCORE_MAX,
  COURSE_SCORE_MIN,
} from "@/shared/api/course-scores";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SCORES = Array.from({ length: COURSE_SCORE_MAX - COURSE_SCORE_MIN + 1 }, (_, index) => COURSE_SCORE_MIN + index);

/**
 * The required 1 to 10 score and written comment. Used on the chapter gate and, to change a score
 * later, on the course page. The score is a radio group: arrow keys move it, 1 to 9 and 0 (for 10)
 * set it, and each choice is a large touch target.
 */
export function CourseScoreForm({
  courseSlug,
  initialScore = 0,
  initialComment = "",
  submitLabel,
  onSaved,
  autoFocus = false,
}: {
  courseSlug: string;
  initialScore?: number;
  initialComment?: string;
  submitLabel: string;
  onSaved: () => void;
  autoFocus?: boolean;
}) {
  const [score, setScore] = useState(initialScore);
  const [comment, setComment] = useState(initialComment);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const trimmed = comment.trim();
  const missing = Math.max(0, COURSE_SCORE_COMMENT_MIN - trimmed.length);
  const ready = score >= COURSE_SCORE_MIN && missing === 0;

  function choose(next: number, focus: boolean) {
    const clamped = Math.min(COURSE_SCORE_MAX, Math.max(COURSE_SCORE_MIN, next));
    setScore(clamped);
    if (focus) buttons.current[clamped - COURSE_SCORE_MIN]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const key = event.key;
    if (key === "ArrowRight" || key === "ArrowUp") {
      event.preventDefault();
      choose((score || COURSE_SCORE_MIN - 1) + 1, true);
    } else if (key === "ArrowLeft" || key === "ArrowDown") {
      event.preventDefault();
      choose((score || COURSE_SCORE_MIN + 1) - 1, true);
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

  async function submit() {
    if (!ready || pending) return;
    setPending(true);
    setError(null);
    const result = await saveCourseScoreAction({ courseSlug, score, comment: trimmed });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSaved();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="text-left"
    >
      <p id="course-score-label" className="text-sm font-semibold text-foreground">
        How would you score this course so far?
      </p>
      <div
        role="radiogroup"
        aria-labelledby="course-score-label"
        aria-required="true"
        onKeyDown={onKeyDown}
        className="mt-2 grid grid-cols-5 gap-2 sm:grid-cols-10"
      >
        {SCORES.map((value, index) => {
          const checked = score === value;
          return (
            <button
              key={value}
              ref={(node) => {
                buttons.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`${value} out of ${COURSE_SCORE_MAX}`}
              tabIndex={checked || (score === 0 && index === 0) ? 0 : -1}
              autoFocus={autoFocus && index === 0}
              onClick={() => choose(value, false)}
              className={cn(
                "flex h-12 items-center justify-center rounded-xl border text-base font-bold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow sm:h-11",
                checked
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-secondary",
              )}
            >
              {value}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted-foreground" aria-hidden>
        <span>1 = not good</span>
        <span>10 = excellent</span>
      </div>

      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="course-score-comment" className="text-sm font-semibold text-foreground">
            What should we know, or improve?
          </label>
          <span className={cn("text-xs tabular-nums", missing > 0 ? "text-muted-foreground" : "text-ok")} aria-live="polite">
            {missing > 0 ? `${missing} more characters` : "Thank you"}
          </span>
        </div>
        <textarea
          id="course-score-comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={4}
          maxLength={COURSE_SCORE_COMMENT_MAX}
          required
          aria-describedby="course-score-hint"
          placeholder="What worked, what was confusing, what you would change."
          className="mt-1.5 w-full resize-y rounded-xl border border-border bg-background px-3.5 py-2.5 text-base leading-relaxed outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
        />
        <p id="course-score-hint" className="mt-1 text-xs text-muted-foreground">
          Your instructor reads this. Other learners do not see it.
        </p>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Button type="submit" disabled={!ready || pending} className="mt-5 h-11 w-full rounded-full text-sm font-semibold">
        {pending ? "Saving..." : submitLabel}
      </Button>
      {!ready && !pending ? (
        <p className="mt-2 text-center text-xs text-muted-foreground">
          {score === 0 ? "Choose a score from 1 to 10" : `Add ${missing} more characters to continue`}
        </p>
      ) : null}
    </form>
  );
}
