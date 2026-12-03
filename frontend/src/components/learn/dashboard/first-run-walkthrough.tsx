"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Shuffle, X } from "lucide-react";
import type { CatalogCourseSummary } from "@/shared/api/catalog";
import type { FirstRunInput } from "@/shared/api/learner";
import { COURSE_CATEGORY_INFO } from "@/lib/course-categories";
import { starterTiles, startHref } from "@/lib/first-run";
import { formatPriceCents } from "@/lib/format-price";
import { saveFirstRun } from "@/server/actions/first-run";
import { CourseCover } from "@/components/learn/course-cover";
import { cn } from "@/lib/utils";

/**
 * First visit: one screen of real courses. Tapping one opens its first lesson, so a new learner
 * is learning within seconds. No survey first. "Pick for me" is there for anyone who is not sure.
 */
export function FirstRunWalkthrough({ name, courses }: { name: string; courses: CatalogCourseSummary[] }) {
  const router = useRouter();
  const { tiles, best } = useMemo(() => starterTiles(courses), [courses]);
  const [opening, setOpening] = useState<string | null>(null);
  const [leaving, startLeaving] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstName = name.split(" ")[0] || name;

  // A real modal: the home page stays behind it and keyboard focus stays inside.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  function leave(input: FirstRunInput, href: string | null) {
    startLeaving(async () => {
      await saveFirstRun(input);
      if (href) router.push(href);
      else router.refresh();
    });
  }

  function open(course: CatalogCourseSummary, pickedForMe: boolean) {
    if (leaving) return;
    setOpening(course.id);
    leave({ course: course.slug, pickedForMe }, startHref(course));
  }

  const close = () => !leaving && leave({ skipped: true }, null);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="first-run-heading"
      onCancel={(event) => {
        // Escape closes it the same way as the close button: never shown again.
        event.preventDefault();
        close();
      }}
      className="fixed inset-0 z-50 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-4xl overflow-y-auto rounded-lg border border-border bg-background p-6 text-foreground backdrop:bg-[#0A0F2C]/55 sm:p-8 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Welcome, {firstName}</p>
          <h1 id="first-run-heading" className="mt-1.5 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
            What do you want to learn first?
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>Tap a course. Lesson 1 opens right away.</span>
            {best ? (
              <button
                type="button"
                disabled={leaving}
                onClick={() => open(best, true)}
                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
              >
                <Shuffle className="size-3.5" aria-hidden />
                Not sure? Pick for me
              </button>
            ) : null}
          </p>
        </div>
        <button
          type="button"
          onClick={close}
          disabled={leaving}
          aria-label="Close"
          className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((course) => (
          <li key={course.id}>
            <CourseTile course={course} opening={opening === course.id} disabled={leaving} onOpen={() => open(course, false)} />
          </li>
        ))}
      </ul>

      <div className="mt-5 flex items-center">
        <button
          type="button"
          disabled={leaving}
          onClick={() => leave({ skipped: true }, "/catalog")}
          className="text-sm font-medium text-primary hover:underline"
        >
          See all courses
        </button>
      </div>
    </dialog>
  );
}

function CourseTile({
  course,
  opening,
  disabled,
  onOpen,
}: {
  course: CatalogCourseSummary;
  opening: boolean;
  disabled: boolean;
  onOpen: () => void;
}) {
  const free = course.pricingType === "FREE";
  const area = COURSE_CATEGORY_INFO.find((info) => info.value === course.category)?.label;
  const lessons = `${course.chapterCount} ${course.chapterCount === 1 ? "lesson" : "lessons"}`;
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={disabled}
      className={cn(
        "group flex h-full w-full flex-col overflow-hidden rounded-lg border border-border bg-card text-left outline-none transition-colors duration-150",
        "hover:border-primary focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default motion-reduce:transition-none",
        opening && "border-primary"
      )}
    >
      <CourseCover coverUrl={course.coverUrl} title={course.title} aspect="video" className="hidden aspect-[3/1] rounded-none sm:block" />
      <span className="flex flex-1 flex-col p-4 sm:p-3.5">
        {area ? <span className="text-xs font-medium text-muted-foreground">{area}</span> : null}
        <span className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug">{course.title}</span>
        <span className="mt-auto flex items-center justify-between gap-2 pt-3 text-sm">
          <span className="text-muted-foreground">
            {lessons}
            {course.difficulty ? ` · ${course.difficulty}` : ""}
          </span>
          <span className="flex items-center gap-1 font-semibold text-primary">
            {opening ? (
              "Opening..."
            ) : (
              <>
                <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-xs text-foreground group-hover:hidden">
                  {free ? "Free" : formatPriceCents(course.priceCents, course.currency)}
                </span>
                <span className="hidden items-center gap-1 group-hover:flex">
                  {free ? "Start" : "View"}
                  <ArrowRight className="size-4" aria-hidden />
                </span>
              </>
            )}
          </span>
        </span>
      </span>
    </button>
  );
}
