"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BellRing, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, MessageSquare, MessageSquareText, PartyPopper, Users } from "lucide-react";
import type { MenteeListPage, MenteeListPerson, MenteeRosterItem } from "@/shared/api/teach";
import { nudgeManyAction, nudgeMenteeAction } from "@/server/actions/nudge-mentee";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { LearnerTrackBadges } from "@/components/teach/learner-track-badges";
import { RepairEnrollmentProgressButton } from "@/components/teach/repair-enrollment-progress-button";
import { MessageLearnerDialog, type MessageRecipient } from "@/components/teach/message-learner-dialog";
import { KudosDialog } from "@/components/teach/kudos-dialog";
import { formatStudyAmount } from "@/lib/format-study-duration";
import { cn } from "@/lib/utils";
import { listHref, type ListParams } from "./list-href";

// One page of learners from the server: one row per person, their matching courses under them,
// the buttons to act on the row, and a selection for bulk actions across pages.

const NUDGE_QUIET_MS = 24 * 60 * 60 * 1000;
const NUDGE_BATCH = 300;

function nudgedRecently(item: MenteeRosterItem, now: number) {
  return item.lastNudgedAt != null && now - new Date(item.lastNudgedAt).getTime() < NUDGE_QUIET_MS;
}

type PersonState = { label: string; className: string };

function personState(person: MenteeListPerson): PersonState {
  if (person.pendingReviews + person.openHelpRequests > 0) return { label: "Waiting on you", className: "bg-amber-500/15 text-amber-800 dark:text-amber-200" };
  if (person.enrollments.every((row) => row.progressState === "completed")) return { label: "Completed", className: "bg-primary/10 text-primary" };
  if (person.enrollments.every((row) => row.progressState === "not-started")) return { label: "Not started", className: "bg-muted text-muted-foreground" };
  if (person.enrollments.some((row) => row.attention.some((flag) => flag.kind === "inactive"))) return { label: "Gone quiet", className: "bg-destructive/10 text-destructive" };
  return { label: "Active", className: "bg-ok-soft text-ok" };
}

