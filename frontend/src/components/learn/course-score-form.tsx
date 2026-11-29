"use client";

import { useState } from "react";
import { saveCourseScoreAction } from "@/server/actions/course-score";
import {
  COURSE_SCORE_COMMENT_MAX,
  COURSE_SCORE_COMMENT_MIN,
  COURSE_SCORE_MIN,
  COURSE_SCORE_REASON_REQUIRED_UP_TO,
  scoreNeedsReason,
} from "@/shared/api/course-scores";
import { ScorePicker } from "@/components/learn/score-picker";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The required 1 to 10 course score. Used on the chapter gate and, to change a score later, on the
 * course page. A score of 8 or lower needs a few words; 9 and 10 can be given with none.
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

  const trimmed = comment.trim();
  const needsReason = score >= COURSE_SCORE_MIN && scoreNeedsReason(score);
  const missing = needsReason ? Math.max(0, COURSE_SCORE_COMMENT_MIN - trimmed.length) : 0;
  const ready = score >= COURSE_SCORE_MIN && missing === 0;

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
      <ScorePicker value={score} onChange={setScore} labelId="course-score-label" autoFocus={autoFocus} />

      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="course-score-comment" className="text-sm font-semibold text-foreground">
            {needsReason ? "What should we improve?" : "Anything to add?"}{" "}
            {!needsReason ? <span className="font-normal text-muted-foreground">(optional)</span> : null}
          </label>
          {needsReason ? (
            <span className={cn("text-xs tabular-nums", missing > 0 ? "text-muted-foreground" : "text-ok")} aria-live="polite">
              {missing > 0 ? `${missing} more characters` : "Thank you"}
            </span>
          ) : null}
        </div>
        <textarea
          id="course-score-comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={3}
          maxLength={COURSE_SCORE_COMMENT_MAX}
          required={needsReason}
          aria-describedby="course-score-hint"
          placeholder="A few words is fine. What worked, what was confusing, what you would change."
          className="mt-1.5 w-full resize-y rounded-xl border border-border bg-background px-3.5 py-2.5 text-base leading-relaxed outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
        />
        <p id="course-score-hint" className="mt-1 text-xs text-muted-foreground">
          {`A score of ${COURSE_SCORE_REASON_REQUIRED_UP_TO} or lower needs a few words. Your instructor reads this; other learners do not.`}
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
