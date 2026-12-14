"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Brain, Briefcase, ChevronLeft, ChevronRight, Code2, Flame, LayoutList, LayoutPanelLeft, PencilLine, X } from "lucide-react";
import { VoiceAiWidget } from "@/components/voice/VoiceAiWidget";
import { TopicArt } from "@/components/voice/topic-art";
import { VOICE_MODE_META, type VoiceMode } from "@/shared/voice/modes";
import type { VoiceBoard } from "@/shared/voice/schema";
import { cn } from "@/lib/utils";

type VoicePreset = {
  id: string;
  label: string;
  title: string;
  topic: string;
  opening?: string;
  initialBoard?: VoiceBoard | null;
};

const HUB_MODES: readonly VoiceMode[] = ["learn-new", "scenario", "interview", "exercise", "recall"];

const MODE_ICON: Record<VoiceMode, typeof BookOpen> = {
  "learn-new": BookOpen,
  scenario: Flame,
  interview: Briefcase,
  exercise: Code2,
  recall: Brain,
};

const MODE_PRESETS: Record<VoiceMode, VoicePreset[]> = {
  "learn-new": [
    {
      id: "system-design",
      label: "System Design",
      title: "System Design voice tutor",
      topic: "Load balancers, caching, and horizontal scaling",
      opening: "Hi, I am your System Design tutor. What do you already know about load balancers and caching, and what feels fuzzy?",
      initialBoard: {
        kind: "diagram",
        title: "Web traffic path",
        nodes: ["Client", "Load Balancer", "App Servers", "Database"],
        highlightIndex: 1,
        caption: "Requests arrive at the load balancer before reaching your app servers.",
      },
    },
    {
      id: "networking",
      label: "Networking",
      title: "Networking voice tutor",
      topic: "DNS resolution, IP routing, and debugging connectivity",
      opening: "Hi, I am your Networking tutor. Have you ever traced why a website fails to load? Tell me what you already know about DNS and IP addresses.",
      initialBoard: {
        kind: "terminal",
        title: "Network checks",
        lines: [
          { prompt: true, text: "ip addr show" },
          { text: "inet 192.168.1.23/24" },
          { prompt: true, text: "ping -c 1 1.1.1.1" },
          { text: "64 bytes from 1.1.1.1: time=18 ms" },
          { prompt: true, text: "nslookup edorax.com" },
          { text: ";; connection timed out" },
        ],
      },
    },
    {
      id: "ai-engineering",
      label: "AI Engineering",
      title: "AI Engineering voice tutor",
      topic: "Evaluating RAG pipelines and reducing hallucinations",
      opening: "Hi, I am your AI Engineering tutor. What have you built or tried with LLMs so far, and how do you check if a prompt change helped?",
      initialBoard: {
        kind: "code",
        title: "eval.py",
        lines: [
          "def score(answer, case):",
          "    hits = [f for f in case.facts if f in answer]",
          "    return len(hits) / len(case.facts)",
          "",
          "before = run_eval(old_pipeline, cases)  # 0.62",
          "after = run_eval(new_pipeline, cases)   # 0.71",
        ],
      },
    },
  ],
  scenario: [
    {
      id: "checkout-spike",
      label: "Checkout latency spike",
      title: "Incident scenario: Checkout latency spike",
      topic: "Production checkout p95 jumped from 180ms to 2.4s right after a release while DB CPU hit 96%.",
      opening: "Alert just fired: checkout latency jumped from 180ms to 2.4 seconds ten minutes after a release, and database CPU is at 96 percent. What is the first thing you check?",
      initialBoard: {
        kind: "terminal",
        title: "Incident snapshot",
        lines: [
          { text: "ALERT: checkout_p95 = 2420ms (baseline 180ms)" },
          { text: "DB primary CPU: 96% | active_connections: 480/500" },
          { text: "Deploy: api-v2.14.0 rolled out 10m ago" },
        ],
      },
    },
    {
      id: "cache-stampede",
      label: "Cache stampede",
      title: "Incident scenario: Cache stampede",
      topic: "Your Redis cluster restarted during peak traffic and read queries are hammering Postgres.",
      opening: "Your Redis cache just restarted during peak hour, and traffic is hitting Postgres directly. Error rates are climbing fast. What move do you make first?",
      initialBoard: {
        kind: "diagram",
        title: "Traffic under cache miss",
        nodes: ["Users", "API Tier", "Empty Cache", "Postgres Primary"],
        highlightIndex: 3,
        caption: "Every cache miss falls straight through to the primary database.",
      },
    },
  ],
  interview: [
    {
      id: "backend-system-design",
      label: "Backend & System Design",
      title: "Mock interview: Backend & System Design",
      topic: "Designing reliable APIs, data modeling, scaling bottlenecks, and trade-offs",
      opening: "Welcome to your mock interview. Tell me about a backend system or feature you built recently, and walk me through one hard scaling or reliability trade-off you had to make.",
    },
    {
      id: "behavioral-ownership",
      label: "Behavioral & Ownership",
      title: "Mock interview: Ownership & Debugging",
      topic: "Handling ambiguity, debugging tough production bugs, and working across a team",
      opening: "Thanks for joining. Tell me about a time a bug or project went off track. How did you diagnose what happened, and what did you change afterward?",
    },
  ],
  exercise: [
    {
      id: "rate-limiter-walkthrough",
      label: "Design a rate limiter",
      title: "Exercise walkthrough: Rate limiter",
      topic: "Walk through designing a per-user API rate limiter supporting 100 requests per minute across multiple servers.",
      opening: "Let us work through designing a per-user API rate limiter for 100 requests per minute across multiple servers. How would you track request counts first?",
      initialBoard: {
        kind: "notes",
        title: "Exercise prompt",
        items: [
          "Limit each user to 100 requests per minute.",
          "Requests can hit any of 5 stateless API servers.",
          "Decide what happens at the window boundary.",
        ],
      },
    },
    {
      id: "sql-index-tuning",
      label: "Slow SQL query",
      title: "Exercise walkthrough: Slow SQL query",
      topic: "An orders table with 10M rows takes 4 seconds to filter by customer_id and sort by created_at DESC.",
      opening: "You have a 10-million-row orders table and a query filtering by customer_id and sorting by created_at descending takes 4 seconds. What do you inspect first?",
    },
  ],
  recall: [
    {
      id: "http-and-rest",
      label: "HTTP & REST fundamentals",
      title: "Recall drill: HTTP & REST",
      topic: "HTTP status codes, idempotency, caching headers, and safe methods",
      opening: "No notes for this one. In your own words, what makes an HTTP method idempotent, and which methods have that property?",
    },
    {
      id: "database-transactions",
      label: "Database transactions",
      title: "Recall drill: Database transactions",
      topic: "ACID properties, isolation levels, dirty reads, and optimistic vs pessimistic locking",
      opening: "Quick memory check: explain what each letter in ACID stands for, and give a one-sentence example of isolation.",
    },
  ],
};