function Bar({ percent }: { percent: number }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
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
  // Names and courses for selected rows; rows picked on other pages are only known by id.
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
    <section aria-label="Learners" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <label className="inline-flex items-center gap-2">
          <Checkbox
            checked={allOnPage}
            onCheckedChange={(checked) => toggleIds(pageIds, Boolean(checked))}
            aria-label="Select everyone on this page"
            disabled={pageIds.length === 0}
          />
          {list.total === 0 ? "No learners match" : `Showing ${from} to ${to} of ${list.total} ${list.total === 1 ? "learner" : "learners"}`}
        </label>
        {selected.size > 0 && selected.size < list.matchingEnrollmentIds.length ? (
          <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => toggleIds(list.matchingEnrollmentIds, true)}>
            Select all {list.matchingEnrollmentIds.length} matching {list.matchingEnrollmentIds.length === 1 ? "enrollment" : "enrollments"}
            {list.matchingTruncated ? " (the first 2000)" : ""}
          </button>
        ) : null}
      </div>

      {notice ? (
        <p role="status" className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-foreground">
          {notice}
        </p>
      ) : null}

      {list.people.length ? (
        <ul className="space-y-2">
          {list.people.map((person) => {
            const ids = person.enrollments.map((row) => row.id);
            const checked = ids.every((id) => selected.has(id));
            const isOpen = open.has(person.userId) || person.enrollments.length === 1;
            const state = personState(person);
            const first = person.enrollments[0]!;
            return (
              <li key={person.userId} className={cn("overflow-hidden rounded-xl border bg-card", state.label === "Waiting on you" && "border-amber-400/60", checked && "ring-2 ring-primary/40")}>
                <div className="flex gap-3 p-3 sm:p-4">
                  <div className="pt-2.5">
                    <Checkbox checked={checked} onCheckedChange={(on) => toggleIds(ids, Boolean(on))} aria-label={`Select ${person.name}`} />
                  </div>
                  <Avatar size="lg" className="hidden sm:flex">
                    <AvatarImage src={person.image ?? undefined} alt="" />
                    <AvatarFallback>{person.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={showCourse ? `/learners/${encodeURIComponent(person.userId)}` : first.evaluationHref} className="truncate text-sm font-semibold text-foreground hover:underline">
                            {person.name}
                          </Link>
                          <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", state.className)}>{state.label}</span>
                        </div>
                        <p className="truncate text-xs text-muted-foreground">{person.email ?? "No email"}</p>
                      </div>
                      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:w-[26rem] lg:shrink-0">
                        <Metric label="Done" value={`${person.averagePercent}%`} />
                        <Metric label="Chapters" value={String(person.chaptersCompleted)} />
                        <Metric label="Study" value={formatStudyAmount(person.studySeconds)} />
                        <Metric label="Last active" value={person.lastActiveLabel} />
                      </dl>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {person.pendingReviews > 0 ? (
                        <Link href={`/review?learnerId=${encodeURIComponent(person.userId)}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                          <MessageSquareText className="size-4" aria-hidden /> Check {person.pendingReviews} {person.pendingReviews === 1 ? "answer" : "answers"}
                        </Link>
                      ) : null}
                      {person.openHelpRequests > 0 ? (
                        <Link href={`/help?learnerId=${encodeURIComponent(person.userId)}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                          <CircleHelp className="size-4" aria-hidden /> Answer {person.openHelpRequests} {person.openHelpRequests === 1 ? "question" : "questions"}
                        </Link>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setComposer({ recipients: person.enrollments.map((row) => recipientOf(row, fallbackCourse)), oneLearner: true })}
                      >
                        <MessageSquare aria-hidden /> Message
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const latest = [...person.enrollments].sort((a, b) => (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? ""))[0]!;
                          setKudos({ recipients: [recipientOf(latest, fallbackCourse)], bulk: false });
                        }}
                      >
                        <PartyPopper aria-hidden /> Kudos
                      </Button>
                      <NudgeButton item={person.enrollments.find((row) => row.attention.some((flag) => flag.kind === "inactive")) ?? first} now={now} onDone={setNotice} />
                      {person.enrollments.length > 1 ? (
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpen((current) => {
                            const next = new Set(current);
                            if (next.has(person.userId)) next.delete(person.userId);
                            else next.add(person.userId);
                            return next;
                          })}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted/50"
                        >
                          {person.enrollments.length} courses <ChevronDown className={cn("size-3.5 transition-transform", isOpen && "rotate-180")} aria-hidden />
                        </button>
                      ) : null}
                      {person.otherCourses > 0 ? <span className="text-xs text-muted-foreground">+{person.otherCourses} more not shown by these filters</span> : null}
                    </div>
                  </div>
                </div>

                {isOpen ? (
                  <ul className="divide-y border-t bg-background/60">
                    {person.enrollments.map((row) => (
                      <EnrollmentRow key={row.id} row={row} showCourse={showCourse} canNudge={person.enrollments.length > 1} now={now} onNotice={setNotice} />
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-col items-center rounded-2xl border border-dashed p-10 text-center">
          <Users className="size-7 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">No learners match these filters</p>
          <p className="mt-1 text-sm text-muted-foreground">Change the search or a filter, or clear them.</p>
        </div>
      )}

      <Pagination basePath={basePath} params={params} page={list.query.page} totalPages={list.totalPages} />

      {selected.size > 0 ? (
        <div className="sticky bottom-3 z-20 rounded-xl border bg-card p-3 shadow-lg" role="region" aria-label="Bulk actions">
          {confirmNudge ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-foreground">
                Email a study reminder for {selected.size} {selected.size === 1 ? "enrollment" : "enrollments"}? Anyone nudged in the last day is skipped.
              </p>
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={nudgeSelected} disabled={pending} loading={pending}>
                  <BellRing aria-hidden /> Yes, nudge
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setConfirmNudge(false)} disabled={pending}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium text-foreground">
                {selected.size} selected
                {selected.size > pageIds.filter((id) => selected.has(id)).length ? <span className="font-normal text-muted-foreground"> (some on other pages)</span> : null}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={messageSelected}>
                  <MessageSquare aria-hidden /> Message
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={kudosSelected}>
                  <PartyPopper aria-hidden /> Kudos
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setConfirmNudge(true)}>
                  <BellRing aria-hidden /> Nudge
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                  Clear
                </Button>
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

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted/40 px-2 py-1.5">
      <dt className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="truncate font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

function EnrollmentRow({ row, showCourse, canNudge, now, onNotice }: { row: MenteeRosterItem; showCourse: boolean; canNudge: boolean; now: number; onNotice: (message: string) => void }) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:pl-12">
      <div className="min-w-0 flex-1">
        {showCourse && row.course ? <p className="truncate text-sm font-medium text-foreground">{row.course.title}</p> : null}
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {row.currentChapter ? `Now on: ${row.currentChapter}` : "Has not opened a chapter"} · {row.lastActiveLabel}
        </p>
        <LearnerTrackBadges track={row.track} className="mt-1" />
        {row.attention.length ? (
          <p className="mt-1 flex flex-wrap gap-x-2 text-xs font-medium text-amber-700 dark:text-amber-300">
            {row.attention.map((flag) => (
              <span key={flag.kind}>{flag.label}</span>
            ))}
          </p>
        ) : null}
      </div>
      <div className="w-full sm:w-44">
        <p className="mb-1 text-xs text-muted-foreground">
          {Math.round(row.percentComplete)}% · {row.chaptersCompleted}/{row.chapterCount} chapters
        </p>
        <Bar percent={row.percentComplete} />
      </div>
      <div className="flex shrink-0 gap-2">
        {canNudge ? <NudgeButton item={row} now={now} onDone={onNotice} /> : null}
        <Link href={row.evaluationHref} className="inline-flex h-8 items-center gap-1 rounded-lg border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted/50">
          Evaluate <ArrowRight className="size-3.5" aria-hidden />
        </Link>
        <details className="relative">
          <summary className="inline-flex h-8 cursor-pointer list-none items-center rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground">More</summary>
          <div className="absolute right-0 z-10 mt-1 flex w-56 flex-col gap-1 rounded-xl border bg-popover p-2 shadow-md">
            <RepairEnrollmentProgressButton enrollmentId={row.id} />
          </div>
        </details>
      </div>
    </li>
  );
}

function NudgeButton({ item, now, onDone }: { item: MenteeRosterItem; now: number; onDone: (message: string) => void }) {
  const router = useRouter();
  const [sentNow, setSentNow] = useState(false);
  const [pending, startTransition] = useTransition();
  const recently = sentNow || nudgedRecently(item, now);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending || recently || !item.email}
      title={recently ? "Already nudged in the last day" : `Email a reminder about ${item.course?.title ?? "this course"}`}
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
      <BellRing aria-hidden /> {recently ? "Nudged" : "Nudge"}
    </Button>
  );
}

function Pagination({ basePath, params, page, totalPages }: { basePath: string; params: ListParams; page: number; totalPages: number }) {
  if (totalPages <= 1) return null;
  const pages = [...new Set([1, page - 1, page, page + 1, totalPages])].filter((value) => value >= 1 && value <= totalPages).sort((a, b) => a - b);
  const linkClass = "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border bg-background px-2.5 text-sm font-medium text-foreground hover:bg-muted/50";
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
      {page > 1 ? (
        <Link href={listHref(basePath, params, { page: page - 1 })} className={linkClass} aria-label="Previous page">
          <ChevronLeft className="size-4" aria-hidden />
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
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </nav>
  );
}
