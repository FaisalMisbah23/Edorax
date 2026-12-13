import Link from "next/link";
import { ArrowRight, CheckCircle2, CircleHelp, Clock3, MessageSquareText } from "lucide-react";
import type { CourseMenteesView, MenteeListPage } from "@/shared/api/teach";

// Visual cohort overview using crisp SVG rings and non-overlapping status counts.
// Brand kit: Cobalt (#2434E0) on Paper, flat surfaces, 1px borders, no gradients or glows.

type Segment = {
  key: string;
  label: string;
  count: number;
  strokeClass: string;
  dotClass: string;
};

function DonutRing({ segments, total, centerLabel }: { segments: Segment[]; total: number; centerLabel: string }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const visible = segments.filter((seg) => seg.count > 0);
  const gap = visible.length > 1 ? 2 : 0;

  const arcs = visible.reduce<Array<Segment & { length: number; offset: number; nextOffset: number }>>((acc, seg) => {
    const offset = acc.length > 0 ? acc[acc.length - 1]!.nextOffset : 0;
    const rawLength = total > 0 ? (seg.count / total) * circumference : 0;
    const length = Math.max(0, rawLength - gap);
    acc.push({ ...seg, length, offset, nextOffset: offset + rawLength });
    return acc;
  }, []);

  return (
    <div className="relative grid size-16 shrink-0 place-items-center" aria-hidden>
      <svg className="size-16 -rotate-90" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r={radius} className="stroke-muted" strokeWidth="6" fill="none" />
        {arcs.map((arc) => (
          <circle
            key={arc.key}
            cx="32"
            cy="32"
            r={radius}
            className={arc.strokeClass}
            strokeWidth="6"
            strokeLinecap="butt"
            fill="none"
            strokeDasharray={`${arc.length} ${circumference}`}
            strokeDashoffset={-arc.offset}
          />
        ))}
      </svg>
      <span className="absolute text-sm font-semibold tabular-nums text-foreground">{centerLabel}</span>
    </div>
  );
}

function ProgressRing({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dash = (clamped / 100) * circumference;

  return (
    <div className="relative grid size-16 shrink-0 place-items-center" aria-hidden>
      <svg className="size-16 -rotate-90" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r={radius} className="stroke-muted" strokeWidth="6" fill="none" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          className="stroke-primary"
          strokeWidth="6"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${dash} ${circumference}`}
        />
      </svg>
      <span className="absolute text-xs font-semibold tabular-nums text-foreground">{clamped}%</span>
    </div>
  );
}

export function CohortSummary({
  summary,
  learnerCount,
  facets,
  attentionHref,
}: {
  summary: CourseMenteesView["summary"];
  learnerCount?: number;
  facets?: MenteeListPage["facets"];
  attentionHref?: string;
}) {
  const total = Math.max(0, summary.total);
  const completed = Math.min(total, summary.completed);
  const inactive = Math.min(Math.max(0, total - completed), summary.inactive);
  const notStarted = facets
    ? Math.min(Math.max(0, total - completed - inactive), facets.status.ASSIGNED)
    : Math.max(0, total - completed - inactive - Math.max(0, summary.active - completed));
  const activeInProgress = Math.max(0, total - completed - inactive - notStarted);

  const segments: Segment[] = [
    { key: "completed", label: "Completed", count: completed, strokeClass: "stroke-primary", dotClass: "bg-primary" },
    { key: "active", label: "Active", count: activeInProgress, strokeClass: "stroke-ok", dotClass: "bg-ok" },
    { key: "inactive", label: "Quiet 7d+", count: inactive, strokeClass: "stroke-destructive", dotClass: "bg-destructive" },
    { key: "not_started", label: "Not started", count: notStarted, strokeClass: "stroke-muted-foreground/35", dotClass: "bg-muted-foreground/35" },
  ];

  const waitingTotal = summary.pendingReviews + summary.openHelpRequests;
  const attentionCount = facets?.attention.any ?? waitingTotal + inactive;

  return (
    <section
      aria-label="Cohort overview"
      className="grid gap-px overflow-hidden rounded-2xl border bg-border md:grid-cols-3"
    >
      {/* 1. Cohort health donut */}
      <div className="flex items-center gap-4 bg-card p-4">
        <DonutRing segments={segments} total={total} centerLabel={String(learnerCount ?? total)} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">
            {learnerCount !== undefined ? "Cohort breakdown" : "Enrollment breakdown"}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {segments.map((seg) => (
              <span key={seg.key} className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className={`size-2 shrink-0 rounded-full ${seg.dotClass}`} aria-hidden />
                <strong className="font-semibold tabular-nums text-foreground">{seg.count}</strong>
                <span className="truncate">{seg.label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 2. Average progress ring + milestone bar */}
      <div className="flex items-center gap-4 bg-card p-4">
        <ProgressRing percent={summary.averageCompletion} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">Average completion</p>
          <p className="mt-1 text-sm font-semibold text-foreground">
            {completed} of {total} {total === 1 ? "finished" : "finished"}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${total > 0 ? Math.round((completed / total) * 100) : 0}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {summary.active} active in the last 7 days
          </p>
        </div>
      </div>

      {/* 3. Action focus */}
      <div className="flex flex-col justify-between bg-card p-4">
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">Needs attention</p>
            <span className="text-lg font-semibold tabular-nums text-foreground">{attentionCount}</span>
          </div>
          {attentionCount === 0 ? (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-ok">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
              Everyone is on track with no waiting items
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {summary.pendingReviews > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <MessageSquareText className="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
                  <strong className="font-semibold tabular-nums text-foreground">{summary.pendingReviews}</strong> reviews
                </span>
              ) : null}
              {summary.openHelpRequests > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <CircleHelp className="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
                  <strong className="font-semibold tabular-nums text-foreground">{summary.openHelpRequests}</strong> help
                </span>
              ) : null}
              {inactive > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Clock3 className="size-3.5 text-destructive" aria-hidden />
                  <strong className="font-semibold tabular-nums text-foreground">{inactive}</strong> quiet 7d+
                </span>
              ) : null}
              {waitingTotal === 0 && inactive === 0 ? (
                <span>Revisions or stalled chapters flagged</span>
              ) : null}
            </div>
          )}
        </div>
        {attentionHref && attentionCount > 0 ? (
          <Link
            href={attentionHref}
            className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            Focus on {attentionCount} {attentionCount === 1 ? "learner" : "learners"} <ArrowRight className="size-3" aria-hidden />
          </Link>
        ) : null}
      </div>
    </section>
  );
}
