import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CircleHelp,
  Clock,
  FileCheck2,
  GraduationCap,
  MessageSquareText,
  Users,
} from "lucide-react";
import type {
  TeachDashboardActivityItem,
  TeachDashboardAttentionReason,
  TeachDashboardView,
} from "@/shared/api/teach-dashboard";
import { Badge } from "@/components/ui/badge";

const REASON_META: Record<
  TeachDashboardAttentionReason,
  { label: string; tone: "danger" | "warn" | "neutral" }
> = {
  overdue: { label: "Overdue", tone: "danger" },
  "waiting-help": { label: "Help waiting", tone: "warn" },
  "waiting-review": { label: "Review pending", tone: "warn" },
  "stuck-checkpoint": { label: "Stuck checkpoint", tone: "warn" },
  inactive: { label: "Inactive 7d+", tone: "neutral" },
};

function formatRelative(iso: string | null, nowMs: number): string {
  if (!iso) return "Not started";
  const ms = new Date(iso).getTime();
  const minutes = Math.max(0, Math.round((nowMs - ms) / 60_000));
  if (minutes < 2) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function ActivityIcon({ kind }: { kind: TeachDashboardActivityItem["kind"] }) {
  switch (kind) {
    case "chapter_completed":
      return <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />;
    case "submission":
      return <MessageSquareText className="size-4 text-primary" aria-hidden />;
    case "help_request":
      return <CircleHelp className="size-4 text-amber-600" aria-hidden />;
    case "capstone_check":
      return <FileCheck2 className="size-4 text-primary" aria-hidden />;
  }
}

export function InstructorDashboard({
  view,
  nowMs,
}: {
  view: TeachDashboardView;
  nowMs: number;
}) {
  const { kpis, attentionQueue, classes, recentActivity } = view;

  const kpiCards = [
    {
      label: "Active learners (7d)",
      value: `${kpis.activeLearners7d} / ${kpis.totalLearners}`,
      href: "/learners",
      highlight: false,
    },
    {
      label: "Avg completion",
      value: `${kpis.averageCompletionPercent}%`,
      href: "/courses",
      highlight: false,
    },
    {
      label: "Pending reviews",
      value: String(kpis.pendingReviews),
      href: "/review",
      highlight: kpis.pendingReviews > 0,
    },
    {
      label: "Open help threads",
      value: String(kpis.openHelpThreads),
      href: "/help",
      highlight: kpis.openHelpThreads > 0,
    },
    {
      label: "Overdue learners",
      value: String(kpis.overdueLearners),
      href: "/classes",
      highlight: kpis.overdueLearners > 0,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
            Instructor workspace
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {kpis.totalCourses} {kpis.totalCourses === 1 ? "course" : "courses"} ({kpis.publishedCourses} published)
            {" · "}
            {kpis.activeClasses} active {kpis.activeClasses === 1 ? "class" : "classes"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/review"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60"
          >
            <MessageSquareText className="size-4 text-primary" aria-hidden />
            Review queue
            {kpis.pendingReviews > 0 ? (
              <span className="ml-0.5 rounded bg-primary px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
                {kpis.pendingReviews}
              </span>
            ) : null}
          </Link>
          <Link
            href="/help"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60"
          >
            <CircleHelp className="size-4 text-primary" aria-hidden />
            Help inbox
            {kpis.openHelpThreads > 0 ? (
              <span className="ml-0.5 rounded bg-primary px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
                {kpis.openHelpThreads}
              </span>
            ) : null}
          </Link>
          <Link
            href="/courses"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <BookOpen className="size-4" aria-hidden />
            My courses
          </Link>
        </div>
      </header>

      <section aria-label="Key metrics">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {kpiCards.map((card) => (
            <Link
              key={card.label}
              href={card.href}
              className={`block rounded-xl border bg-card p-4 transition-colors hover:border-primary/50 ${
                card.highlight ? "border-amber-500/60" : "border-border"
              }`}
            >
              <dt className="text-xs font-medium text-muted-foreground">{card.label}</dt>
              <dd className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                {card.value}
              </dd>
            </Link>
          ))}
        </dl>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <section
          aria-labelledby="attention-heading"
          className="space-y-3 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 id="attention-heading" className="text-base font-semibold tracking-tight text-foreground">
                Needs attention now
              </h2>
              <p className="text-xs text-muted-foreground">
                Prioritized by overdue deadlines, unanswered questions, pending reviews, and inactivity.
              </p>
            </div>
            <Link
              href="/learners"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              All learners
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          {attentionQueue.length > 0 ? (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {attentionQueue.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="flex flex-col gap-2.5 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {item.learnerName}
                        </span>
                        <span className="text-xs text-muted-foreground">·</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {item.courseTitle}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.reasons.map((reason) => {
                          const meta = REASON_META[reason];
                          const toneClass =
                            meta.tone === "danger"
                              ? "border-destructive/40 bg-destructive/10 text-destructive"
                              : meta.tone === "warn"
                                ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                : "border-border bg-muted text-muted-foreground";
                          return (
                            <span
                              key={reason}
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${toneClass}`}
                            >
                              {meta.label}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4 text-xs text-muted-foreground">
                      <div className="w-24 space-y-1">
                        <div className="flex justify-between tabular-nums">
                          <span>Progress</span>
                          <span className="font-medium text-foreground">{item.percentComplete}%</span>
                        </div>
                        <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{ width: `${Math.max(0, Math.min(100, item.percentComplete))}%` }}
                          />
                        </span>
                      </div>
                      <span className="w-16 text-right tabular-nums">
                        {formatRelative(item.lastActiveAt, nowMs)}
                      </span>
                      <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
              <CheckCircle2 className="size-8 text-emerald-600" aria-hidden />
              <h3 className="mt-3 text-sm font-semibold text-foreground">All caught up</h3>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                No overdue learners, unanswered help threads, or pending reviews right now.
              </p>
            </div>
          )}
        </section>

        <div className="space-y-6 lg:col-span-5">
          <section aria-labelledby="classes-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="classes-heading" className="text-base font-semibold tracking-tight text-foreground">
                Active classes
              </h2>
              <Link
                href="/classes"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                Manage classes
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>

            {classes.length > 0 ? (
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {classes.map((cls) => (
                  <li key={cls.id}>
                    <Link
                      href={cls.href}
                      className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-foreground">
                            {cls.name}
                          </span>
                          {cls.organizationName ? (
                            <Badge variant="outline" className="text-[10px]">
                              {cls.organizationName}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Users className="size-3" aria-hidden />
                            {cls.memberCount}
                          </span>
                          <span>·</span>
                          <span>
                            {cls.courseCount} {cls.courseCount === 1 ? "course" : "courses"}
                          </span>
                          {cls.nextDueAt ? (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="size-3" aria-hidden />
                                Due {new Date(cls.nextDueAt).toLocaleDateString()}
                              </span>
                            </>
                          ) : null}
                        </p>
                      </div>
                      {cls.overdueCount > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium tabular-nums text-destructive">
                          <AlertTriangle className="size-3" aria-hidden />
                          {cls.overdueCount} overdue
                        </span>
                      ) : (
                        <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-card p-4 text-xs text-muted-foreground">
                <GraduationCap className="size-5 shrink-0" aria-hidden />
                <span>No active classes yet. Create a class to group learners and set module due dates.</span>
              </div>
            )}
          </section>

          <section aria-labelledby="activity-heading" className="space-y-3">
            <h2 id="activity-heading" className="text-base font-semibold tracking-tight text-foreground">
              Recent learner activity
            </h2>

            {recentActivity.length > 0 ? (
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {recentActivity.map((event) => (
                  <li key={event.id}>
                    <Link
                      href={event.href}
                      className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
                    >
                      <span className="mt-0.5 shrink-0">
                        <ActivityIcon kind={event.kind} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-foreground">
                          <span className="font-medium">{event.learnerName}</span>{" "}
                          <span className="text-muted-foreground">{event.detail}</span>
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {event.courseTitle}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {formatRelative(event.occurredAt, nowMs)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-card p-4 text-xs text-muted-foreground">
                No recent learner activity yet.
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
