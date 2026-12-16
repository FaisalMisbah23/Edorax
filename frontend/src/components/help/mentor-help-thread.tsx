"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckCircle2, Loader2, Phone } from "lucide-react";
import { replyToHelpThread, resolveHelpThread } from "@/server/actions/help";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { HelpNoteTimeline } from "./help-note-timeline";
import type { HelpMessageView } from "@/shared/api/help";
import { helpUiCopy as copy } from "@/shared/lib/help-ui-copy";

export function MentorHelpThread({
  threadId,
  status,
  messages,
  mentorId,
  menteeName,
}: {
  threadId: string;
  status: "OPEN" | "RESOLVED";
  messages: HelpMessageView[];
  mentorId: string;
  menteeName: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isOpen = status === "OPEN";

  function sendReply() {
    setError(null);
    startTransition(async () => {
      const result = await replyToHelpThread({ threadId, body });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setBody("");
      router.refresh();
    });
  }

  function markResolved() {
    setError(null);
    startTransition(async () => {
      const result = await resolveHelpThread({ threadId });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_240px]">
      <div className="min-w-0 space-y-6">
        <section>
          <h2 className="text-sm font-semibold text-foreground">{copy.mentorThreadTitle}</h2>
          <div className="mt-4 rounded-xl border border-border bg-card p-5">
            <HelpNoteTimeline messages={messages} viewerId={mentorId} />
          </div>
        </section>

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        {isOpen ? (
          <section className="rounded-xl border border-border bg-card p-5">
            <label htmlFor="mentor-reply" className="text-sm font-semibold text-foreground">
              Write a reply
            </label>
            <p className="mt-1 text-xs text-muted-foreground">
              {copy.mentorComposerHint}
            </p>
            <Textarea
              id="mentor-reply"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={5}
              className="mt-3 min-h-[120px] border-border text-[15px] leading-relaxed"
              placeholder="Point them to the step, concept, or file to check…"
              disabled={pending}
            />
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 rounded-lg border-border"
                disabled={pending}
                onClick={markResolved}
              >
                {pending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <CheckCircle2 className="size-4 text-ok" aria-hidden />
                )}
                Mark resolved
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-9 rounded-lg bg-primary px-5 text-primary-foreground hover:bg-primary/90"
                disabled={pending || body.trim().length < 1}
                loading={pending}
                onClick={sendReply}
              >
                {pending ? "Sending…" : "Send reply"}
              </Button>
            </div>
          </section>
        ) : (
          <p className="rounded-xl border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            {copy.resolvedMentorSide}
          </p>
        )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-8 lg:self-start">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Mentee</p>
          <p className="mt-1 text-sm font-semibold text-foreground">{menteeName}</p>
        </div>
        <div className="rounded-xl border border-dashed border-border bg-muted/50 p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Phone className="size-4 text-muted-foreground" aria-hidden />
            Meet with mentee
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Live call and screen share will live here — for now, use written replies above.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled
            className="mt-3 h-9 w-full rounded-lg border-border text-muted-foreground"
          >
            Start call (coming soon)
          </Button>
        </div>
      </aside>
    </div>
  );
}