// More topics per mode, so there is always something to pick without typing.
const EXTRA_PRESETS: Record<VoiceMode, VoicePreset[]> = {
  "learn-new": [
    {
      id: "git-basics",
      label: "Git and version control",
      title: "Git voice tutor",
      topic: "Commits, branches, merging, and fixing merge conflicts",
      opening: "Hi, I am your Git tutor. Have you used Git before? Tell me what you already know about commits and branches.",
    },
    {
      id: "linux-shell",
      label: "Linux and the shell",
      title: "Linux voice tutor",
      topic: "Files, permissions, pipes, and processes in the terminal",
      opening: "Hi, I am your Linux tutor. Which terminal commands do you already use, and which ones feel unclear?",
    },
    {
      id: "sql-basics",
      label: "SQL basics",
      title: "SQL voice tutor",
      topic: "Select, joins, grouping, and when an index helps",
      opening: "Hi, I am your SQL tutor. Have you written a query before? Tell me what you already know about tables and joins.",
    },
    {
      id: "js-async",
      label: "JavaScript async",
      title: "JavaScript voice tutor",
      topic: "Callbacks, promises, async and await, and the event loop",
      opening: "Hi, I am your JavaScript tutor. What do you already know about promises and async code?",
    },
  ],
  scenario: [
    {
      id: "bad-deploy",
      label: "Bad deploy, roll back?",
      title: "Incident scenario: Bad deploy",
      topic: "A release broke login for 20 percent of users. Decide whether to roll back or patch forward.",
      opening: "A release went out 15 minutes ago and 20 percent of users cannot log in. Support tickets are coming in. What do you do first?",
    },
    {
      id: "disk-full",
      label: "Disk full on a server",
      title: "Incident scenario: Disk full",
      topic: "A production server is at 100 percent disk and the app has stopped writing logs.",
      opening: "A production server just hit 100 percent disk and the app stopped writing logs. What do you check first?",
    },
    {
      id: "leaked-key",
      label: "Leaked API key",
      title: "Incident scenario: Leaked key",
      topic: "A secret API key was pushed to a public repository an hour ago.",
      opening: "You just found out that a secret API key was pushed to a public repository an hour ago. What are your first steps?",
    },
  ],
  interview: [
    {
      id: "frontend-react",
      label: "Frontend and React",
      title: "Mock interview: Frontend and React",
      topic: "Components, state, rendering performance, and browser basics",
      opening: "Welcome to your mock interview. Tell me about a frontend feature you built, and how you managed its state.",
    },
    {
      id: "sql-data",
      label: "SQL and data",
      title: "Mock interview: SQL and data",
      topic: "Writing queries, joins, indexes, and data modeling choices",
      opening: "Welcome to your mock interview. Tell me about a database design you worked on and one choice you would change.",
    },
    {
      id: "devops-cloud",
      label: "DevOps and cloud",
      title: "Mock interview: DevOps and cloud",
      topic: "Deploys, containers, monitoring, and keeping services up",
      opening: "Welcome to your mock interview. Tell me how you ship a change to production and how you know it is healthy.",
    },
  ],
  exercise: [
    {
      id: "url-shortener",
      label: "Design a URL shortener",
      title: "Exercise walkthrough: URL shortener",
      topic: "Walk through designing a service that turns long links into short ones and redirects fast.",
      opening: "Let us design a URL shortener. How would you create the short code for a long link?",
    },
    {
      id: "debounce",
      label: "Write a debounce function",
      title: "Exercise walkthrough: Debounce",
      topic: "Explain how to write a debounce function and when you would use it.",
      opening: "Let us write a debounce function together. In your own words, what should it do?",
    },
  ],
  recall: [
    {
      id: "git-commands",
      label: "Git commands",
      title: "Recall drill: Git commands",
      topic: "Common Git commands, what they change, and how to undo mistakes",
      opening: "No notes for this one. What is the difference between git merge and git rebase?",
    },
    {
      id: "linux-commands",
      label: "Linux commands",
      title: "Recall drill: Linux commands",
      topic: "Everyday shell commands, file permissions, and pipes",
      opening: "Quick memory check: what does chmod 755 do to a file?",
    },
    {
      id: "css-layout",
      label: "CSS layout",
      title: "Recall drill: CSS layout",
      topic: "Flexbox, grid, the box model, and positioning",
      opening: "No notes for this one. When would you choose grid over flexbox?",
    },
  ],
};

