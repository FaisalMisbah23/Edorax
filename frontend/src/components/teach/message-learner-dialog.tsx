"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, MessageSquare, SendHorizontal, X } from "lucide-react";
import { MESSAGE_TEMPLATES, fillMessageTemplate, type MessageTemplateKey, messageTemplate } from "@/shared/lib/message-templates";
import { sendLearnerMessagesAction } from "@/server/actions/learner-messages";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Write to one learner or many. Ready-made messages fill the box and stay editable; {name} and
// {course} are filled in for each learner when it is sent, so a message to many people still
// reads as personal. Each learner gets it privately in their conversation with you.

export type MessageRecipient = { enrollmentId: string; name: string; courseTitle: string };

const SKIP_REASON: Record<string, string> = {
  not_your_course: "in a course you do not own",
  not_found: "no longer enrolled",
  yourself: "your own enrollment",
};

export function MessageLearnerDialog({
  open,
  onOpenChange,
  recipients,
  initialTemplate,
  oneLearner = false,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Everyone the message goes to. */
  recipients: MessageRecipient[];
  initialTemplate?: MessageTemplateKey;
  /** The recipients are one learner's courses: pick one course to write in. */
  oneLearner?: boolean;
  onSent?: (summary: string) => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [body, setBody] = useState(initialTemplate ? messageTemplate(initialTemplate).text : "");
  const [picked, setPicked] = useState<string>(recipients[0]?.enrollmentId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ summary: string; threadId: string | null } | null>(null);
  const [pending, startTransition] = useTransition();

  // One person enrolled in several of your courses: write in one course's conversation.
  const singlePerson = oneLearner && recipients.length > 1;
  const targets = singlePerson ? recipients.filter((recipient) => recipient.enrollmentId === picked) : recipients;
  const sample = targets[0];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function send() {
    setError(null);
    startTransition(async () => {
      const result = await sendLearnerMessagesAction({ enrollmentIds: targets.map((target) => target.enrollmentId), body: body.trim() });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.sent.length === 0) {
        const reasons = [...new Set(result.skipped.map((item) => SKIP_REASON[item.reason] ?? item.reason))];
        if (result.failed.length) reasons.push(`${result.failed.length} could not be sent, try again`);
        setError(`Not sent: ${reasons.join(", ") || "nobody to send to"}.`);
        return;
      }
      const skipped = result.skipped.length
        ? ` ${result.skipped.length} skipped (${[...new Set(result.skipped.map((item) => SKIP_REASON[item.reason] ?? item.reason))].join(", ")}).`
        : "";
      const failed = result.failed.length ? ` ${result.failed.length} could not be sent; send again to reach them.` : "";
      const summary = result.sent.length === 1 && targets.length === 1 ? `Message sent to ${sample?.name}.` : `Message sent to ${result.sent.length} ${result.sent.length === 1 ? "learner" : "learners"}.${skipped}${failed}`;
      setDone({ summary, threadId: result.sent.length === 1 ? result.sent[0]!.threadId : null });
      onSent?.(summary);
      router.refresh();
    });
  }

  function close() {
    onOpenChange(false);
    setDone(null);
    setError(null);
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={close}
      aria-labelledby={titleId}
      className="fixed inset-0 z-[70] m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-0 backdrop:bg-background/70 open:flex open:items-end open:justify-center sm:open:items-center sm:open:p-4"
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border bg-card text-card-foreground shadow-xl sm:rounded-2xl">
        <div className="flex items-start gap-3 border-b px-5 py-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <MessageSquare className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-semibold">
              {targets.length === 1 && sample ? `Message ${sample.name}` : `Message ${targets.length} learners`}
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              {targets.length === 1 && sample ? sample.courseTitle : "Each learner gets it privately in their own conversation with you."}
            </p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {done ? (
          <div className="space-y-4 px-5 py-6">
            <p role="status" className="text-sm font-medium text-foreground">
              {done.summary}
            </p>
            <p className="text-sm text-muted-foreground">They get a notification and an email, and can reply. Replies show in your Questions inbox.</p>
            <div className="flex flex-wrap gap-2">
              {done.threadId ? (
                <Link href={`/help/${done.threadId}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                  Open the conversation <ArrowRight className="size-4" aria-hidden />
                </Link>
              ) : null}
              <Button type="button" variant="outline" size="sm" className="h-9" onClick={close}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
            {singlePerson ? (
              <label className="block text-xs font-medium text-muted-foreground">
                Course
                <select
                  value={picked}
                  onChange={(event) => setPicked(event.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring"
                >
                  {recipients.map((recipient) => (
                    <option key={recipient.enrollmentId} value={recipient.enrollmentId}>
                      {recipient.courseTitle}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <div>
              <p className="text-xs font-medium text-muted-foreground">Start from</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {MESSAGE_TEMPLATES.map((template) => (
                  <button
                    key={template.key}
                    type="button"
                    onClick={() => setBody(template.text)}
                    className={cn(
                      "inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium",
                      body === template.text ? "border-primary bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-muted/60",
                    )}
                  >
                    {template.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="sr-only">Message</span>
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                rows={6}
                maxLength={4000}
                placeholder="Write your message"
                className="w-full resize-y rounded-xl border bg-background px-3 py-2.5 text-base leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 sm:text-sm"
              />
            </label>

            {body.includes("{") && sample ? (
              <div className="rounded-xl border border-dashed bg-muted/30 px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {targets.length === 1 ? "What they will read" : `What ${sample.name} will read`}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{fillMessageTemplate(body, { learnerName: sample.name, courseTitle: sample.courseTitle })}</p>
                {targets.length > 1 ? <p className="mt-1 text-xs text-muted-foreground">{"{name}"} and {"{course}"} are filled in for each learner.</p> : null}
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        )}

        {done ? null : (
          <div className="flex items-center justify-end gap-2 border-t px-5 py-3">
            <Button type="button" variant="outline" size="sm" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={send} disabled={pending || !body.trim() || targets.length === 0} loading={pending}>
              <SendHorizontal aria-hidden /> {targets.length > 1 ? `Send to ${targets.length}` : "Send"}
            </Button>
          </div>
        )}
      </div>
    </dialog>
  );
}

/** A button that opens the dialog, for server-rendered pages. */
export function MessageLearnerButton({
  recipients,
  label = "Message",
  initialTemplate,
  oneLearner = true,
  variant = "outline",
  className,
}: {
  recipients: MessageRecipient[];
  oneLearner?: boolean;
  label?: string;
  initialTemplate?: MessageTemplateKey;
  variant?: "outline" | "default";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (recipients.length === 0) return null;
  return (
    <>
      <Button type="button" size="sm" variant={variant} className={cn("h-9", className)} onClick={() => setOpen(true)}>
        <MessageSquare aria-hidden /> {label}
      </Button>
      {open ? <MessageLearnerDialog open={open} onOpenChange={setOpen} recipients={recipients} initialTemplate={initialTemplate} oneLearner={oneLearner} /> : null}
    </>
  );
}
