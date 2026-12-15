"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  Check,
  ExternalLink,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  PlaySquare,
  RotateCcw,
  RotateCw,
  Subtitles,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { resolveVideoEmbed } from "../../shared/lib/video-embed";

// MDX embed for videos: `<Video src="https://…" caption="…" />` or `<VideoBlock ... />`.
// Direct video files render a custom cinema player; YouTube/Vimeo/Loom/Wistia URLs render a
// privacy-friendly iframe. Any other host is refused outright — the reader's
// component allowlist exists so mentor content can't embed arbitrary pages
// (docs/09-security.mdx), so no raw-iframe fallback here either.

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const SPEED_STORAGE_KEY = "buildment:video-speed";
const IDLE_HIDE_MS = 2400;

function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const hrs = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function isVttUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return /\.vtt(\?|$)/i.test(new URL(url).pathname);
  } catch {
    return /\.vtt(\?|$)/i.test(url);
  }
}

function readStorageNumber(key: string): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStorageNumber(key: string, value: number) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Remembering speed/position is a convenience; the player works without storage.
  }
}

const emptySubscribe = () => () => {};

function usePipSupported(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled),
    () => false
  );
}

type SkipFeedback = { direction: "back" | "forward"; delta: number; seq: number } | null;

function NativeVideoPlayer({
  src,
  title,
  transcriptUrl,
}: {
  src: string;
  title?: string;
  transcriptUrl?: string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackBarRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const skipTimerRef = useRef<number | null>(null);
  const lastSavedRef = useRef(0);
  const hasRestoredRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [scrubbing, setScrubbing] = useState(false);
  const [hoverTime, setHoverTime] = useState<{ ratio: number; seconds: number } | null>(null);
  const [skipFeedback, setSkipFeedback] = useState<SkipFeedback>(null);
  const [resumedFrom, setResumedFrom] = useState<number | null>(null);

  const pipSupported = usePipSupported();
  const hasVttCaptions = isVttUrl(transcriptUrl);
  const posKey = `buildment:video-pos:${src}`;

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHideControls = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, IDLE_HIDE_MS);
  }, [clearHideTimer]);

  const revealControls = useCallback(
    (autoHide: boolean) => {
      setControlsVisible(true);
      if (autoHide) {
        scheduleHideControls();
      } else {
        clearHideTimer();
      }
    },
    [clearHideTimer, scheduleHideControls]
  );

  useEffect(() => {
    const onFullscreenChange = () => {
      setFullscreen(document.fullscreenElement === stageRef.current);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      clearHideTimer();
      if (skipTimerRef.current !== null) window.clearTimeout(skipTimerRef.current);
    };
  }, [clearHideTimer]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !hasVttCaptions) return;
    const syncTracks = () => {
      for (let i = 0; i < video.textTracks.length; i++) {
        const track = video.textTracks[i];
        if (track) track.mode = captionsOn ? "showing" : "hidden";
      }
    };
    syncTracks();
    video.textTracks.addEventListener?.("addtrack", syncTracks);
    return () => {
      video.textTracks.removeEventListener?.("addtrack", syncTracks);
    };
  }, [captionsOn, hasVttCaptions]);

  // Reads the length, restores the saved speed and position once, and applies the caption setting.
  const applyMetadata = useCallback(
    (video: HTMLVideoElement) => {
      const total = video.duration;
      if (Number.isFinite(total) && total > 0) {
        setDuration(total);
      }
      if (!hasRestoredRef.current) {
        hasRestoredRef.current = true;
        const savedSpeed = readStorageNumber(SPEED_STORAGE_KEY);
        if (savedSpeed && PLAYBACK_SPEEDS.includes(savedSpeed as (typeof PLAYBACK_SPEEDS)[number])) {
          video.playbackRate = savedSpeed;
          setSpeed(savedSpeed);
        }
        const savedPos = readStorageNumber(posKey);
        if (savedPos && savedPos > 3 && Number.isFinite(total) && savedPos < total - 5) {
          video.currentTime = savedPos;
          setCurrentTime(savedPos);
          setResumedFrom(savedPos);
        }
      }
      if (hasVttCaptions) {
        for (let i = 0; i < video.textTracks.length; i++) {
          const track = video.textTracks[i];
          if (track) track.mode = captionsOn ? "showing" : "hidden";
        }
      }
    },
    [captionsOn, hasVttCaptions, posKey]
  );

  // The browser can load the metadata before React attaches onLoadedMetadata (a cached file, or a
  // fast connection while the page hydrates). Then the event is never seen and the time read
  // "0:19 / --:--". If the metadata is already there on mount, apply it now.
  useEffect(() => {
    const video = videoRef.current;
    if (video && video.readyState >= HTMLMediaElement.HAVE_METADATA) applyMetadata(video);
    // Run once on mount; later changes arrive through onLoadedMetadata and onDurationChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flashSkip = useCallback((direction: "back" | "forward", delta: number) => {
    if (skipTimerRef.current !== null) window.clearTimeout(skipTimerRef.current);
    setSkipFeedback((prev) => ({ direction, delta, seq: (prev?.seq ?? 0) + 1 }));
    skipTimerRef.current = window.setTimeout(() => {
      setSkipFeedback(null);
    }, 600);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setSpeedMenuOpen(false);
    if (video.paused || video.ended) {
      if (video.error) {
        video.load();
      }
      setLoadError(false);
      setHasStarted(true);
      setResumedFrom(null);
      video.playbackRate = speed;
      void video.play().catch(() => {
        setLoadError(true);
        setBuffering(false);
      });
    } else {
      video.pause();
    }
  }, [speed]);

  const seekTo = useCallback(
    (targetSeconds: number) => {
      const video = videoRef.current;
      if (!video || !duration) return;
      const clamped = Math.max(0, Math.min(duration, targetSeconds));
      video.currentTime = clamped;
      setCurrentTime(clamped);
      writeStorageNumber(posKey, Math.floor(clamped));
      lastSavedRef.current = clamped;
    },
    [duration, posKey]
  );

  const skipBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !duration) return;
      seekTo(video.currentTime + delta);
      flashSkip(delta < 0 ? "back" : "forward", Math.abs(delta));
      revealControls(playing);
    },
    [duration, flashSkip, playing, revealControls, seekTo]
  );

  const changeVolume = useCallback((nextVolume: number) => {
    const video = videoRef.current;
    const clamped = Math.max(0, Math.min(1, nextVolume));
    setVolume(clamped);
    setMuted(clamped === 0);
    if (video) {
      video.volume = clamped;
      video.muted = clamped === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (muted || volume === 0) {
      const restored = volume > 0 ? volume : 0.8;
      video.muted = false;
      video.volume = restored;
      setMuted(false);
      setVolume(restored);
    } else {
      video.muted = true;
      setMuted(true);
    }
  }, [muted, volume]);

  const changeSpeed = useCallback((nextSpeed: number) => {
    const video = videoRef.current;
    if (video) {
      try {
        video.playbackRate = nextSpeed;
      } catch {
        // Keep current rate if browser rejects it.
      }
      setSpeed(video.playbackRate);
      writeStorageNumber(SPEED_STORAGE_KEY, video.playbackRate);
    } else {
      setSpeed(nextSpeed);
      writeStorageNumber(SPEED_STORAGE_KEY, nextSpeed);
    }
    setSpeedMenuOpen(false);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement === stage) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (stage.requestFullscreen) {
      void stage.requestFullscreen().catch(() => undefined);
    }
  }, []);

  const togglePip = useCallback(() => {
    const video = videoRef.current;
    if (!video || !pipSupported) return;
    if (document.pictureInPictureElement === video) {
      void document.exitPictureInPicture().catch(() => undefined);
    } else if (video.requestPictureInPicture) {
      void video.requestPictureInPicture().catch(() => undefined);
    }
  }, [pipSupported]);

  function pointerToTime(clientX: number): { ratio: number; seconds: number } | null {
    const bar = trackBarRef.current;
    if (!bar || !duration) return null;
    const rect = bar.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return { ratio, seconds: ratio * duration };
  }

  function handleTimelinePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.stopPropagation();
    const pos = pointerToTime(event.clientX);
    if (!pos) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setScrubbing(true);
    setHoverTime(pos);
    seekTo(pos.seconds);
  }

  function handleTimelinePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const pos = pointerToTime(event.clientX);
    if (!pos) return;
    setHoverTime(pos);
    if (scrubbing) {
      seekTo(pos.seconds);
    }
  }

  function handleTimelinePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (!scrubbing) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setScrubbing(false);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
      return;
    }
    switch (event.key.toLowerCase()) {
      case " ":
      case "k":
        event.preventDefault();
        togglePlay();
        break;
      case "arrowleft":
        event.preventDefault();
        skipBy(-5);
        break;
      case "arrowright":
        event.preventDefault();
        skipBy(5);
        break;
      case "j":
        event.preventDefault();
        skipBy(-10);
        break;
      case "l":
        event.preventDefault();
        skipBy(10);
        break;
      case "m":
        event.preventDefault();
        toggleMute();
        break;
      case "f":
        event.preventDefault();
        toggleFullscreen();
        break;
      case "c":
        if (hasVttCaptions) {
          event.preventDefault();
          setCaptionsOn((on) => !on);
        }
        break;
      case "arrowup":
        event.preventDefault();
        changeVolume((muted ? 0 : volume) + 0.1);
        break;
      case "arrowdown":
        event.preventDefault();
        changeVolume((muted ? 0 : volume) - 0.1);
        break;
      case "escape":
        if (speedMenuOpen) {
          event.preventDefault();
          setSpeedMenuOpen(false);
        }
        break;
    }
  }

  const playedPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPercent = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;
  const showControls = !playing || controlsVisible || speedMenuOpen || scrubbing || loadError;
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      ref={stageRef}
      tabIndex={0}
      role="region"
      aria-label={title ? `Video player: ${title}` : "Video player"}
      onKeyDown={handleKeyDown}
      onMouseMove={() => revealControls(playing)}
      onMouseLeave={() => {
        setHoverTime(null);
        if (playing && !speedMenuOpen && !scrubbing) {
          clearHideTimer();
          setControlsVisible(false);
        }
      }}
      className={cn(
        "edorax-video-stage group/stage relative aspect-video w-full select-none overflow-hidden bg-[#070b20] outline-none",
        "focus-visible:ring-2 focus-visible:ring-brand-yellow focus-visible:ring-inset",
        !showControls && playing && "cursor-none"
      )}
    >
      <video
        ref={videoRef}
        src={src}
        playsInline
        preload="metadata"
        crossOrigin={hasVttCaptions ? "anonymous" : undefined}
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onLoadedMetadata={(event) => applyMetadata(event.currentTarget)}
        onDurationChange={(event) => {
          const total = event.currentTarget.duration;
          if (Number.isFinite(total) && total > 0) setDuration(total);
        }}
        onPlay={() => {
          setPlaying(true);
          setHasStarted(true);
          setLoadError(false);
          scheduleHideControls();
        }}
        onPlaying={() => {
          setBuffering(false);
          setPlaying(true);
        }}
        onPause={() => {
          setPlaying(false);
          setBuffering(false);
          revealControls(false);
        }}
        onWaiting={() => setBuffering(true)}
        onCanPlay={() => setBuffering(false)}
        onEnded={() => {
          setPlaying(false);
          setBuffering(false);
          writeStorageNumber(posKey, 0);
          revealControls(false);
        }}
        onError={() => {
          setPlaying(false);
          setBuffering(false);
          setLoadError(true);
          revealControls(false);
        }}
        onTimeUpdate={(event) => {
          const now = event.currentTarget.currentTime;
          setCurrentTime(now);
          if (Math.abs(now - lastSavedRef.current) >= 4) {
            lastSavedRef.current = now;
            writeStorageNumber(posKey, Math.floor(now));
          }
        }}
        onProgress={(event) => {
          const video = event.currentTarget;
          if (video.buffered.length > 0) {
            setBufferedEnd(video.buffered.end(video.buffered.length - 1));
          }
        }}
        onVolumeChange={(event) => {
          setMuted(event.currentTarget.muted);
          setVolume(event.currentTarget.volume);
        }}
        className="block size-full cursor-pointer object-contain"
      >
        {hasVttCaptions ? (
          <track kind="captions" srcLang="en" label="English" default src={transcriptUrl} />
        ) : null}
      </video>

      {/* Subtle top title pill when idle or paused */}
      {title && (!playing || controlsVisible) && !loadError ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-3 bg-gradient-to-b from-[#070b20]/80 via-[#070b20]/35 to-transparent px-4 pt-3.5 pb-8 transition-opacity duration-200 sm:px-5",
            showControls ? "opacity-100" : "opacity-0"
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex size-2 shrink-0 rounded-full bg-[#ffc933]" aria-hidden />
            <p className="truncate text-xs font-semibold tracking-tight text-white/95 sm:text-sm">
              {title}
            </p>
          </div>
          {duration > 0 && !hasStarted ? (
            <span className="shrink-0 rounded bg-[#0a0f2c]/85 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-white/90 ring-1 ring-white/15">
              {formatVideoTime(duration)}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Skip feedback indicator */}
      {skipFeedback ? (
        <div
          key={skipFeedback.seq}
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-[#0a0f2c]/85 px-3.5 py-2 font-mono text-xs font-semibold tabular-nums text-white ring-1 ring-white/15",
            skipFeedback.direction === "back" ? "left-[18%]" : "right-[18%]"
          )}
        >
          {skipFeedback.direction === "back" ? `-${skipFeedback.delta}s` : `+${skipFeedback.delta}s`}
        </div>
      ) : null}

      {/* Center play button when paused/idle */}
      {!playing && !buffering && !loadError ? (
        <button
          type="button"
          onClick={togglePlay}
          aria-label={hasStarted ? "Resume video" : title ? `Play ${title}` : "Play video"}
          className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#070b20]/25 transition-colors hover:bg-[#070b20]/15 focus-visible:outline-none"
        >
          <span className="flex size-16 items-center justify-center rounded-full border-2 border-white/25 bg-[#2434e0] text-white shadow-lg transition-transform duration-150 group-hover/stage:scale-105 hover:bg-[#1d2cc7] sm:size-[4.5rem]">
            <Play className="size-7 translate-x-0.5 fill-current sm:size-8" aria-hidden />
          </span>
          {!hasStarted && resumedFrom ? (
            <span className="rounded-full bg-[#0a0f2c]/90 px-3 py-1 font-mono text-xs font-medium tabular-nums text-white ring-1 ring-white/15">
              Resume from {formatVideoTime(resumedFrom)}
            </span>
          ) : null}
        </button>
      ) : null}

      {/* Buffering spinner */}
      {buffering && !loadError ? (
        <div
          role="status"
          aria-label="Buffering video"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-[#0a0f2c]/80 text-white ring-1 ring-white/15">
            <Loader2 className="size-6 animate-spin" aria-hidden />
          </span>
        </div>
      ) : null}

      {/* Error state with working retry */}
      {loadError ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#070b20]/90 px-6 text-center">
          <AlertCircle className="size-8 text-[#ffc933]" aria-hidden />
          <div>
            <p className="text-sm font-semibold text-white">Could not load this video</p>
            <p className="mt-1 text-xs text-white/70">Check your connection and try playing again.</p>
          </div>
          <button
            type="button"
            onClick={togglePlay}
            className="mt-1 inline-flex items-center gap-2 rounded-md bg-[#2434e0] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1d2cc7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Try again
          </button>
        </div>
      ) : null}

      {/* Bottom cinema control bar */}
      <div
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#070b20]/95 via-[#070b20]/70 to-transparent px-3 pt-10 pb-2.5 transition-opacity duration-200 sm:px-4 sm:pb-3",
          showControls ? "opacity-100" : "pointer-events-none opacity-0"
        )}
      >
        {/* Full-width precision timeline scrubber */}
        <div
          ref={trackBarRef}
          role="slider"
          tabIndex={0}
          aria-label="Video progress"
          aria-valuemin={0}
          aria-valuemax={Math.floor(duration)}
          aria-valuenow={Math.floor(currentTime)}
          aria-valuetext={`${formatVideoTime(currentTime)} of ${formatVideoTime(duration)}`}
          onPointerDown={handleTimelinePointerDown}
          onPointerMove={handleTimelinePointerMove}
          onPointerUp={handleTimelinePointerUp}
          onPointerLeave={() => {
            if (!scrubbing) setHoverTime(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              event.stopPropagation();
              skipBy(-5);
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              event.stopPropagation();
              skipBy(5);
            }
          }}
          className="group/bar relative mb-2 flex h-5 cursor-pointer touch-none items-center outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow"
        >
          {/* Hover time tooltip */}
          {hoverTime && duration > 0 ? (
            <div
              style={{ left: `${Math.max(4, Math.min(96, hoverTime.ratio * 100))}%` }}
              className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded bg-[#0a0f2c] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-white shadow ring-1 ring-white/20"
            >
              {formatVideoTime(hoverTime.seconds)}
            </div>
          ) : null}

          <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-[height] duration-150 group-hover/bar:h-1.5">
            <div
              style={{ width: `${bufferedPercent}%` }}
              className="absolute inset-y-0 left-0 bg-white/35"
            />
            <div
              style={{ width: `${playedPercent}%` }}
              className="absolute inset-y-0 left-0 bg-[#5265ff]"
            />
          </div>
          <div
            style={{ left: `${playedPercent}%` }}
            className={cn(
              "pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-2 ring-[#2434e0] transition-transform duration-150",
              scrubbing ? "scale-110" : "scale-0 group-hover/bar:scale-100 group-focus-visible/bar:scale-100"
            )}
          />
        </div>

        {/* Control buttons row */}
        <div className="flex items-center justify-between gap-2 text-white">
          {/* Left group: Play, -10s, +10s, Volume, Time */}
          <div className="flex min-w-0 items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? "Pause" : "Play"}
              className="flex size-8 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-brand-yellow sm:size-9"
            >
              {playing ? (
                <Pause className="size-4 fill-current sm:size-[18px]" aria-hidden />
              ) : (
                <Play className="size-4 translate-x-px fill-current sm:size-[18px]" aria-hidden />
              )}
            </button>

            <button
              type="button"
              onClick={() => skipBy(-10)}
              aria-label="Rewind 10 seconds"
              title="Rewind 10s (J)"
              className="flex size-8 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-brand-yellow sm:size-9"
            >
              <RotateCcw className="size-4" aria-hidden />
            </button>

            <button
              type="button"
              onClick={() => skipBy(10)}
              aria-label="Forward 10 seconds"
              title="Forward 10s (L)"
              className="flex size-8 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-brand-yellow sm:size-9"
            >
              <RotateCw className="size-4" aria-hidden />
            </button>

            <div className="group/vol flex items-center">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted || volume === 0 ? "Unmute" : "Mute"}
                title="Mute (M)"
                className="flex size-8 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-brand-yellow sm:size-9"
              >
                <VolumeIcon className="size-4 sm:size-[18px]" aria-hidden />
              </button>
              <div className="hidden w-0 overflow-hidden transition-[width] duration-150 group-hover/vol:w-16 group-focus-within/vol:w-16 sm:flex sm:items-center">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(event) => changeVolume(Number(event.target.value))}
                  aria-label="Volume"
                  className="mx-1.5 h-1 w-14 cursor-pointer accent-[#5265ff]"
                />
              </div>
            </div>

            <span className="ml-1.5 truncate font-mono text-[11px] font-medium tabular-nums text-white/90 sm:text-xs">
              <span>{formatVideoTime(currentTime)}</span>
              <span className="mx-1 text-white/45">/</span>
              <span className="text-white/70">{duration > 0 ? formatVideoTime(duration) : "--:--"}</span>
            </span>
          </div>

          {/* Right group: CC, Speed, PiP, Fullscreen */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            {hasVttCaptions ? (
              <button
                type="button"
                onClick={() => setCaptionsOn((on) => !on)}
                aria-label={captionsOn ? "Hide captions" : "Show captions"}
                aria-pressed={captionsOn}
                title="Captions (C)"
                className={cn(
                  "relative flex h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-brand-yellow sm:h-9",
                  captionsOn ? "text-white" : "text-white/65"
                )}
              >
                <Subtitles className="size-4" aria-hidden />
                <span className="hidden sm:inline">CC</span>
                {captionsOn ? (
                  <span
                    aria-hidden
                    className="absolute inset-x-2 bottom-1 h-0.5 rounded-full bg-[#ffc933]"
                  />
                ) : null}
              </button>
            ) : null}

            <div className="relative">
              <button
                type="button"
                onClick={() => setSpeedMenuOpen((open) => !open)}
                aria-label="Playback speed"
                aria-expanded={speedMenuOpen}
                aria-haspopup="menu"
                className="flex h-8 min-w-10 items-center justify-center rounded-md px-2 font-mono text-xs font-semibold tabular-nums text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-brand-yellow sm:h-9"
              >
                {speed === 1 ? "1×" : `${speed}×`}
              </button>
              {speedMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Select playback speed"
                  className="absolute right-0 bottom-full z-20 mb-2 min-w-24 overflow-hidden rounded-lg border border-white/15 bg-[#0a0f2c]/95 py-1 shadow-xl"
                >
                  {PLAYBACK_SPEEDS.map((option) => {
                    const active = Math.abs(speed - option) < 0.01;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => changeSpeed(option)}
                        className={cn(
                          "flex w-full items-center justify-between px-3 py-1.5 font-mono text-xs tabular-nums transition-colors hover:bg-white/10",
                          active ? "font-semibold text-[#ffc933]" : "text-white/85"
                        )}
                      >
                        <span>{option === 1 ? "Normal" : `${option}×`}</span>
                        {active ? <Check className="size-3.5" aria-hidden /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {pipSupported ? (
              <button
                type="button"
                onClick={togglePip}
                aria-label="Picture in picture"
                title="Picture in picture"
                className="hidden size-8 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-brand-yellow sm:flex sm:size-9"
              >
                <PictureInPicture2 className="size-4" aria-hidden />
              </button>
            ) : null}

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={fullscreen ? "Exit full screen" : "Full screen"}
              title="Full screen (F)"
              className="flex size-8 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-brand-yellow sm:size-9"
            >
              {fullscreen ? <Minimize className="size-4" aria-hidden /> : <Maximize className="size-4" aria-hidden />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Video({
  src,
  title,
  caption,
  transcriptUrl,
  variant = "inline",
}: {
  src: string;
  title?: string;
  caption?: string;
  transcriptUrl?: string;
  variant?: "inline" | "hero";
}) {
  const resolved = src ? resolveVideoEmbed(src) : null;

  if (!resolved) {
    return (
      <div className="not-prose my-6 rounded-xl border border-dashed border-destructive/50 bg-destructive/5 p-4 text-sm text-destructive">
        Unsupported or invalid video source ({src || "empty"}). Use a direct .mp4/.webm file, or a YouTube, Vimeo, Loom,
        or Wistia link.
      </div>
    );
  }

  const isHero = variant === "hero";
  const hasFooter = Boolean(title || caption || transcriptUrl);
  const vttTranscript = isVttUrl(transcriptUrl);

  return (
    <section
      aria-label={title ? `Lesson video: ${title}` : "Lesson video"}
      className={cn(
        "not-prose overflow-hidden rounded-xl border border-border bg-card text-card-foreground",
        isHero ? "w-full" : "my-8"
      )}
    >
      {resolved.kind === "video" ? (
        <NativeVideoPlayer src={resolved.src} title={title} transcriptUrl={transcriptUrl} />
      ) : (
        <div className="aspect-video w-full overflow-hidden bg-[#070b20]">
          <iframe
            src={resolved.src}
            title={caption ?? title ?? "Embedded video"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            loading="lazy"
            className="block size-full"
          />
        </div>
      )}

      {hasFooter ? (
        <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border bg-card px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
              <PlaySquare className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              {title ? (
                <p className="truncate text-sm font-semibold tracking-tight text-foreground">
                  {title}
                </p>
              ) : null}
              {caption ? (
                <p className="text-xs leading-relaxed text-muted-foreground">{caption}</p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
            {resolved.kind === "video" ? (
              <span className="hidden font-mono text-[11px] text-muted-foreground/80 md:inline">
                Space play · J/L ±10s · F full
              </span>
            ) : null}
            {transcriptUrl ? (
              <a
                href={transcriptUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                <span>{vttTranscript ? "Captions file" : "Transcript"}</span>
                <ExternalLink className="size-3" aria-hidden />
              </a>
            ) : null}
          </div>
        </footer>
      ) : null}
    </section>
  );
}
