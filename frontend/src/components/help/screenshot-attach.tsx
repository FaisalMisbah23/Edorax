"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent, ReactNode } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  MAX_ATTACHMENTS,
  imagesFrom,
  isAcceptedImage,
  uploadHelpAttachment,
  type UploadedAttachment,
} from "@/lib/help-attachments";

// One way to attach screenshots everywhere a message is written: paste with Ctrl+V (or Cmd+V),
// drop a file anywhere on the form, or pick one with the button. Pictures upload as soon as they
// are added, so the Send button only has to pass their ids along.

export type PendingScreenshot = {
  key: string;
  name: string;
  preview: string;
  status: "uploading" | "done" | "error";
  attachment?: UploadedAttachment;
  error?: string;
};

export type Screenshots = {
  shots: PendingScreenshot[];
  /** Ids of the uploaded pictures, ready to send with the message. */
  ids: string[];
  /** True while any picture is still uploading, so Send can wait. */
  busy: boolean;
  notice: string | null;
  add: (files: File[]) => void;
  remove: (key: string) => void;
  clear: () => void;
};

export function useScreenshots(): Screenshots {
  const [shots, setShots] = useState<PendingScreenshot[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const shotsRef = useRef<PendingScreenshot[]>([]);
  shotsRef.current = shots;

  useEffect(
    () => () => {
      for (const shot of shotsRef.current) URL.revokeObjectURL(shot.preview);
    },
    [],
  );

  const add = useCallback((files: File[]) => {
    const accepted = files.filter(isAcceptedImage);
    if (accepted.length < files.length) setNotice("Only PNG, JPEG, WebP or GIF pictures can be attached.");
    else setNotice(null);
    const room = MAX_ATTACHMENTS - shotsRef.current.length;
    if (accepted.length > room) setNotice(`You can attach up to ${MAX_ATTACHMENTS} screenshots.`);
    for (const file of accepted.slice(0, Math.max(room, 0))) {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const preview = URL.createObjectURL(file);
      const entry: PendingScreenshot = { key, name: file.name || "Screenshot", preview, status: "uploading" };
      shotsRef.current = [...shotsRef.current, entry];
      setShots(shotsRef.current);
      uploadHelpAttachment(file).then(
        (attachment) =>
          setShots((current) => current.map((s) => (s.key === key ? { ...s, status: "done", attachment } : s))),
        (error: unknown) =>
          setShots((current) =>
            current.map((s) =>
              s.key === key
                ? {
                    ...s,
                    status: "error",
                    error: error instanceof Error ? error.message : "The upload failed. Remove it and try again.",
                  }
                : s,
            ),
          ),
      );
    }
  }, []);

  const remove = useCallback((key: string) => {
    const found = shotsRef.current.find((s) => s.key === key);
    if (found) URL.revokeObjectURL(found.preview);
    shotsRef.current = shotsRef.current.filter((s) => s.key !== key);
    setShots(shotsRef.current);
    setNotice(null);
  }, []);

  const clear = useCallback(() => {
    for (const shot of shotsRef.current) URL.revokeObjectURL(shot.preview);
    shotsRef.current = [];
    setShots([]);
    setNotice(null);
  }, []);

  const ids = shots.flatMap((s) => (s.status === "done" && s.attachment ? [s.attachment.id] : []));
  const busy = shots.some((s) => s.status === "uploading");
  return { shots, ids, busy, notice, add, remove, clear };
}

/**
 * Wrap the whole form in this. Pasting a picture anywhere inside it, or dropping one on it,
 * attaches the picture. Pasting plain text still works as usual.
 */
export function ScreenshotDropZone({
  screenshots,
  children,
  className,
}: {
  screenshots: Screenshots;
  children: ReactNode;
  className?: string;
}) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    const files = imagesFrom(event.clipboardData);
    if (files.length === 0) return;
    event.preventDefault();
    screenshots.add(files);
  }
  function hasFiles(event: DragEvent<HTMLDivElement>) {
    return Array.from(event.dataTransfer?.types ?? []).includes("Files");
  }
  function onDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth.current += 1;
    setDragging(true);
  }
  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }
  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  }
  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    screenshots.add(imagesFrom(event.dataTransfer));
  }

  return (
    <div
      className={cn("relative", className)}
      onPaste={onPaste}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {children}
      {dragging ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[inherit] border-2 border-dashed border-primary bg-primary/10 text-sm font-semibold text-primary backdrop-blur-[1px]"
        >
          Drop your screenshot to attach it
        </div>
      ) : null}
    </div>
  );
}

