"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BellRing,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  MessageSquare,
  MessageSquareText,
  MoreHorizontal,
  PartyPopper,
  Users,
} from "lucide-react";
import type { MenteeListPage, MenteeListPerson, MenteeRosterItem } from "@/shared/api/teach";
import { nudgeManyAction, nudgeMenteeAction } from "@/server/actions/nudge-mentee";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { RepairEnrollmentProgressButton } from "@/components/teach/repair-enrollment-progress-button";
import { MessageLearnerDialog, type MessageRecipient } from "@/components/teach/message-learner-dialog";
import { KudosDialog } from "@/components/teach/kudos-dialog";
import { formatStudyAmount } from "@/lib/format-study-duration";
import { cn } from "@/lib/utils";
import { listHref, type ListParams } from "./list-href";

// Linear/Stripe-inspired learner ledger: exact fixed-track columns, inline SVG progress rings,
// segmented study-effort bars, and quiet icon-only row actions so learner data breathes.

const NUDGE_QUIET_MS = 24 * 60 * 60 * 1000;
const NUDGE_BATCH = 300;

// Exact shared grid template so column headers and row cells align to the pixel.
const ROW_GRID =
  "grid-cols-1 lg:grid-cols-[20px_minmax(0,1fr)_184px_164px_124px]";

const iconBtnClass =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted/70 hover:text-foreground disabled:pointer-events-none disabled:opacity-35 outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

const bulkBtnClass =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 disabled:pointer-events-none disabled:opacity-45 outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

function nudgedRecently(item: MenteeRosterItem, now: number) {
  return item.lastNudgedAt != null && now - new Date(item.lastNudgedAt).getTime() < NUDGE_QUIET_MS;
}

type PersonState = { label: string; dotClass: string; textClass: string; barClass: string };

function personState(person: MenteeListPerson): PersonState {
  if (person.pendingReviews + person.openHelpRequests > 0) {
    return { label: "Waiting", dotClass: "bg-amber-500", textClass: "text-amber-700 dark:text-amber-300", barClass: "bg-amber-500" };
  }
  if (person.enrollments.every((row) => row.progressState === "completed")) {
    return { label: "Completed", dotClass: "bg-primary", textClass: "text-primary", barClass: "bg-primary" };
  }
  if (person.enrollments.every((row) => row.progressState === "not-started")) {
    return { label: "Not started", dotClass: "bg-muted-foreground/45", textClass: "text-muted-foreground", barClass: "bg-muted-foreground/35" };
  }
  if (person.enrollments.some((row) => row.attention.some((flag) => flag.kind === "inactive"))) {
    return { label: "Quiet 7d+", dotClass: "bg-destructive", textClass: "text-destructive", barClass: "bg-destructive" };
  }
  return { label: "Active", dotClass: "bg-ok", textClass: "text-ok", barClass: "bg-primary" };
}

/** Five-block study signal: immediately shows 0 vs light vs strong effort without faking a 100% goal. */
function StudySignal({ seconds, maxSeconds }: { seconds: number; maxSeconds: number }) {
  const filled =
    seconds <= 0
      ? 0
      : Math.max(1, Math.min(5, Math.round((seconds / Math.max(1800, maxSeconds)) * 5)));
  return (
    <span className="inline-flex items-end gap-0.5" aria-hidden>
      {[1, 2, 3, 4, 5].map((level) => (
        <span
          key={level}
          className={cn(
            "w-1.5 rounded-xs",
            level <= filled ? "bg-ok" : "bg-muted",
          )}
          style={{ height: `${6 + level * 2}px` }}
        />
      ))}
    </span>
  );
}