const MODE_CARD: Record<VoiceMode, { title: string; blurb: string; tags: string[] }> = {
  "learn-new": {
    title: "Learn something new",
    blurb: "A tutor checks what you know, explains one idea at a time, and draws it on a board.",
    tags: ["Live board"],
  },
  scenario: {
    title: "Handle a scenario",
    blurb: "A real problem unfolds. Say what you would check and do, and the situation changes as you go.",
    tags: ["Live board"],
  },
  interview: {
    title: "Mock interview",
    blurb: "A spoken interview with follow-up questions, in full screen, and written feedback at the end.",
    tags: ["Full screen", "Feedback"],
  },
  exercise: {
    title: "Talk through an exercise",
    blurb: "Explain your approach out loud. Get hints that guide you without giving the answer away.",
    tags: ["Hints"],
  },
  recall: {
    title: "Recall check",
    blurb: "Answer short questions from memory with no notes, then see what stuck.",
    tags: ["Quick"],
  },
};

const CUSTOM_PLACEHOLDER: Record<VoiceMode, string> = {
  "learn-new": "For example: how Kubernetes networking works",
  scenario: "For example: the database ran out of connections",
  interview: "For example: junior Python developer",
  exercise: "For example: reverse a linked list",
  recall: "For example: the HTTP status codes",
};

const MODE_TILE: Record<VoiceMode, { bg: string; fg: string }> = {
  "learn-new": { bg: "bg-primary", fg: "text-primary-foreground" },
  scenario: { bg: "bg-brand-yellow", fg: "text-foreground" },
  interview: { bg: "bg-foreground", fg: "text-brand-yellow" },
  exercise: { bg: "bg-primary", fg: "text-primary-foreground" },
  recall: { bg: "bg-brand-yellow", fg: "text-foreground" },
};

