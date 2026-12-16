"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PartyPopper, X } from "lucide-react";
import { KUDOS_MANUAL_GAP_MINUTES, KUDOS_NOTE_MAX } from "@/shared/api/kudos";
import { fillMessageTemplate, messageTemplate } from "@/shared/lib/message-templates";
import { giveKudosAction } from "@/server/actions/kudos";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Kudos in one step: the note is optional (without one, the learner gets a warm default), and
// sending to many learners gives each their own kudos. It lands in the learner's notifications,
// their dashboard and their conversation with you, where they can reply.

export type KudosRecipient = { enrollmentId: string; name: string; courseTitle: string };

const SKIP_REASON: Record<string, string> = {
  too_soon: `already got kudos from you in the last ${KUDOS_MANUAL_GAP_MINUTES} minutes`,
  not_your_course: "in a course you do not own",
  not_found: "no longer enrolled",
  yourself: "your own enrollment",
};

export function KudosDialog({
  open,
  onOpenChange,
  recipients,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipients: KudosRecipient[];
  onSent?: (summary: string) => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const sample = recipients[0];
  const fallback = sample ? fillMessageTemplate(messageTemplate("kudos").text, { learnerName: sample.name, courseTitle: sample.courseTitle }) : "";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function send() {
    setError(null);
    startTransition(async () => {
      const result = await giveKudosAction({ enrollmentIds: recipients.map((recipient) => recipient.enrollmentId), note: note.trim() || undefined });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const reasons = [...new Set(result.skipped.map((item) => SKIP_REASON[item.reason] ?? item.reason))];
      if (result.failed.length) reasons.push(`${result.failed.length} could not be sent, try again`);
      if (result.given.length === 0) {
        setError(`No kudos sent: ${reasons.join(", ")}.`);
        return;
      }
      const who = result.given.length === 1 && recipients.length === 1 && sample ? sample.name : `${result.given.length} learners`;
      onSent?.(`Kudos sent to ${who}.${result.skipped.length + result.failed.length ? ` ${result.skipped.length + result.failed.length} not sent (${reasons.join(", ")}).` : ""}`);
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={() => onOpenChange(false)}
      aria-labelledby={titleId}
      className="fixed inset-0 z-[70] m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-0 backdrop:bg-background/70 open:flex open:items-end open:justify-center sm:open:items-center sm:open:p-4"
    >
      <div className="w-full max-w-md overflow-hidden rounded-t-2xl border border-border bg-card text-card-foreground shadow-xl sm:rounded-2xl">
        <div className="flex items-start gap-3 border-b px-5 py-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-yellow text-[#0a0f2c]">
            <PartyPopper className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-semibold">
              {recipients.length === 1 && sample ? `Kudos for ${sample.name}` : `Kudos for ${recipients.length} learners`}
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              {recipients.length === 1 && sample ? sample.courseTitle : "Each learner gets their own kudos and can reply to you."}
            </p>
          </div>
          <button type="button" onClick={() => onOpenChange(false)} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="space-y-2 px-5 py-4">
          <label className="block text-xs font-medium text-muted-foreground" htmlFor={`${titleId}-note`}>
            Add a note (optional)
          </label>
          <textarea
            id={`${titleId}-note`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={KUDOS_NOTE_MAX}
            placeholder={fallback}
            className="w-full resize-y rounded-xl border bg-background px-3 py-2.5 text-base leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/80 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 sm:text-sm"
          />
          <p className={cn("text-xs text-muted-foreground", note.length > KUDOS_NOTE_MAX - 50 && "text-amber-700 dark:text-amber-300")}>
            {note.trim() ? `${note.length} of ${KUDOS_NOTE_MAX}. {name} and {course} are filled in.` : "Leave it empty to send the message shown."}
          </p>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex items-center justify-end gap-2 border-t px-5 py-3">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={send} disabled={pending || recipients.length === 0} loading={pending} autoFocus>
            <PartyPopper aria-hidden /> {recipients.length > 1 ? `Send kudos to ${recipients.length}` : "Send kudos"}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

/** A Kudos button with its dialog, for server-rendered pages. */
export function KudosButton({ recipients, className }: { recipients: KudosRecipient[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  if (recipients.length === 0) return null;
  return (
    <>
      <Button type="button" size="sm" variant="outline" className={cn("h-9", className)} onClick={() => setOpen(true)} title={sent ?? undefined}>
        <PartyPopper aria-hidden /> {sent ? "Kudos sent" : "Kudos"}
      </Button>
      {open ? <KudosDialog open={open} onOpenChange={setOpen} recipients={recipients} onSent={setSent} /> : null}
    </>
  );
}