export function LearnerList({
  list,
  basePath,
  params,
  now,
  showCourse,
  fallbackCourse = "your course",
}: {
  list: MenteeListPage;
  basePath: string;
  params: ListParams;
  now: number;
  /** Name each row's course (the all-courses list). */
  showCourse: boolean;
  /** The course title for rows that do not carry one (a single course's page). */
  fallbackCourse?: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmNudge, setConfirmNudge] = useState(false);
  const [composer, setComposer] = useState<{ recipients: MessageRecipient[]; oneLearner: boolean } | null>(null);
  const [kudos, setKudos] = useState<{ recipients: MessageRecipient[]; bulk: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const pageIds = useMemo(() => list.people.flatMap((person) => person.enrollments.map((row) => row.id)), [list.people]);
  const maxStudySeconds = useMemo(
    () => Math.max(1800, ...list.people.map((person) => person.studySeconds)),
    [list.people],
  );

  const known = useMemo(() => {
    const map = new Map<string, MessageRecipient>();
    for (const person of list.people) for (const row of person.enrollments) map.set(row.id, recipientOf(row, fallbackCourse));
    return map;
  }, [list.people, fallbackCourse]);

  function messageSelected() {
    const recipients = [...selected].map((id) => known.get(id) ?? { enrollmentId: id, name: "a learner", courseTitle: "your course" });
    setComposer({ recipients, oneLearner: false });
  }

  function kudosSelected() {
    const recipients = [...selected].map((id) => known.get(id) ?? { enrollmentId: id, name: "a learner", courseTitle: "your course" });
    setKudos({ recipients, bulk: true });
  }
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));

  function toggleIds(ids: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function nudgeSelected() {
    const ids = [...selected];
    startTransition(async () => {
      let sent = 0;
      let skipped = 0;
      let failed = 0;
      for (let start = 0; start < ids.length; start += NUDGE_BATCH) {
        const result = await nudgeManyAction({ enrollmentIds: ids.slice(start, start + NUDGE_BATCH) });
        if (!result.ok) {
          setNotice(result.error);
          setConfirmNudge(false);
          return;
        }
        sent += result.sent;
        skipped += result.skipped;
        failed += result.failed;
      }
      setConfirmNudge(false);
      setNotice(`Nudged ${sent}.${skipped ? ` ${skipped} were nudged in the last day or have no email, so they were skipped.` : ""}${failed ? ` ${failed} failed.` : ""}`);
      setSelected(new Set());
      router.refresh();
    });
  }

  const from = list.total === 0 ? 0 : (list.query.page - 1) * list.query.pageSize + 1;
  const to = Math.min(list.total, list.query.page * list.query.pageSize);

  return (
    <section aria-label="Learners" className="space-y-2.5">
      {notice ? (
        <p role="status" className="rounded-lg border bg-card px-3 py-2 text-xs font-medium text-foreground">
          {notice}
        </p>
      ) : null}

      {list.people.length ? (
        <div className="overflow-hidden rounded-2xl border bg-card">
          {/* Exact aligned table header with embedded select-all checkbox */}
          <div className={cn("hidden items-center gap-4 border-b bg-background/70 px-4 py-2.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground lg:grid", ROW_GRID)}>
            <div className="flex items-center">
              <Checkbox
                checked={allOnPage}
                onCheckedChange={(checked) => toggleIds(pageIds, Boolean(checked))}
                aria-label="Select everyone on this page"
                disabled={pageIds.length === 0}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Learner ({from}–{to} of {list.total})</span>
              {selected.size > 0 && selected.size < list.matchingEnrollmentIds.length ? (
                <button
                  type="button"
                  className="normal-case font-medium text-primary hover:underline"
                  onClick={() => toggleIds(list.matchingEnrollmentIds, true)}
                >
                  Select all {list.matchingEnrollmentIds.length}
                </button>
              ) : null}
            </div>
            <span>Progress</span>
            <span>Study &amp; activity</span>
            <span className="text-right">Actions</span>
          </div>

          <ul className="divide-y divide-border">
            {list.people.map((person) => {
              const ids = person.enrollments.map((row) => row.id);
              const checked = ids.every((id) => selected.has(id));
              const multiCourse = person.enrollments.length > 1;
              const isOpen = multiCourse && open.has(person.userId);
              const state = personState(person);
              const first = person.enrollments[0]!;
              const primaryHref = showCourse ? `/learners/${encodeURIComponent(person.userId)}` : first.evaluationHref;
              const nudgeTarget = person.enrollments.find((row) => row.attention.some((flag) => flag.kind === "inactive")) ?? first;
              const totalChapters = person.enrollments.reduce((sum, row) => sum + row.chapterCount, 0);
              const attentionLabels = [...new Set(person.enrollments.flatMap((row) => row.attention.map((flag) => flag.label)))];

              return (
                <li
                  key={person.userId}
                  className={cn(
                    "group transition-colors hover:bg-background/75",
                    checked && "bg-secondary/35 hover:bg-secondary/45",
                  )}
                >
                  <div className={cn("grid items-center gap-3 px-4 py-3 lg:gap-4", ROW_GRID)}>
                    {/* 0. Selection checkbox */}
                    <div className="hidden items-center lg:flex">
                      <Checkbox checked={checked} onCheckedChange={(on) => toggleIds(ids, Boolean(on))} aria-label={`Select ${person.name}`} />
                    </div>

                    {/* 1. Learner identity & current location */}
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex items-center lg:hidden">
                        <Checkbox checked={checked} onCheckedChange={(on) => toggleIds(ids, Boolean(on))} aria-label={`Select ${person.name}`} />
                      </div>
                      <Avatar size="default" className="hidden sm:flex">
                        <AvatarImage src={person.image ?? undefined} alt="" />
                        <AvatarFallback className="text-xs font-medium">{person.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Link
                            href={primaryHref}
                            className="truncate text-sm font-semibold text-foreground hover:text-primary hover:underline"
                          >
                            {person.name}
                          </Link>
                          <span className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium", state.textClass)}>
                            <span className={cn("size-1.5 rounded-full", state.dotClass)} aria-hidden />
                            {state.label}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {multiCourse
                            ? `${person.enrollments.length} courses · ${person.email ?? "No email"}`
                            : showCourse && first.course
                              ? `${first.course.title}${first.currentChapter ? ` · ${first.currentChapter}` : ""}`
                              : first.currentChapter
                                ? `Now on: ${first.currentChapter}`
                                : person.email ?? "Not started"}
                        </p>
                        {attentionLabels.length > 0 ? (
                          <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            {attentionLabels.map((label) => (
                              <span key={label}>{label}</span>
                            ))}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {/* 2. Progress bar + percentage + chapters */}
                    <div className="pl-8 lg:pl-0">
                      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-semibold tabular-nums text-foreground">{person.averagePercent}%</span>
                        <span className="tabular-nums text-muted-foreground">
                          {person.chaptersCompleted}/{totalChapters} chapters
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                        <div
                          className={cn("h-full rounded-full", state.barClass)}
                          style={{ width: `${Math.max(0, Math.min(100, person.averagePercent))}%` }}
                        />
                      </div>
                    </div>

                    {/* 3. Study effort signal + recency */}
                    <div className="flex items-center gap-2.5 pl-8 lg:pl-0">
                      <StudySignal seconds={person.studySeconds} maxSeconds={maxStudySeconds} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold tabular-nums text-foreground">
                          {formatStudyAmount(person.studySeconds)}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">{person.lastActiveLabel}</p>
                      </div>
                    </div>

                    {/* 4. Quiet icon actions + direct open chevron */}
                    <div className="flex items-center justify-end gap-0.5 pl-8 lg:pl-0">
                      {person.pendingReviews > 0 ? (
                        <Link
                          href={`/review?learnerId=${encodeURIComponent(person.userId)}`}
                          title={`${person.pendingReviews} pending review(s)`}
                          className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                        >
                          <MessageSquareText className="size-3.5" aria-hidden />
                          {person.pendingReviews}
                        </Link>
                      ) : null}
                      {person.openHelpRequests > 0 ? (
                        <Link
                          href={`/help?learnerId=${encodeURIComponent(person.userId)}`}
                          title={`${person.openHelpRequests} open help thread(s)`}
                          className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                        >
                          <CircleHelp className="size-3.5" aria-hidden />
                          {person.openHelpRequests}
                        </Link>
                      ) : null}

                      <button
                        type="button"
                        title={`Message ${person.name}`}
                        aria-label={`Message ${person.name}`}
                        onClick={() => setComposer({ recipients: person.enrollments.map((row) => recipientOf(row, fallbackCourse)), oneLearner: true })}
                        className={iconBtnClass}
                      >
                        <MessageSquare className="size-4" aria-hidden />
                      </button>

                      <NudgeIconButton item={nudgeTarget} now={now} onDone={setNotice} />

                      {multiCourse ? (
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          title="Show courses"
                          aria-label={`Show ${person.enrollments.length} courses`}
                          onClick={() =>
                            setOpen((current) => {
                              const next = new Set(current);
                              if (next.has(person.userId)) next.delete(person.userId);
                              else next.add(person.userId);
                              return next;
                            })
                          }
                          className={iconBtnClass}
                        >
                          <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} aria-hidden />
                        </button>
                      ) : (
                        <details className="relative">
                          <summary
                            aria-label={`More actions for ${person.name}`}
                            title="More actions"
                            className={cn(iconBtnClass, "cursor-pointer list-none")}
                          >
                            <MoreHorizontal className="size-4" aria-hidden />
                          </summary>
                          <div className="absolute right-0 z-10 mt-1 flex w-52 flex-col gap-1 rounded-xl border bg-popover p-1.5 shadow-sm">
                            <button
                              type="button"
                              onClick={() => setKudos({ recipients: [recipientOf(first, fallbackCourse)], bulk: false })}
                              className="inline-flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-foreground hover:bg-muted/60"
                            >
                              <PartyPopper className="size-3.5 text-muted-foreground" aria-hidden />
                              Send kudos
                            </button>
                            <Link
                              href={first.evaluationHref}
                              className="inline-flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-xs font-medium text-foreground hover:bg-muted/60"
                            >
                              <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                              Course evaluation
                            </Link>
                            <RepairEnrollmentProgressButton enrollmentId={first.id} />
                          </div>
                        </details>
                      )}

                      <Link
                        href={primaryHref}
                        title={`Open ${person.name}`}
                        aria-label={`Open ${person.name}`}
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors group-hover:text-primary hover:bg-secondary/70"
                      >
                        <ChevronRight className="size-4" aria-hidden />
                      </Link>
                    </div>
                  </div>

                  {/* Multi-course breakdown (only rendered when expanded) */}
                  {isOpen ? (
                    <ul className="divide-y border-t bg-background/60">
                      {person.enrollments.map((row) => (
                        <EnrollmentRow key={row.id} row={row} showCourse={showCourse} canNudge now={now} onNotice={setNotice} />
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card/50 p-10 text-center">
          <Users className="size-7 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">No learners match these filters</p>
          <p className="mt-1 text-sm text-muted-foreground">Change the search or tab, or reset filters.</p>
        </div>
      )}

      <Pagination basePath={basePath} params={params} page={list.query.page} totalPages={list.totalPages} />

      {selected.size > 0 ? (
        <div className="sticky bottom-3 z-20 rounded-xl border bg-card p-3 shadow-md" role="region" aria-label="Bulk actions">
          {confirmNudge ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-foreground">
                Email a study reminder for {selected.size} {selected.size === 1 ? "enrollment" : "enrollments"}? Anyone nudged in the last day is skipped.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={nudgeSelected}
                  disabled={pending}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  <BellRing className="size-3.5" aria-hidden /> {pending ? "Sending..." : "Yes, nudge"}
                </button>
                <button type="button" onClick={() => setConfirmNudge(false)} disabled={pending} className={bulkBtnClass}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-medium text-foreground">
                {selected.size} selected
                {selected.size > pageIds.filter((id) => selected.has(id)).length ? <span className="font-normal text-muted-foreground"> (some on other pages)</span> : null}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={messageSelected}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <MessageSquare className="size-3.5" aria-hidden /> Message
                </button>
                <button type="button" onClick={kudosSelected} className={bulkBtnClass}>
                  <PartyPopper className="size-3.5" aria-hidden /> Kudos
                </button>
                <button type="button" onClick={() => setConfirmNudge(true)} className={bulkBtnClass}>
                  <BellRing className="size-3.5" aria-hidden /> Nudge
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="inline-flex h-8 items-center px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}
      {kudos ? (
        <KudosDialog
          open
          onOpenChange={(value) => {
            if (!value) setKudos(null);
          }}
          recipients={kudos.recipients}
          onSent={(summary) => {
            setNotice(summary);
            if (kudos.bulk) setSelected(new Set());
          }}
        />
      ) : null}
      {composer ? (
        <MessageLearnerDialog
          open
          onOpenChange={(value) => {
            if (!value) setComposer(null);
          }}
          recipients={composer.recipients}
          oneLearner={composer.oneLearner}
          onSent={(summary) => {
            setNotice(summary);
            if (!composer.oneLearner) setSelected(new Set());
          }}
        />
      ) : null}
    </section>
  );
}

function recipientOf(row: MenteeRosterItem, fallbackCourse: string): MessageRecipient {
  return { enrollmentId: row.id, name: row.name, courseTitle: row.course?.title ?? fallbackCourse };
}

function EnrollmentRow({ row, showCourse, canNudge, now, onNotice }: { row: MenteeRosterItem; showCourse: boolean; canNudge: boolean; now: number; onNotice: (message: string) => void }) {
  return (
    <li className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:gap-4 sm:pl-14">
      <div className="min-w-0 flex-1">
        {showCourse && row.course ? <p className="truncate text-xs font-semibold text-foreground">{row.course.title}</p> : null}
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {row.currentChapter ? `Now on: ${row.currentChapter}` : "Not started"} · {row.lastActiveLabel}
        </p>
      </div>
      <div className="w-full sm:w-44">
        <div className="mb-1 flex justify-between text-[11px] tabular-nums text-muted-foreground">
          <span className="font-medium text-foreground">{Math.round(row.percentComplete)}%</span>
          <span>{row.chaptersCompleted}/{row.chapterCount} ch</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, row.percentComplete))}%` }} />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {canNudge ? <NudgeIconButton item={row} now={now} onDone={onNotice} /> : null}
        <Link href={row.evaluationHref} className={bulkBtnClass}>
          Evaluate <ArrowRight className="size-3" aria-hidden />
        </Link>
      </div>
    </li>
  );
}

function NudgeIconButton({ item, now, onDone }: { item: MenteeRosterItem; now: number; onDone: (message: string) => void }) {
  const router = useRouter();
  const [sentNow, setSentNow] = useState(false);
  const [pending, startTransition] = useTransition();
  const recently = sentNow || nudgedRecently(item, now);
  return (
    <button
      type="button"
      disabled={pending || recently || !item.email}
      title={recently ? "Already nudged in the last day" : `Nudge ${item.name} about ${item.course?.title ?? "this course"}`}
      aria-label={recently ? "Already nudged" : `Nudge ${item.name}`}
      className={iconBtnClass}
      onClick={() =>
        startTransition(async () => {
          const result = await nudgeMenteeAction({ enrollmentId: item.id });
          if (!result.ok) onDone(result.error);
          else {
            setSentNow(true);
            onDone(`Nudge emailed to ${item.name}.`);
            router.refresh();
          }
        })
      }
    >
      <BellRing className="size-4" aria-hidden />
    </button>
  );
}

function Pagination({ basePath, params, page, totalPages }: { basePath: string; params: ListParams; page: number; totalPages: number }) {
  if (totalPages <= 1) return null;
  const pages = [...new Set([1, page - 1, page, page + 1, totalPages])].filter((value) => value >= 1 && value <= totalPages).sort((a, b) => a - b);
  const linkClass = "inline-flex h-8 min-w-8 items-center justify-center rounded-lg border bg-background px-2 text-xs font-medium text-foreground hover:bg-muted/50";
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
      {page > 1 ? (
        <Link href={listHref(basePath, params, { page: page - 1 })} className={linkClass} aria-label="Previous page">
          <ChevronLeft className="size-3.5" aria-hidden />
        </Link>
      ) : null}
      {pages.map((value, index) => (
        <span key={value} className="flex items-center gap-1.5">
          {index > 0 && value - pages[index - 1]! > 1 ? <span className="px-1 text-muted-foreground">…</span> : null}
          <Link
            href={listHref(basePath, params, { page: value })}
            aria-current={value === page ? "page" : undefined}
            className={cn(linkClass, value === page && "border-primary bg-primary text-primary-foreground hover:bg-primary/90")}
          >
            {value}
          </Link>
        </span>
      ))}
      {page < totalPages ? (
        <Link href={listHref(basePath, params, { page: page + 1 })} className={linkClass} aria-label="Next page">
          <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      ) : null}
    </nav>
  );
}
