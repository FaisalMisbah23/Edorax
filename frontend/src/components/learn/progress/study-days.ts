import type { LearnerProgressCourse } from "@/shared/api/learner";

export type StudyDay = { day: string; seconds: number };

const DAY_MS = 86_400_000;

/** Study seconds per day across the given courses, summed. Oldest day first. */
export function aggregateDays(courses: LearnerProgressCourse[]): StudyDay[] {
  const byDay = new Map<string, number>();
  for (const course of courses) {
    for (const day of course.dailyActivity) {
      byDay.set(day.day, (byDay.get(day.day) ?? 0) + day.seconds);
    }
  }
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([day, seconds]) => ({ day, seconds }));
}

/** "YYYY-MM-DD" moved by a number of days. */
export function shiftDay(day: string, offset: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);
}

/** Fixed locale so the server and the browser render the same text. */
export function dateLabel(day: string, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

/** The longest run of days in a row with any study time. */
export function longestStreak(days: StudyDay[]): number {
  let best = 0;
  let run = 0;
  for (const day of days) {
    run = day.seconds > 0 ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}
