"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { CourseScoreForm } from "@/components/learn/course-score-form";
import { cn } from "@/lib/utils";
import type { CourseScoreGate } from "@/shared/api/course-scores";

/**
 * Shown in place of the third chapter until the learner has scored the course. Saving reloads
 * the page, which then opens the chapter. The first chapters and finished chapters stay open.
 */
export function CourseScoreGatePanel({
  courseSlug,
  courseTitle,
  chapterTitle,
  gate,
}: {
  courseSlug: string;
  courseTitle: string;
  chapterTitle: string;
  gate: CourseScoreGate;
}) {
  const router = useRouter();
  return (
    <div className="mx-auto w-full max-w-xl rounded-2xl border border-border bg-card text-card-foreground shadow-sm">
      <div className="h-1.5 w-full rounded-t-2xl bg-primary" aria-hidden />
      <div className="p-5 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-yellow text-[#0a0f2c]">
            <Star className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-primary">Quick course check</p>
            <h1 className="font-heading text-xl font-bold leading-tight tracking-tight text-foreground">
              Score {courseTitle} to open {chapterTitle}
            </h1>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          You have finished {gate.chaptersCompleted} chapters. Tell us how the course is going and what we should improve. It takes
          about a minute, and you can change your answer later from the course page. Chapters you have already opened stay open.
        </p>

        <div className="mt-5">
          <CourseScoreForm
            courseSlug={courseSlug}
            submitLabel={`Save and open ${chapterTitle}`}
            onSaved={() => router.refresh()}
            autoFocus
          />
        </div>

        <div className="mt-4 flex flex-col items-center gap-2 border-t border-border pt-4 sm:flex-row sm:justify-center">
          {gate.continueFrom ? (
            <Link
              href={`/courses/${courseSlug}/${gate.continueFrom.slug}`}
              className={cn(buttonVariants({ size: "sm", variant: "outline" }), "h-11 rounded-full px-5 sm:h-8")}
            >
              Back to {gate.continueFrom.title}
            </Link>
          ) : null}
          <Link
            href={`/courses/${courseSlug}`}
            className={cn(buttonVariants({ size: "sm", variant: "ghost" }), "h-11 rounded-full px-5 sm:h-8")}
          >
            Back to syllabus
          </Link>
        </div>
      </div>
    </div>
  );
}