/**
 * Cards in a loop. The chosen card is in the middle with its neighbours on both sides, and the
 * last card sits to the left of the first one. Swipe or drag, use the arrows or keys, or tap a
 * side card. The page owns which card is chosen.
 */
function TopicCarousel({
  slides,
  index,
  onIndexChange,
  label,
}: {
  slides: ReactNode[];
  index: number;
  onIndexChange: (next: number) => void;
  label: string;
}) {
  const count = slides.length;
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; moved: boolean; id: number } | null>(null);
  const justDragged = useRef(false);

  const wrap = (value: number) => ((value % count) + count) % count;
  const go = (delta: number) => onIndexChange(wrap(index + delta));
  // How many places a card is from the middle, going the shorter way round the loop.
  const offsetOf = (position: number) => {
    let offset = wrap(position - index);
    if (offset > count / 2) offset -= count;
    return offset;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      go(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(-1);
    }
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if ((event.target as HTMLElement).closest("input, textarea, select")) return;
    drag.current = { x: event.clientX, moved: false, id: event.pointerId };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = event.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 8) {
      d.moved = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(d.id);
    }
    if (d.moved) setDragX(dx);
  };
  const endDrag = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      justDragged.current = true;
      setTimeout(() => {
        justDragged.current = false;
      }, 0);
      if (dragX <= -60) go(1);
      else if (dragX >= 60) go(-1);
    }
    setDragging(false);
    setDragX(0);
  };

  const arrow =
    "absolute top-[4.7rem] z-10 flex size-11 -translate-y-1/2 items-center justify-center border border-border bg-card text-foreground transition-colors hover:border-foreground sm:top-[6.2rem]";

  return (
    <div className="space-y-3">
      <div className="relative">
        <button type="button" onClick={() => go(-1)} aria-label="Previous topic" className={cn(arrow, "left-1")}>
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <button type="button" onClick={() => go(1)} aria-label="Next topic" className={cn(arrow, "right-1")}>
          <ChevronRight className="size-5" aria-hidden />
        </button>
        <div
          role="region"
          aria-roledescription="carousel"
          aria-label={label}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={cn(
            "grid touch-pan-y overflow-hidden py-1 outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow",
            dragging ? "cursor-grabbing select-none" : "cursor-grab"
          )}
        >
          {slides.map((slide, position) => {
            const offset = offsetOf(position);
            const active = offset === 0;
            const near = Math.abs(offset) === 1;
            return (
              <div
                key={position}
                data-slide=""
                onClick={() => {
                  if (!active && near && !justDragged.current) onIndexChange(position);
                }}
                aria-hidden={active ? undefined : true}
                aria-roledescription="slide"
                aria-label={`${position + 1} of ${count}`}
                style={{
                  gridArea: "1 / 1",
                  transform: `translateX(calc(${offset} * (100% + 1rem) + ${dragX}px)) scale(${active ? 1 : 0.93})`,
                  opacity: active ? 1 : near ? 0.55 : 0,
                  transition: dragging ? "none" : "transform 350ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms",
                  pointerEvents: active || near ? "auto" : "none",
                }}
                className={cn("w-[78%] justify-self-center sm:w-[22rem]", near && "cursor-pointer hover:!opacity-80")}
              >
                <div inert={!active} className="h-full">
                  {slide}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-center gap-3">
        <div className="flex items-center gap-1.5" aria-hidden>
          {slides.map((_, dot) => (
            <button
              key={dot}
              type="button"
              tabIndex={-1}
              onClick={() => onIndexChange(dot)}
              className={cn("h-2 transition-all", dot === index ? "w-6 bg-foreground" : "w-2 bg-border hover:bg-muted-foreground")}
            />
          ))}
        </div>
        <span className="text-xs font-semibold text-muted-foreground" aria-live="polite">
          {index + 1} of {count}
        </span>
      </div>
    </div>
  );
}

/** The pop-up with every topic as a card, plus a box for your own topic. */
function TopicListDialog({
  open,
  onClose,
  presets,
  mode,
  activeIndex,
  customTopic,
  onCustomTopicChange,
  onPick,
  onUseCustom,
}: {
  open: boolean;
  onClose: () => void;
  presets: VoicePreset[];
  mode: VoiceMode;
  activeIndex: number;
  customTopic: string;
  onCustomTopicChange: (value: string) => void;
  onPick: (index: number) => void;
  onUseCustom: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      aria-labelledby="voice-topic-dialog-title"
      className="m-auto w-[min(94vw,56rem)] max-w-none border border-border bg-background p-0 text-foreground backdrop:bg-foreground/60"
    >
      <div className="flex max-h-[86vh] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 id="voice-topic-dialog-title" className="font-heading text-xl font-bold">
            All topics
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-10 items-center justify-center border border-border transition-colors hover:border-foreground"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-5 overflow-y-auto p-5">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (customTopic.trim()) onUseCustom();
            }}
            className="flex flex-col gap-2 border border-dashed border-border bg-card p-4 sm:flex-row sm:items-center"
          >
            <label htmlFor="voice-dialog-custom" className="flex shrink-0 items-center gap-2 text-sm font-bold">
              <PencilLine className="size-4 text-primary" aria-hidden />
              Your own topic
            </label>
            <input
              id="voice-dialog-custom"
              type="text"
              value={customTopic}
              onChange={(event) => onCustomTopicChange(event.target.value)}
              placeholder={CUSTOM_PLACEHOLDER[mode]}
              maxLength={140}
              className="min-h-10 w-full flex-1 border border-border bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-brand-yellow"
            />
            <button
              type="submit"
              disabled={!customTopic.trim()}
              className="min-h-10 shrink-0 bg-primary px-4 text-sm font-bold text-primary-foreground transition-opacity disabled:opacity-40"
            >
              Use this topic
            </button>
          </form>

          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {presets.map((preset, position) => {
              const selected = position === activeIndex;
              return (
                <li key={preset.id}>
                  <button
                    type="button"
                    onClick={() => onPick(position)}
                    aria-pressed={selected}
                    className={cn(
                      "flex w-full overflow-hidden border text-left transition-colors outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow",
                      selected ? "border-primary ring-1 ring-primary" : "border-border hover:border-foreground"
                    )}
                  >
                    <TopicArt id={preset.id} mode={mode} className="h-auto w-28 shrink-0 object-cover" />
                    <span className="min-w-0 flex-1 bg-card p-3">
                      <span className="block text-sm font-bold">{preset.label}</span>
                      <span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">{preset.topic}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </dialog>
  );
}

export function VoiceHubClient({
  initialMode = null,
  initialPresetId,
}: {
  initialMode?: VoiceMode | null;
  initialPresetId?: string;
}) {
  const [mode, setMode] = useState<VoiceMode | null>(initialMode);
  const allPresets = (m: VoiceMode) => [...MODE_PRESETS[m], ...EXTRA_PRESETS[m]];
  const [topicIndex, setTopicIndex] = useState<number>(() => {
    if (!initialMode || !initialPresetId) return 0;
    const found = allPresets(initialMode).findIndex((p) => p.id === initialPresetId);
    return found >= 0 ? found : 0;
  });
  const [customTopic, setCustomTopic] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const scrollToTop = () => {
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const chooseMode = (next: VoiceMode) => {
    setMode(next);
    setTopicIndex(0);
    setCustomTopic("");
    scrollToTop();
  };

  const backToModes = () => {
    setMode(null);
    scrollToTop();
  };

  if (!mode) {
    return (
      <div ref={topRef} className="scroll-mt-6 space-y-5">
        <div>
          <h2 className="font-heading text-2xl font-bold text-foreground">What do you want to do?</h2>
          <p className="mt-1 text-sm text-muted-foreground">Tap one to continue.</p>
        </div>
        <ul className="divide-y divide-border border border-border bg-card">
          {HUB_MODES.map((m) => {
            const Icon = MODE_ICON[m];
            const meta = VOICE_MODE_META[m];
            const card = MODE_CARD[m];
            const tile = MODE_TILE[m];
            return (
              <li key={m}>
                <button
                  type="button"
                  onClick={() => chooseMode(m)}
                  className="group flex w-full items-center gap-4 p-4 text-left outline-none transition-colors hover:bg-muted focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-brand-yellow"
                >
                  <span className={cn("flex size-12 shrink-0 items-center justify-center", tile.bg, tile.fg)}>
                    <Icon className="size-6" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold text-foreground">{card.title}</span>
                    <span className="block text-sm text-muted-foreground">{card.blurb}</span>
                  </span>
                  <span className="hidden shrink-0 text-xs font-semibold text-muted-foreground sm:block">About {meta.defaultMaxMinutes} min</span>
                  <ArrowRight className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-foreground" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const meta = VOICE_MODE_META[mode];
  const card = MODE_CARD[mode];
  const tile = MODE_TILE[mode];
  const ModeIcon = MODE_ICON[mode];
  const presets = allPresets(mode);
  const onCustomSlide = topicIndex >= presets.length;
  const activePreset = presets[Math.min(topicIndex, presets.length - 1)]!;
  const appliedCustom = onCustomSlide ? customTopic.trim() : "";
  const ready = !onCustomSlide || appliedCustom.length > 0;
  const effectiveTopic = appliedCustom || activePreset.topic;
  const effectiveTitle = appliedCustom ? `${meta.label}: ${appliedCustom.slice(0, 60)}` : activePreset.title;
  const effectiveOpening = appliedCustom ? undefined : activePreset.opening;
  const effectiveBoard = appliedCustom ? null : (activePreset.initialBoard ?? null);

  const slides: ReactNode[] = [
    ...presets.map((preset) => (
      <article key={preset.id} className="h-full w-full overflow-hidden border border-border bg-card">
        <TopicArt id={preset.id} mode={mode} className="aspect-video w-full" />
        <div className="space-y-2 p-4">
          <h3 className="font-heading text-lg font-bold text-foreground">{preset.label}</h3>
          <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{preset.topic}</p>
          {preset.initialBoard ? (
            <p className="flex items-center gap-1.5 pt-1 text-xs font-semibold text-foreground">
              <LayoutPanelLeft className="size-3.5" aria-hidden />
              Comes with a board
            </p>
          ) : null}
        </div>
      </article>
    )),
    <article key="custom" className="h-full w-full overflow-hidden border border-border bg-card">
      <TopicArt id="custom" mode={mode} className="aspect-video w-full" />
      <div className="space-y-2 p-5">
        <h3 className="font-heading text-xl font-bold text-foreground">Your own topic</h3>
        <label htmlFor="voice-custom-topic" className="sr-only">
          Your own topic
        </label>
        <input
          id="voice-custom-topic"
          type="text"
          value={customTopic}
          onChange={(e) => setCustomTopic(e.target.value)}
          placeholder={CUSTOM_PLACEHOLDER[mode]}
          maxLength={140}
          className="min-h-11 w-full border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-brand-yellow"
        />
        <p className="text-xs text-muted-foreground">Type anything. It is used for this call.</p>
      </div>
    </article>,
  ];

  return (
    <div ref={topRef} className="scroll-mt-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={backToModes}
          className="flex min-h-10 items-center gap-2 border border-border bg-card px-3 text-sm font-bold text-foreground transition-colors hover:border-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden />
          All modes
        </button>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-2 text-sm font-bold text-foreground sm:flex">
            <span className={cn("flex size-7 items-center justify-center", tile.bg, tile.fg)}>
              <ModeIcon className="size-4" aria-hidden />
            </span>
            {card.title}
          </span>
          <button
            type="button"
            onClick={() => setListOpen(true)}
            className="flex min-h-10 items-center gap-2 border border-foreground bg-foreground px-3 text-sm font-bold text-background transition-opacity hover:opacity-90"
          >
            <LayoutList className="size-4" aria-hidden />
            See whole list
          </button>
        </div>
      </div>

      <section aria-label="Choose a topic" className="space-y-3">
        <p className="text-center text-sm text-muted-foreground">Swipe to pick a topic, or tap See whole list.</p>
        <TopicCarousel slides={slides} index={topicIndex} onIndexChange={setTopicIndex} label="Topics" />
      </section>

      {ready ? (
        <section aria-label="Start the call">
          <VoiceAiWidget
            mode={mode}
            variant="split"
            startStyle="button"
            title={effectiveTitle}
            topic={effectiveTopic}
            opening={effectiveOpening}
            initialBoard={effectiveBoard}
          />
        </section>
      ) : (
        <p className="border border-dashed border-border bg-card p-4 text-center text-sm text-muted-foreground">Type your topic above to start.</p>
      )}

      <TopicListDialog
        open={listOpen}
        onClose={() => setListOpen(false)}
        presets={presets}
        mode={mode}
        activeIndex={onCustomSlide ? -1 : topicIndex}
        customTopic={customTopic}
        onCustomTopicChange={setCustomTopic}
        onPick={(position) => {
          setTopicIndex(position);
          setListOpen(false);
        }}
        onUseCustom={() => {
          setTopicIndex(presets.length);
          setListOpen(false);
        }}
      />
    </div>
  );
}
