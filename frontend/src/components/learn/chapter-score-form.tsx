"use client";

import { useState } from "react";
import { saveChapterScoreAction } from "@/server/actions/course-score";
import {
  CHAPTER_SCORE_MAX_TAGS,
  CHAPTER_SCORE_TAGS,
  COURSE_SCORE_COMMENT_MAX,
  COURSE_SCORE_COMMENT_MIN,
  COURSE_SCORE_MIN,
  COURSE_SCORE_REASON_REQUIRED_UP_TO,
  scoreNeedsReason,
  type ChapterScoreTagKey,
} from "@/shared/api/course-scores";
import { ScorePicker } from "@/components/learn/score-picker";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The quick score for the last two chapters. Reasons are tappable so a low score takes a few
 * seconds: tap one or more, or write a few words. A score of 8 or lower needs one of the two.
 */
export function ChapterScoreForm({
  courseSlug,
  chapterId,
  quiz,
  submitLabel,
  onSaved,
  autoFocus = false,
}: {
  courseSlug: string;
  chapterId: string;
  quiz: boolean;
  submitLabel: string;
  onSaved: () => void;
  autoFocus?: boolean;
}) {
  const [score, setScore] = useState(0);
  const [tags, setTags] = useState<ChapterScoreTagKey[]>([]);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = comment.trim();
  const needsReason = score >= COURSE_SCORE_MIN && scoreNeedsReason(score);
  const hasReason = tags.length > 0 || trimmed.length >= COURSE_SCORE_COMMENT_MIN;
  const ready = score >= COURSE_SCORE_MIN && (!needsReason || hasReason);
  const visibleTags = CHAPTER_SCORE_TAGS.filter((tag) => !tag.quizOnly || quiz);

  function toggle(key: ChapterScoreTagKey) {
    setTags((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : current.length >= CHAPTER_SCORE_MAX_TAGS ? current : [...current, key],
    );
  }

  async function submit() {
    if (!ready || pending) return;
    setPending(true);
    setError(null);
    const result = await saveChapterScoreAction({ courseSlug, chapterId, score, comment: trimmed, tags });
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
      <p id="chapter-score-label" className="text-sm font-semibold text-foreground">
        How were these two chapters?
      </p>
      <ScorePicker value={score} onChange={setScore} labelId="chapter-score-label" autoFocus={autoFocus} />

      <fieldset className="mt-5">
        <legend className="text-sm font-semibold text-foreground">
          {needsReason ? "What was it? Tap any that fit" : "Tap any that fit"}{" "}
          {!needsReason ? <span className="font-normal text-muted-foreground">(optional)</span> : null}
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {visibleTags.map((tag) => {
            const on = tags.includes(tag.key);
            return (
              <button
                key={tag.key}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(tag.key)}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow sm:min-h-9",
                  on
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-secondary",
                )}
              >
                {tag.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-4">
        <label htmlFor="chapter-score-comment" className="text-sm font-semibold text-foreground">
          Or a few words <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id="chapter-score-comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={2}
          maxLength={COURSE_SCORE_COMMENT_MAX}
          placeholder="Short is fine."
          className="mt-1.5 w-full resize-y rounded-xl border border-border bg-background px-3.5 py-2.5 text-base leading-relaxed outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          {`A score of ${COURSE_SCORE_REASON_REQUIRED_UP_TO} or lower needs a tapped reason or a few words. Your instructor reads this; other learners do not.`}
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
          {score === 0 ? "Choose a score from 1 to 10" : "Tap a reason or write a few words to continue"}
        </p>
      ) : null}
    </form>
  );
}
