"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { ENROLLMENT_LABEL, coursePriceLabel, errorText, percentLabel } from "@/lib/classes";
import { DateRange, LocalDate } from "@/components/classes/local-date";
import { cn } from "@/lib/utils";
import type { MyClass, MyClassCourse } from "@/shared/api/classes";

const DUE_SOON_WINDOW_MS = 72 * 60 * 60 * 1000;

function courseStatusClass(state: MyClassCourse["state"]): string {
  switch (state) {
    case "completed":
      return "text-emerald-700 dark:text-emerald-400";
    case "payment-required":
      return "text-destructive";
    default:
      return "text-muted-foreground";
  }
}

function CourseRow({
  course,
  now,
  isCompany,
}: {
  course: MyClassCourse;
  now: number;
  isCompany: boolean;
}) {
  const enrolled = course.state === "active" || course.state === "completed";
  const percent = Math.max(0, Math.min(100, course.percentComplete));
  const actionLabel = enrolled
    ? course.state === "completed"
      ? isCompany
        ? "Open training"
        : "Open course"
      : isCompany
        ? "Continue training"
        : "Continue course"
    : "Get this course";

  return (
    <li className="space-y-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 text-base font-semibold text-foreground">{course.title}</h3>
        <span className={cn("text-xs font-medium", courseStatusClass(course.state))}>
          {ENROLLMENT_LABEL[course.state]}
        </span>
      </div>

      {enrolled ? (
        <div className="flex items-center gap-3">
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={`${course.title} progress`}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-200",
                course.state === "completed" ? "bg-emerald-600" : "bg-[#2434E0]"
              )}
              style={{ width: `${percent}%` }}
            />
          </div>
          <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
            {percentLabel(course.percentComplete)}
          </span>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {course.state === "payment-required"
            ? "Finish payment to start this course."
            : `Not started. ${coursePriceLabel(course)}.`}
        </p>
      )}

      {course.dueDates.length > 0 ? (
        <ul className="space-y-1.5 text-sm">
          {course.dueDates.map((due) => {
            const dueMs = new Date(due.dueAt).getTime();
            const overdue = !due.done && dueMs < now;
            const dueSoon = !due.done && !overdue && dueMs - now <= DUE_SOON_WINDOW_MS;
            return (
              <li key={due.moduleId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {due.done ? (
                  <Check className="size-4 shrink-0 text-emerald-600" aria-label="Done" />
                ) : (
                  <span
                    className={cn(
                      "mx-1 size-1.5 shrink-0 rounded-full",
                      overdue ? "bg-destructive" : dueSoon ? "bg-amber-500" : "bg-muted-foreground/40"
                    )}
                    aria-hidden
                  />
                )}
                <span className={cn("min-w-0", due.done && "text-muted-foreground line-through")}>
                  {due.title}
                </span>
                {due.done ? (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Done</span>
                ) : overdue ? (
                  <span className="text-xs font-medium text-destructive">
                    Overdue · due <LocalDate iso={due.dueAt} withTime />
                  </span>
                ) : dueSoon ? (
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    Due soon · <LocalDate iso={due.dueAt} withTime />
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Due <LocalDate iso={due.dueAt} withTime />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      <div>
        <Link
          href={enrolled ? `/courses/${course.slug}` : `/catalog/${course.slug}`}
          className={cn(
            "inline-flex h-8 items-center justify-center rounded-md px-3 text-xs font-medium transition-colors",
            enrolled && course.state !== "completed"
              ? "border border-[#2434E0] bg-[#2434E0] text-white hover:bg-[#2434E0]/90"
              : "border border-border bg-background text-foreground hover:bg-muted"
          )}
        >
          {actionLabel}
        </Link>
      </div>
    </li>
  );
}

export function MyClassCard({ item }: { item: MyClass }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const isCompany = item.organization?.type === "COMPANY";
  const isEducation = item.organization?.type === "EDUCATION";

  let overdueCount = 0;
  let dueSoonCount = 0;
  let hasDueDates = false;
  for (const course of item.courses) {
    for (const due of course.dueDates) {
      hasDueDates = true;
      if (due.done) continue;
      const dueMs = new Date(due.dueAt).getTime();
      if (dueMs < now) overdueCount += 1;
      else if (dueMs - now <= DUE_SOON_WINDOW_MS) dueSoonCount += 1;
    }
  }
  const allCompleted = item.courses.length > 0 && item.courses.every((course) => course.state === "completed");
  const hasEnrolled = item.courses.some((course) => course.state === "active" || course.state === "completed");

  const cardStatus =
    overdueCount > 0
      ? {
          label: `${overdueCount} overdue`,
          textClass: "text-destructive",
          dotClass: "bg-destructive",
        }
      : dueSoonCount > 0
        ? {
            label: `${dueSoonCount} due soon`,
            textClass: "text-amber-700 dark:text-amber-400",
            dotClass: "bg-amber-500",
          }
        : allCompleted
          ? {
              label: "Completed",
              textClass: "text-emerald-700 dark:text-emerald-400",
              dotClass: "bg-emerald-600",
            }
          : hasDueDates || hasEnrolled
            ? {
                label: "On track",
                textClass: "text-emerald-700 dark:text-emerald-400",
                dotClass: "bg-emerald-600",
              }
            : null;

  const leave = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch<void>(`/api/v1/classes/${encodeURIComponent(item.id)}/leave`, { method: "POST" });
      router.refresh();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <li className="space-y-5 border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">{item.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {isCompany ? (
              <>
                Assigned by {item.organization!.name}
                {item.startsAt || item.endsAt ? " · " : ""}
                <DateRange startsAt={item.startsAt} endsAt={item.endsAt} />
              </>
            ) : (
              <>
                {item.teacherName ? `Taught by ${item.teacherName}` : "Class"}
                {isEducation && item.organization ? ` · ${item.organization.name}` : ""}
                {item.startsAt || item.endsAt ? (isEducation ? " · Cohort: " : " · ") : ""}
                <DateRange startsAt={item.startsAt} endsAt={item.endsAt} />
              </>
            )}
          </p>
        </div>

        {cardStatus ? (
          <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", cardStatus.textClass)}>
            <span className={cn("size-1.5 rounded-full", cardStatus.dotClass)} aria-hidden />
            {cardStatus.label}
          </span>
        ) : null}
      </div>

      <ul className="space-y-4">
        {item.courses.map((course) => (
          <CourseRow key={course.id} course={course} now={now} isCompany={isCompany} />
        ))}
      </ul>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {confirming ? (
        <div
          role="alertdialog"
          aria-label={`Leave ${item.name}`}
          className="flex flex-col gap-3 border border-destructive/40 bg-destructive/5 p-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm">
            {isCompany
              ? `Leave ${item.name}? Your organization admin will no longer see you in this training. Your course progress stays.`
              : `Leave ${item.name}? Your teacher will no longer see you in this class. Your course progress stays.`}
          </p>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void leave()}
              className="inline-flex h-8 items-center justify-center rounded-md border border-destructive bg-transparent px-3 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
            >
              {busy ? "Leaving..." : "Yes, leave"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              Stay
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {isCompany ? "Leave training" : "Leave class"}
        </button>
      )}
    </li>
  );
}
