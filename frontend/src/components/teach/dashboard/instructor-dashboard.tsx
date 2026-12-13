import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CircleHelp,
  Clock,
  FileCheck2,
  GraduationCap,
  MessageSquareText,
  Radio,
  Users,
} from "lucide-react";
import type {
  TeachDashboardActivityItem,
  TeachDashboardAttentionItem,
  TeachDashboardView,
} from "@/shared/api/teach-dashboard";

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

function primaryReason(item: TeachDashboardAttentionItem): {
  label: string;
  dotClass: string;
  details: string[];
} {
  const details: string[] = [];
  if (item.overdueCount > 0) details.push(`${item.overdueCount} overdue`);
  if (item.openHelpCount > 0) details.push(`${item.openHelpCount} help`);
  if (item.pendingReviews > 0) details.push(`${item.pendingReviews} ${item.pendingReviews === 1 ? "review" : "reviews"}`);
  if (item.reasons.includes("stuck-checkpoint")) details.push("stuck checkpoint");
  if (item.reasons.includes("inactive")) details.push("inactive 7d+");

  if (item.reasons.includes("overdue")) {
    return { label: "Overdue", dotClass: "bg-destructive", details: details.slice(1) };
  }
  if (item.reasons.includes("waiting-help")) {
    return { label: "Help waiting", dotClass: "bg-primary", details: details.filter((d) => !d.includes("help")) };
  }
  if (item.reasons.includes("waiting-review")) {
    return { label: "Review pending", dotClass: "bg-primary", details: details.filter((d) => !d.includes("review")) };
  }
  if (item.reasons.includes("stuck-checkpoint")) {
    return { label: "Stuck", dotClass: "bg-muted-foreground", details: details.filter((d) => d !== "stuck checkpoint") };
  }
  return { label: "Inactive", dotClass: "bg-muted-foreground/60", details: [] };
}