/** A round icon button for compact typing bars. Opens the file picker; paste and drop work too. */
export function ScreenshotIconButton({ screenshots, className }: { screenshots: Screenshots; className?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={screenshots.shots.length >= MAX_ATTACHMENTS}
        aria-label="Attach a screenshot"
        title="Attach a screenshot (or paste with Ctrl+V)"
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
          className,
        )}
      >
        <ImagePlus className="size-[18px]" aria-hidden />
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose screenshots to attach"
        onChange={(event) => {
          screenshots.add(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
    </>
  );
}

/** Just the thumbnails and the problem notice, for compact typing bars. */
export function ScreenshotThumbs({ screenshots, className }: { screenshots: Screenshots; className?: string }) {
  if (screenshots.shots.length === 0 && !screenshots.notice) return null;
  return (
    <div className={cn("space-y-1.5", className)}>
      {screenshots.shots.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Attached screenshots">
          {screenshots.shots.map((shot, index) => (
            <li
              key={shot.key}
              className={cn(
                "relative size-16 overflow-hidden rounded-xl border bg-muted",
                shot.status === "error" ? "border-destructive" : "border-border",
              )}
              title={shot.status === "error" ? shot.error : undefined}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the picked file */}
              <img src={shot.preview} alt={`Screenshot ${index + 1}`} className="size-full object-cover" />
              {shot.status === "uploading" ? (
                <span className="absolute inset-0 flex items-center justify-center bg-background/60">
                  <Loader2 className="size-4 animate-spin text-primary" aria-label="Uploading" />
                </span>
              ) : null}
              {shot.status === "error" ? (
                <span className="absolute inset-0 flex items-center justify-center bg-destructive/80 px-1 text-center text-[10px] font-medium leading-tight text-destructive-foreground">
                  Failed
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => screenshots.remove(shot.key)}
                aria-label={`Remove screenshot ${index + 1}`}
                className="absolute right-0.5 top-0.5 grid size-6 place-items-center rounded-full bg-foreground/75 text-background outline-none hover:bg-foreground focus-visible:outline-2 focus-visible:outline-brand-yellow"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p role="status" aria-live="polite" className={cn("text-xs text-destructive", !screenshots.notice && "sr-only")}>
        {screenshots.notice ?? ""}
      </p>
    </div>
  );
}

/** The "Add screenshot" button, the paste hint and the thumbnails. */
export function ScreenshotTray({
  screenshots,
  className,
  hint = true,
}: {
  screenshots: Screenshots;
  className?: string;
  hint?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const full = screenshots.shots.length >= MAX_ATTACHMENTS;

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={full}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-border bg-background px-3 text-sm font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow disabled:opacity-50"
        >
          <ImagePlus className="size-4" aria-hidden />
          Add screenshot
        </button>
        {hint ? (
          <span className="text-xs text-muted-foreground">
            or paste with Ctrl+V, or drop a picture here
          </span>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose screenshots to attach"
          onChange={(event) => {
            screenshots.add(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </div>

      {screenshots.shots.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Attached screenshots">
          {screenshots.shots.map((shot, index) => (
            <li
              key={shot.key}
              className={cn(
                "relative aspect-video overflow-hidden rounded-[8px] border bg-muted",
                shot.status === "error" ? "border-destructive" : "border-border",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the picked file */}
              <img src={shot.preview} alt={`Screenshot ${index + 1}`} className="size-full object-cover" />
              {shot.status === "uploading" ? (
                <span className="absolute inset-0 flex items-center justify-center bg-background/60">
                  <Loader2 className="size-5 animate-spin text-primary" aria-label="Uploading" />
                </span>
              ) : null}
              {shot.status === "error" ? (
                <span className="absolute inset-x-0 bottom-0 bg-destructive px-1.5 py-1 text-[11px] leading-tight text-destructive-foreground">
                  {shot.error}
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => screenshots.remove(shot.key)}
                aria-label={`Remove screenshot ${index + 1}`}
                className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-foreground/75 text-background outline-none hover:bg-foreground focus-visible:outline-2 focus-visible:outline-brand-yellow"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <p role="status" aria-live="polite" className={cn("text-xs text-destructive", !screenshots.notice && "sr-only")}>
        {screenshots.notice ?? ""}
      </p>
    </div>
  );
}
