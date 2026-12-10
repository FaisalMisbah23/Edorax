"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, PartyPopper } from "lucide-react";
import type { LearnerKudosView } from "@/shared/api/kudos";
import { apiFetch } from "@/lib/api-client";
import { celebrate } from "@/lib/celebrate";
import { cn } from "@/lib/utils";

// Kudos on the learner's home page: the newest few, from their instructor or for a milestone,
// each with a way to reply. New kudos play the same small celebration as achievements, once.

const SHOWN = 3;

function when(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function LearnerKudosCard({ kudos }: { kudos: LearnerKudosView | null | undefined }) {
  const cardRef = useRef<HTMLElement>(null);
  const unseen = kudos?.unseen ?? 0;

  useEffect(() => {
    if (!unseen) return;
    const timer = window.setTimeout(() => {
      if (cardRef.current) celebrate("small", cardRef.current);
      // Seen once shown; the celebration does not repeat on the next visit.
      apiFetch("/api/v1/learner/kudos/seen", { method: "POST" }).catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [unseen]);

  if (!kudos || kudos.items.length === 0) return null;
  const items = kudos.items.slice(0, SHOWN);

  return (
    <section ref={cardRef} aria-labelledby="kudos-heading" className="rounded-2xl border border-brand-yellow/60 bg-brand-yellow/10 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-yellow text-[#0a0f2c]">
            <PartyPopper className="size-5" aria-hidden />
          </span>
          <div>
            <h2 id="kudos-heading" className="text-base font-semibold text-foreground">
              {unseen ? `You got ${unseen} new ${unseen === 1 ? "kudos" : "kudos"}` : "Your kudos"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {kudos.total} {kudos.total === 1 ? "kudos" : "kudos"} so far. Reply to say thanks or ask what is next.
            </p>
          </div>
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.id} className={cn("rounded-xl border bg-card p-3", !item.seenAt && "border-brand-yellow")}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{item.title}</span>
              <span aria-hidden>·</span>
              <time dateTime={item.createdAt}>{when(item.createdAt)}</time>
              {item.course ? (
                <>
                  <span aria-hidden>·</span>
                  <span>{item.course.title}</span>
                </>
              ) : null}
            </div>
            <p className="mt-1 line-clamp-3 text-sm leading-6 text-foreground">{item.body}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {item.source === "MANUAL" ? `From ${item.senderName ?? "your instructor"}` : item.threadId ? "For a milestone, on behalf of your instructor" : "From Edorax, for a milestone"}
              </span>
              {item.threadId ? (
                <Link href={`/my-questions?question=${encodeURIComponent(item.threadId)}`} className="inline-flex h-8 items-center gap-1 rounded-lg border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted/50">
                  Reply <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