function ActivityIcon({ kind }: { kind: TeachDashboardActivityItem["kind"] }) {
  switch (kind) {
    case "chapter_completed":
      return <CheckCircle2 className="size-3.5 text-muted-foreground" aria-hidden />;
    case "submission":
      return <MessageSquareText className="size-3.5 text-muted-foreground" aria-hidden />;
    case "help_request":
      return <CircleHelp className="size-3.5 text-muted-foreground" aria-hidden />;
    case "capstone_check":
      return <FileCheck2 className="size-3.5 text-muted-foreground" aria-hidden />;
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

  const kpiCells = [
    {
      label: "Active learners (7d)",
      value: `${kpis.activeLearners7d} / ${kpis.totalLearners}`,
      href: "/learners",
      icon: Radio,
      flagged: false,
    },
    {
      label: "Avg completion",
      value: `${kpis.averageCompletionPercent}%`,
      href: "/courses",
      icon: BookOpen,
      flagged: false,
    },
    {
      label: "Pending reviews",
      value: String(kpis.pendingReviews),
      href: "/review",
      icon: MessageSquareText,
      flagged: kpis.pendingReviews > 0,
    },
    {
      label: "Open help",
      value: String(kpis.openHelpThreads),
      href: "/help",
      icon: CircleHelp,
      flagged: kpis.openHelpThreads > 0,
    },
    {
      label: "Overdue learners",
      value: String(kpis.overdueLearners),
      href: "/classes",
      icon: Clock,
      flagged: kpis.overdueLearners > 0,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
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
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60"
          >
            <span>Review queue</span>
            <span className="text-xs tabular-nums text-muted-foreground">{kpis.pendingReviews}</span>
          </Link>
          <Link
            href="/help"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60"
          >
            <span>Help inbox</span>
            <span className="text-xs tabular-nums text-muted-foreground">{kpis.openHelpThreads}</span>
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
        <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-3 lg:grid-cols-5">
          {kpiCells.map((cell) => {
            const Icon = cell.icon;
            return (
              <Link
                key={cell.label}
                href={cell.href}
                className="group border-b border-r border-border p-4 transition-colors last:border-r-0 hover:bg-muted/40 lg:border-b-0"
              >
                <dt className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                  <span className="flex items-center gap-1.5 truncate">
                    <Icon className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{cell.label}</span>
                  </span>
                  {cell.flagged ? (
                    <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                  ) : null}
                </dt>
                <dd className="mt-2.5 text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                  {cell.value}
                </dd>
              </Link>
            );
          })}
        </dl>
      </section>

      <div className="grid gap-8 lg:grid-cols-12">
        <section
          aria-labelledby="attention-heading"
          className="space-y-3 lg:col-span-7"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 id="attention-heading" className="text-sm font-semibold tracking-tight text-foreground">
                Needs attention
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Ranked by overdue work, unanswered questions, pending reviews, and inactivity.
              </p>
            </div>
            <Link
              href="/learners"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              All learners
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          {attentionQueue.length > 0 ? (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {attentionQueue.map((item) => {
                const status = primaryReason(item);
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="flex flex-col gap-2.5 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="truncate text-sm font-medium text-foreground">
                            {item.learnerName}
                          </span>
                          <span className="text-xs text-muted-foreground">·</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {item.courseTitle}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5 font-medium text-foreground/90">
                            <span className={`size-1.5 rounded-full ${status.dotClass}`} aria-hidden />
                            {status.label}
                          </span>
                          {status.details.length > 0 ? (
                            <span>· {status.details.join(" · ")}</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-4 text-xs text-muted-foreground">
                        <div className="w-24 space-y-1">
                          <div className="flex justify-between tabular-nums">
                            <span>Progress</span>
                            <span className="font-medium text-foreground">{item.percentComplete}%</span>
                          </div>
                          <span className="block h-1 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                            <span
                              className="block h-full rounded-full bg-primary"
                              style={{ width: `${Math.max(0, Math.min(100, item.percentComplete))}%` }}
                            />
                          </span>
                        </div>
                        <span className="w-14 text-right tabular-nums">
                          {formatRelative(item.lastActiveAt, nowMs)}
                        </span>
                        <ArrowRight className="size-3.5 text-muted-foreground/70" aria-hidden />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
              <CheckCircle2 className="size-6 text-muted-foreground" aria-hidden />
              <h3 className="mt-3 text-sm font-semibold text-foreground">All caught up</h3>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                No overdue learners, unanswered help threads, or pending reviews right now.
              </p>
            </div>
          )}
        </section>

        <div className="space-y-8 lg:col-span-5">
          <section aria-labelledby="classes-heading" className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="classes-heading" className="text-sm font-semibold tracking-tight text-foreground">
                Active classes
              </h2>
              <Link
                href="/classes"
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Manage
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>

            {classes.length > 0 ? (
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {classes.map((cls) => (
                  <li key={cls.id}>
                    <Link
                      href={cls.href}
                      className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="truncate text-sm font-medium text-foreground">
                            {cls.name}
                          </span>
                          {cls.organizationName ? (
                            <span className="truncate text-xs text-muted-foreground">
                              · {cls.organizationName}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 tabular-nums">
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
                              <span>Due {new Date(cls.nextDueAt).toLocaleDateString()}</span>
                            </>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {cls.overdueCount > 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-destructive">
                            <span className="size-1.5 rounded-full bg-destructive" aria-hidden />
                            {cls.overdueCount} overdue
                          </span>
                        ) : null}
                        <ArrowRight className="size-3.5 text-muted-foreground/70" aria-hidden />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-card p-4 text-xs text-muted-foreground">
                <GraduationCap className="size-4 shrink-0" aria-hidden />
                <span>No active classes yet. Create a class to group learners and set module due dates.</span>
              </div>
            )}
          </section>

          <section aria-labelledby="activity-heading" className="space-y-3">
            <h2 id="activity-heading" className="text-sm font-semibold tracking-tight text-foreground">
              Recent activity
            </h2>

            {recentActivity.length > 0 ? (
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {recentActivity.map((event) => (
                  <li key={event.id}>
                    <Link
                      href={event.href}
                      className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
                    >
                      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border border-border bg-muted/40">
                        <ActivityIcon kind={event.kind} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs leading-5 text-foreground">
                          <span className="font-medium">{event.learnerName}</span>{" "}
                          <span className="text-muted-foreground">{event.detail}</span>
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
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
