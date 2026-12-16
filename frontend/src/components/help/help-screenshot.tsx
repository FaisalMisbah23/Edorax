"use client";

import { useState } from "react";
import { ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// A screenshot sent in a conversation: shown whole (never cropped), opening full size. If the image
// cannot load, a visible link says so, so nobody misses that a screenshot was sent.

export function HelpScreenshot({ url, label, className }: { url: string; label: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className={cn("flex items-center gap-1.5 rounded-lg border border-dashed bg-background px-2.5 py-2 text-xs font-medium text-foreground hover:bg-muted/50", className)}
      >
        <ImageIcon className="size-4 shrink-0" aria-hidden /> {label} did not load here. Open it
      </a>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={`Open ${label.charAt(0).toLowerCase()}${label.slice(1)} full size`}
      className={cn("block overflow-hidden rounded-lg bg-background outline-none ring-1 ring-black/10 focus-visible:ring-2 focus-visible:ring-brand-yellow dark:ring-white/15", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a private, session-gated image */}
      <img src={url} alt={label} loading="lazy" onError={() => setFailed(true)} className="max-h-64 w-full object-contain" />
    </a>
  );
}
