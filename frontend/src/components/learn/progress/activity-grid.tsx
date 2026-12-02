import { formatStudyAmount } from "@/lib/format-study-duration";
import { cn } from "@/lib/utils";
import { dateLabel, longestStreak, type StudyDay } from "./study-days";

// Contribution-style heat map of the last year: one column per week, one row per weekday,
// coloured by daily study time.

type Day = StudyDay;

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Clear steps between levels so a light day and a long day look different, also in dark mode.
const LEVEL_CLASS = [
  "bg-foreground/[0.06]",
  "bg-primary/25 dark:bg-primary/30",
  "bg-primary/50 dark:bg-primary/55",
  "bg-primary/80",
  "bg-primary dark:bg-[color-mix(in_oklch,var(--primary),white_35%)]",
];
const DAY_MS = 86_400_000;

/**
 * Levels compare each day with the learner's own active days, not fixed minutes.
 * The quietest quarter of active days is level 1 and the busiest quarter is level 4,
 * so the map shows contrast even when every day was short.
 */
function levelScale(days: Day[]): (seconds: number) => number {
  const active = days.map((d) => d.seconds).filter((s) => s > 0).sort((a, b) => a - b);
  const at = (q: number) => active[Math.min(active.length - 1, Math.floor(q * active.length))] ?? 0;
  const cuts = [at(0.25), at(0.5), at(0.75)];
  return (seconds) => {
    if (seconds <= 0) return 0;
    if (seconds < cuts[0]!) return 1;
    if (seconds < cuts[1]!) return 2;
    if (seconds < cuts[2]!) return 3;
    return 4;
  };
}

export function ActivityGrid({ days }: { days: Day[] }) {
  if (days.length === 0) return null;

  const byDay = new Map(days.map((d) => [d.day, d.seconds]));
  const first = days[0]!.day;
  const last = days[days.length - 1]!.day;
  const start = new Date(`${first}T00:00:00Z`);
  const end = new Date(`${last}T00:00:00Z`);
  const gridStart = new Date(start);
  gridStart.setUTCDate(gridStart.getUTCDate() - start.getUTCDay());
  const totalDays = Math.round((end.getTime() - gridStart.getTime()) / DAY_MS) + 1;
  const weeks = Math.ceil(totalDays / 7);

  const cells: Array<{ day: string; seconds: number; inRange: boolean }> = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(gridStart);
    d.setUTCDate(gridStart.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    cells.push({ day: key, seconds: byDay.get(key) ?? 0, inRange: key >= first && key <= last });
  }

  const activeDays = days.filter((d) => d.seconds > 0).length;
  const totalSeconds = days.reduce((sum, d) => sum + d.seconds, 0);
  const streak = longestStreak(days);
  const level = levelScale(days);

  const monthForWeek: Array<string | null> = [];
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    let label: string | null = null;
    for (let r = 0; r < 7; r++) {
      const cell = cells[w * 7 + r]!;
      if (cell.inRange) {
        const m = Number(cell.day.slice(5, 7)) - 1;
        if (m !== lastMonth) {
          label = MONTH_LABELS[m] ?? null;
          lastMonth = m;
        }
        break;
      }
    }
    monthForWeek.push(label);
  }

  return (
    <article className="rounded-2xl border bg-card p-5 sm:p-7" aria-labelledby="activity-grid-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h3 id="activity-grid-heading" className="text-lg font-semibold tracking-tight">
          <span className="tabular-nums">{activeDays}</span>{" "}
          <span className="text-sm font-normal text-muted-foreground">active {activeDays === 1 ? "day" : "days"} in the past year</span>
        </h3>
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          <span>Time studied: <span className="font-semibold tabular-nums text-foreground">{formatStudyAmount(totalSeconds)}</span></span>
          <span>Longest streak: <span className="font-semibold tabular-nums text-foreground">{streak} {streak === 1 ? "day" : "days"}</span></span>
        </p>
      </div>

      {/* Reversed row: on a narrow screen the grid starts scrolled to the newest weeks. */}
      <div className="mt-5 flex flex-row-reverse overflow-x-auto pb-1">
        <div className="mx-auto w-max">
          <div className="flex flex-col gap-[3px]">
            <div className="flex gap-[3px] pl-12">
              {monthForWeek.map((m, w) => (
                <span key={w} className="w-[13px] text-[10px] leading-none text-muted-foreground">
                  {m ?? ""}
                </span>
              ))}
            </div>
            <div className="flex gap-[3px]">
              <div className="mr-1 flex flex-col gap-[3px] text-[10px] leading-[13px] text-muted-foreground">
                {["", "Mon", "", "Wed", "", "Fri", ""].map((d, i) => (
                  <span key={i} className="h-[13px] w-10">{d}</span>
                ))}
              </div>
              {Array.from({ length: weeks }).map((_, w) => (
                <div key={w} className="flex flex-col gap-[3px]">
                  {Array.from({ length: 7 }).map((_, r) => {
                    const cell = cells[w * 7 + r]!;
                    const lvl = level(cell.seconds);
                    return (
                      <span
                        key={r}
                        title={cell.inRange ? `${dateLabel(cell.day, { month: "short", day: "numeric", year: "numeric" })}: ${formatStudyAmount(cell.seconds)}` : undefined}
                        className={cn(
                          "size-[13px] rounded-[2px]",
                          cell.inRange ? LEVEL_CLASS[lvl] : "bg-transparent"
                        )}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-end gap-1 pl-12 text-[10px] text-muted-foreground">
              <span className="mr-1">Less</span>
              {LEVEL_CLASS.map((cls, i) => (
                <span key={i} className={cn("size-[13px] rounded-[2px]", cls)} />
              ))}
              <span className="ml-1">More</span>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
