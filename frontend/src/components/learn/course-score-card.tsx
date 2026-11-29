"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { CourseScoreForm } from "@/components/learn/course-score-form";
import { COURSE_SCORE_MAX, type CourseScoreView } from "@/shared/api/course-scores";

/** The learner's required 1 to 10 score on the course page, with a way to change it later. */
export function CourseScoreCard({ courseSlug, initial }: { courseSlug: string; initial: CourseScoreView }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [current, setCurrent] = useState(initial);

  if (editing) {
    return (
      <section aria-label="Change your course score" className="rounded-[12px] border border-border bg-card p-4 sm:p-5">
        <CourseScoreForm
          courseSlug={courseSlug}
          initialScore={current.score}
          initialComment={current.comment}
          submitLabel="Save my score"
          autoFocus
          onSaved={() => {
            // Re-read the saved values from the server so the card shows exactly what is stored.
            setEditing(false);
            router.refresh();
          }}
        />
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center text-sm font-medium text-muted-foreground hover:text-foreground sm:min-h-8"
        >
          Cancel
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="Your course score"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-card px-4 py-3 text-sm"
    >
      <p className="min-w-0 text-foreground">
        <span className="font-semibold">Your score:</span>{" "}
        <span className="rounded-md bg-brand-yellow px-1.5 py-0.5 font-bold tabular-nums text-[#0a0f2c]">
          {current.score}/{COURSE_SCORE_MAX}
        </span>
        <span className="ml-2 text-muted-foreground">Only your instructor and the Edorax team see this.</span>
      </p>
      <button
        type="button"
        onClick={() => {
          setCurrent(initial);
          setEditing(true);
        }}
        className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary hover:underline sm:min-h-8"
      >
        <Pencil className="size-4" aria-hidden /> Change
      </button>
    </section>
  );
}
