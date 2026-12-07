"use client";

import { useState } from "react";
import { BookOpen, Brain, Briefcase, Code2, Flame } from "lucide-react";
import { VoiceAiWidget } from "@/components/voice/VoiceAiWidget";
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

export function VoiceHubClient({
  initialMode = "learn-new",
  initialPresetId,
}: {
  initialMode?: VoiceMode;
  initialPresetId?: string;
}) {
  const [mode, setMode] = useState<VoiceMode>(initialMode);
  const presets = MODE_PRESETS[mode];
  const [presetId, setPresetId] = useState<string>(() => {
    if (initialPresetId && MODE_PRESETS[initialMode].some((p) => p.id === initialPresetId)) {
      return initialPresetId;
    }
    return MODE_PRESETS[initialMode][0]!.id;
  });
  const [customTopicDraft, setCustomTopicDraft] = useState("");
  const [appliedCustomTopic, setAppliedCustomTopic] = useState("");

  const activePreset = presets.find((p) => p.id === presetId) ?? presets[0]!;
  const effectiveTopic = appliedCustomTopic || activePreset.topic;
  const effectiveTitle = appliedCustomTopic
    ? `${VOICE_MODE_META[mode].label}: ${appliedCustomTopic.slice(0, 60)}`
    : activePreset.title;
  const effectiveOpening = appliedCustomTopic ? undefined : activePreset.opening;
  const effectiveBoard = appliedCustomTopic ? null : (activePreset.initialBoard ?? null);

  const applyCustomTopic = () => {
    setAppliedCustomTopic(customTopicDraft.trim());
  };

  const handleModeChange = (nextMode: VoiceMode) => {
    setMode(nextMode);
    setPresetId(MODE_PRESETS[nextMode][0]!.id);
    setCustomTopicDraft("");
    setAppliedCustomTopic("");
  };

  return (
    <div className="space-y-6">
      {/* 5-mode selector */}
      <div role="tablist" aria-label="Voice AI modes" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {HUB_MODES.map((m) => {
          const Icon = MODE_ICON[m];
          const meta = VOICE_MODE_META[m];
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleModeChange(m)}
              className={cn(
                "flex min-h-12 items-center gap-2.5 border-2 px-3.5 py-2.5 text-left text-sm font-bold transition-colors outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow",
                active
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card text-foreground hover:border-foreground"
              )}
            >
              <Icon className={cn("size-4 shrink-0", active ? "text-brand-yellow" : "text-primary")} aria-hidden />
              <span className="truncate">{meta.label}</span>
            </button>
          );
        })}
      </div>

      {/* Topic presets + custom topic */}
      <div className="flex flex-col gap-3 border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Topic presets">
          {presets.map((preset) => {
            const selected = !appliedCustomTopic && preset.id === activePreset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setPresetId(preset.id);
                  setCustomTopicDraft("");
                  setAppliedCustomTopic("");
                }}
                aria-pressed={selected}
                className={cn(
                  "min-h-10 border px-3 py-1.5 text-sm font-semibold transition-colors",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:border-foreground"
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyCustomTopic();
          }}
          className="flex items-center gap-2 sm:w-80"
        >
          <label htmlFor="voice-custom-topic" className="sr-only">
            Or enter any topic
          </label>
          <input
            id="voice-custom-topic"
            type="text"
            value={customTopicDraft}
            onChange={(e) => setCustomTopicDraft(e.target.value)}
            onBlur={applyCustomTopic}
            placeholder="Or type any topic..."
            maxLength={140}
            className="min-h-10 w-full border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-primary"
          />
          <button
            type="submit"
            disabled={customTopicDraft.trim() === appliedCustomTopic}
            className="min-h-10 shrink-0 border border-border bg-background px-3 text-xs font-bold text-foreground transition-colors hover:border-foreground disabled:opacity-50"
          >
            Apply
          </button>
        </form>
      </div>

      {/* Reusable Voice AI Session */}
      <VoiceAiWidget
        mode={mode}
        variant="split"
        title={effectiveTitle}
        topic={effectiveTopic}
        opening={effectiveOpening}
        initialBoard={effectiveBoard}
      />
    </div>
  );
}
