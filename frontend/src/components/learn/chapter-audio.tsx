"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowDownToLine, Download, Headphones, Pause, Play } from "lucide-react";
import { NARRATION_SPEEDS, formatClock, formatListenMinutes, formatMegabytes, formatSpeed, resumePosition } from "@/lib/narration-format";
import { followScrollTarget, narratorOffset, readFollowBlocks, type FollowBlock } from "@/lib/narration-follow";
import { useBrowserStorage } from "@/lib/use-browser-storage";
import { cn } from "@/lib/utils";

type Status = "idle" | "loading" | "playing" | "paused" | "error";

function readSaved(key: string): number {
  try {
    return Number(window.localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function writeSaved(key: string, seconds: number) {
  try {
    window.localStorage.setItem(key, String(Math.floor(seconds)));
  } catch {
    // Remembering where you stopped is a convenience; the player works without it.
  }
}

const FOLLOW_KEY = "buildment:narration-follow";
/** Keys that scroll the page: pressing one while the page follows the voice means the reader took over. */
const SCROLL_KEYS = new Set(["PageUp", "PageDown", "Home", "End", " ", "ArrowUp", "ArrowDown"]);

/**
 * Listen-along audio for a chapter. Nothing is downloaded until the learner presses play,
 * so reading on a slow or metered connection costs nothing extra.
 *
 * Once the full card scrolls out of view, a small headphones button stays pinned in the space left of the text (the
 * bottom-left corner on a narrow screen). Pressing it opens the controls, so pause and resume never need a scroll back up. While the audio plays the page follows the voice. The
 * position is an estimate (see `narration-follow.ts`), so the learner can switch following off, and
 * scrolling by hand pauses it until they press play, seek, or press Follow again.
 */
export function ChapterAudio({
  src,
  minutes,
  bytes,
  title,
  className,
  scrollRef,
  articleRef,
}: {
  src: string;
  minutes: number;
  bytes: number;
  title: string;
  className?: string;
  /** The element that scrolls the chapter. */
  scrollRef: RefObject<HTMLElement | null>;
  /** The chapter text the voice reads. */
  articleRef: RefObject<HTMLElement | null>;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const lastSaved = useRef(0);
  const retried = useRef(false);
  const statusRef = useRef<Status>("idle");
  const [status, setStatusState] = useState<Status>("idle");
  const [speed, setSpeed] = useState(1);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [cardVisible, setCardVisible] = useState(true);
  const [followStored, setFollowStored] = useBrowserStorage(FOLLOW_KEY, "1");
  // The reader scrolled by hand while the audio played: stop following until they ask for it again.
  const [detached, setDetachedState] = useState(false);
  const card = useRef<HTMLElement>(null);
  const pinned = useRef<HTMLDivElement>(null);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const blocks = useRef<FollowBlock[] | null>(null);
  const followingRef = useRef(true);
  const storageKey = `buildment:narration:${src}`;
  const wantsFollow = followStored !== "0";
  const following = wantsFollow && !detached;
  // Room kept clear at the top of the reading area when the page follows the voice.
  const inset = 24;

  // The ref lets the media event handlers see the current status without waiting for a re-render.
  function setStatus(next: Status) {
    statusRef.current = next;
    setStatusState(next);
  }

  useEffect(() => {
    const element = audio.current;
    if (element) element.playbackRate = speed;
  }, [speed]);

  function setDetached(next: boolean) {
    followingRef.current = wantsFollow && !next;
    setDetachedState(next);
  }

  useEffect(() => {
    followingRef.current = wantsFollow && !detached;
  }, [wantsFollow, detached]);

  // The pinned player shows while the full card is out of view.
  useEffect(() => {
    const element = card.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setCardVisible(entry.isIntersecting), { root: scrollRef.current });
    observer.observe(element);
    return () => observer.disconnect();
  }, [scrollRef]);

  // Where the pinned button goes. Wide screens leave empty space left of the text: it sits there, centred, near the top.
  // Narrow screens have none, so it goes to the bottom-left corner instead of covering the text.
  useEffect(() => {
    const scroller = scrollRef.current;
    const article = articleRef.current;
    if (!scroller || !article) return;
    const place = () => {
      const area = scroller.getBoundingClientRect();
      const gap = article.getBoundingClientRect().left - area.left;
      const next =
        gap >= 72
          ? { left: Math.round(area.left + (gap - 48) / 2), top: Math.round(area.top + 12) }
          : { left: Math.round(area.left + 12), bottom: Math.round(window.innerHeight - area.bottom + 16) };
      setAnchor((now) => (now && now.left === next.left && now.top === next.top && now.bottom === next.bottom ? now : next));
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(scroller);
    observer?.observe(article);
    window.addEventListener("resize", place);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [scrollRef, articleRef]);

  // The pinned options close on Escape or a press outside them.
  useEffect(() => {
    if (!pinnedOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !pinned.current?.contains(event.target)) setPinnedOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPinnedOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pinnedOpen]);

  // Block positions are measured once and again when the chapter changes size (images, opened blocks, a resize).
  useEffect(() => {
    const article = articleRef.current;
    if (!article) return;
    const forget = () => {
      blocks.current = null;
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(forget);
    observer?.observe(article);
    window.addEventListener("resize", forget);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", forget);
    };
  }, [articleRef]);

  // Scrolling by hand (wheel, touch, a scroll key, dragging the scrollbar) while the audio plays takes the page back.
  // The page's own scroll events are not used: the follow code scrolls too, so they cannot tell who moved it.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const detach = () => {
      if (!followingRef.current) return;
      if (statusRef.current === "playing" || statusRef.current === "loading") setDetached(true);
    };
    const onKey = (event: KeyboardEvent) => {
      if (!SCROLL_KEYS.has(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && target !== document.body && target.closest("input, textarea, select, button, a, [contenteditable]")) return;
      detach();
    };
    const onPointerDown = (event: PointerEvent) => {
      // A press on the scroller itself, to the right of its content, is a press on the scrollbar.
      if (event.target === scroller && event.offsetX > scroller.clientWidth) detach();
    };
    scroller.addEventListener("wheel", detach, { passive: true });
    scroller.addEventListener("touchmove", detach, { passive: true });
    scroller.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      scroller.removeEventListener("wheel", detach);
      scroller.removeEventListener("touchmove", detach);
      scroller.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
    // setDetached only touches refs and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRef]);

  /** Moves the page to the part being read, when it has left the comfort band (or always, with `force`). */
  function followVoice(now: number, total: number, force = false) {
    const scroller = scrollRef.current;
    const article = articleRef.current;
    if (!scroller || !article || !(total > 0)) return;
    if (!force && !followingRef.current) return;
    blocks.current ??= readFollowBlocks(article, scroller);
    const offset = narratorOffset(blocks.current, now / total);
    if (offset === null) return;
    const next = followScrollTarget({
      offset,
      scrollTop: scroller.scrollTop,
      viewport: scroller.clientHeight,
      scrollHeight: scroller.scrollHeight,
      inset,
      force,
    });
    if (next === null) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({ top: next, behavior: calm ? "auto" : "smooth" });
  }

  function toggleFollow() {
    if (following) {
      setFollowStored("0");
      return;
    }
    setFollowStored("1");
    followingRef.current = true;
    setDetached(false);
    const element = audio.current;
    if (element) followVoice(element.currentTime, element.duration, true);
  }

  /**
   * A browser does not ask for a file again after it failed (a 401, a reset connection, a dropped network):
   * play() on that element does nothing until load() is called. So a retry always calls load() first.
   */
  function startPlaying(element: HTMLAudioElement) {
    if (element.error) element.load();
    setStatus("loading");
    element.playbackRate = speed;
    void element.play().catch(() => setStatus("error"));
  }

  function handleError(element: HTMLAudioElement) {
    // One quiet automatic retry covers a request that failed once and would work a moment later.
    if (!retried.current && (statusRef.current === "loading" || statusRef.current === "playing")) {
      retried.current = true;
      setStatus("loading");
      window.setTimeout(() => startPlaying(element), 800);
      return;
    }
    setStatus("error");
  }

  function toggle() {
    const element = audio.current;
    if (!element) return;
    if (status === "playing" || status === "loading") {
      element.pause();
      return;
    }
    retried.current = false;
    // Pressing play hands the page back to the voice, even after the reader scrolled away.
    if (detached) setDetached(false);
    startPlaying(element);
  }

  /** Sets the speed the browser actually accepts, so the drop-down never shows a speed that is not playing. */
  function changeSpeed(requested: number) {
    const element = audio.current;
    if (element) {
      try {
        element.playbackRate = requested;
      } catch {
        // A browser that refuses a very fast rate keeps its current one.
      }
      setSpeed(element.playbackRate);
      return;
    }
    setSpeed(requested);
  }

  function seek(value: number) {
    const element = audio.current;
    if (!element || !duration) return;
    element.currentTime = value;
    setTime(value);
    // Seeking is a request to be taken to that part of the chapter.
    if (wantsFollow) {
      setDetached(false);
      followingRef.current = true;
      followVoice(value, duration, true);
    }
  }

  const label = status === "playing" ? "Pause" : status === "loading" ? "Loading" : "Play";
  const speedControl = (
    <select
      value={speed}
      onChange={(event) => changeSpeed(Number(event.target.value))}
      aria-label="Playback speed"
      className="min-h-11 shrink-0 cursor-pointer rounded-md border-2 border-foreground bg-card px-3 text-[15px] font-bold tabular-nums text-foreground outline-none hover:bg-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow"
    >
      {NARRATION_SPEEDS.map((option) => (
        <option key={option} value={option}>
          {formatSpeed(option)}
        </option>
      ))}
    </select>
  );
  const showPinned = !cardVisible && status !== "idle";
  const followLabel = following ? "Following the voice. Press to stop." : "Follow the voice";

  return (
    <>
    {/* Fixed, placed from the reading area's edges: in the empty space left of the text, or the bottom-left corner when the screen is too narrow to have any. */}
    {showPinned && anchor ? (
        <div
          ref={pinned}
          style={{ left: anchor.left, top: anchor.top, bottom: anchor.bottom }}
          className={cn("fixed z-30", anchor.bottom !== undefined && "flex flex-col-reverse")}
        >
          <button
            type="button"
            onClick={() => setPinnedOpen((open) => !open)}
            aria-expanded={pinnedOpen}
            aria-label="Audio controls"
            title="Audio controls"
            className="relative flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow"
          >
            <Headphones className="size-6" aria-hidden />
            {/* What the audio is doing, so the button tells you without opening it. */}
            <span className="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full border-2 border-primary bg-card text-primary" aria-hidden>
              {status === "playing" ? <Pause className="size-2.5 fill-current" /> : <Play className="size-2.5 translate-x-px fill-current" />}
            </span>
          </button>
          {pinnedOpen ? (
            <div role="region" aria-label="Chapter audio controls" className="my-2 w-[min(20rem,calc(100vw-2rem))] rounded-lg border border-border bg-card p-3 text-card-foreground">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={toggle}
                  aria-label={`${label}: ${title}`}
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow"
                >
                  {status === "playing" ? <Pause className="size-5" aria-hidden /> : <Play className="size-5 translate-x-px" aria-hidden />}
                </button>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">Listen to this chapter</p>
                  <p className="truncate text-xs tabular-nums text-muted-foreground">
                    {status === "error" ? "Audio did not load. Press play." : status === "loading" ? "Loading..." : `${formatClock(time)} of ${formatClock(duration)}`}
                  </p>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={1}
                value={Math.min(time, duration || 1)}
                disabled={!duration}
                onChange={(event) => seek(Number(event.target.value))}
                aria-label="Audio position"
                className={cn("mt-3 h-6 w-full cursor-pointer accent-primary", !duration && "opacity-40")}
              />
              <div className="mt-3 flex gap-3">
                {speedControl}
                <FollowButton following={following} label={followLabel} onClick={toggleFollow} className="flex-1" />
              </div>
            </div>
          ) : null}
        </div>
    ) : null}
    <section
      ref={card}
      id="listen"
      aria-label="Listen to this chapter"
      className={cn("scroll-mt-24 rounded-lg border border-border bg-card p-4 text-card-foreground sm:p-5", className)}
    >
      <audio
        ref={audio}
        data-narration=""
        src={src}
        preload="none"
        onLoadedMetadata={(event) => {
          const element = event.currentTarget;
          setDuration(element.duration);
          const start = resumePosition(readSaved(storageKey), element.duration);
          if (start > 0) {
            element.currentTime = start;
            setTime(start);
          }
        }}
        onPlaying={() => {
          retried.current = false;
          setStatus("playing");
        }}
        // A failed file also fires "pause"; keep showing the error instead of hiding it.
        onPause={() => {
          if (statusRef.current !== "error") setStatus("paused");
        }}
        onWaiting={() => setStatus("loading")}
        onError={(event) => handleError(event.currentTarget)}
        onEnded={() => {
          setStatus("paused");
          writeSaved(storageKey, 0);
        }}
        onTimeUpdate={(event) => {
          const now = event.currentTarget.currentTime;
          setTime(now);
          followVoice(now, event.currentTarget.duration);
          if (Math.abs(now - lastSaved.current) >= 5) {
            lastSaved.current = now;
            writeSaved(storageKey, now);
          }
        }}
      />
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={toggle}
          aria-label={`${label}: ${title}`}
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow"
        >
          {status === "playing" ? <Pause className="size-6" aria-hidden /> : <Play className="size-6 translate-x-px" aria-hidden />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold text-foreground">Listen to this chapter</p>
          <p className="mt-0.5 text-sm text-muted-foreground" aria-live="polite">
            {status === "error"
              ? "The audio did not load. Check your connection and press play to try again."
              : status === "loading"
                ? "Loading the audio..."
                : duration > 0
                  ? `${formatClock(time)} of ${formatClock(duration)}`
                  : `${formatListenMinutes(minutes)}. Nothing downloads until you press play.`}
          </p>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3 text-sm text-muted-foreground">
        <span className="w-10 tabular-nums">{formatClock(time)}</span>
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={1}
          value={Math.min(time, duration || 1)}
          disabled={!duration}
          onChange={(event) => seek(Number(event.target.value))}
          aria-label="Audio position"
          className={cn("h-6 min-w-0 flex-1 cursor-pointer accent-primary", !duration && "opacity-40")}
        />
        <span className="w-10 text-right tabular-nums">{duration > 0 ? formatClock(duration) : "--:--"}</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        {speedControl}
        <FollowButton following={following} label={followLabel} onClick={toggleFollow} />
        <a
          href={src}
          download
          className="inline-flex min-h-11 basis-full items-center sm:basis-0 sm:flex-1 justify-center gap-2 rounded-md border-2 border-foreground px-3 text-[15px] font-bold text-foreground outline-none hover:bg-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow"
        >
          <Download className="size-5" aria-hidden />
          Save for offline, {formatMegabytes(bytes)}
        </a>
      </div>
    </section>
    </>
  );
}

/** Switch for following the voice. Filled while the page is following, outlined while it is not. */
function FollowButton({ following, label, onClick, className }: { following: boolean; label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={following}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border-2 border-foreground px-3 text-[15px] font-bold outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow",
        following ? "bg-foreground text-background hover:bg-foreground/90" : "bg-card text-foreground hover:bg-muted",
        className,
      )}
    >
      <ArrowDownToLine className="size-5" aria-hidden />
      <span>Follow</span>
    </button>
  );
}
