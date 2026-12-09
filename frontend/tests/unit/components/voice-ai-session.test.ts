import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VoiceAiSession, type VoiceAiSessionProps } from "@buildment/learning-ui/components/voice/VoiceAiSession";
import { VoiceBoard } from "@buildment/learning-ui/components/voice/VoiceBoard";
import { VoiceSummaryCard } from "@buildment/learning-ui/components/voice/VoiceSummaryCard";
import { VOICE_MODES, VOICE_MODE_META } from "@/shared/voice/modes";
import type { VoiceSessionView, VoiceStatusResponse } from "@/shared/voice/api";
import type { VoiceBoard as VoiceBoardData, VoiceSessionSummary } from "@/shared/voice/schema";

const noop = () => {};

const availableStatus: VoiceStatusResponse = {
  available: true,
  source: "platform",
  ttsAvailable: false,
  remainingTurns: 15,
  dailyLimit: 20,
  maxMinutes: 10,
};

function makeSession(patch: Partial<VoiceSessionView> = {}): VoiceSessionView {
  return {
    id: "vs_1",
    mode: "learn-new",
    status: "ACTIVE",
    title: "Load balancers",
    topic: "Reverse proxies",
    courseId: null,
    chapterId: null,
    blockId: null,
    transcript: [
      {
        role: "assistant",
        content: "Hi, what do you already know about load balancers?",
        at: "2026-12-06T00:00:00.000Z",
        inputKind: "text",
      },
    ],
    board: {
      kind: "diagram",
      title: "Request path",
      nodes: ["Client", "Load Balancer", "App"],
      highlightIndex: 1,
      caption: "Traffic enters through the load balancer.",
    },
    turnCount: 1,
    maxTurns: 8,
    maxDurationSeconds: 600,
    elapsedSeconds: 42,
    limitReached: false,
    canFinish: true,
    summary: null,
    startedAt: "2026-12-06T00:00:00.000Z",
    finishedAt: null,
    ...patch,
  };
}

function renderSession(patch: Partial<VoiceAiSessionProps> = {}) {
  return renderToStaticMarkup(
    createElement(VoiceAiSession, {
      mode: "learn-new",
      variant: "split",
      title: "Load balancers",
      topic: "Reverse proxies",
      status: availableStatus,
      session: null,
      busy: false,
      error: null,
      onStart: noop,
      onSendTurn: noop,
      onCancelTurn: noop,
      onFinish: noop,
      onRestart: noop,
      ...patch,
    })
  );
}

describe("VoiceAiSession", () => {
  it("renders an explicit consent screen with privacy notice for all 5 modes", () => {
    for (const mode of VOICE_MODES) {
      const meta = VOICE_MODE_META[mode];
      const html = renderSession({ mode, title: `${meta.label} practice` });
      expect(html).toContain('data-testid="voice-session-ready"');
      expect(html).toContain(meta.startCta);
      expect(html).toContain("Type instead");
      expect(html).toContain("Audio is not stored. Only the text transcript is saved.");
      expect(html).toContain("15 turns left today");
      expect(html).not.toMatch(/[\u2014\u2013]/);
    }
  });

  it("directs learners to Settings when no AI key or platform quota is available", () => {
    const html = renderSession({
      status: { ...availableStatus, available: false, source: "none", remainingTurns: null, dailyLimit: null },
    });
    expect(html).toContain("Open Settings");
    expect(html).toContain('href="/settings"');
    expect(html).not.toContain(VOICE_MODE_META["learn-new"].startCta);
  });

  it("renders active session with caption, board, controls, and text fallback when SpeechRecognition is absent", () => {
    const html = renderSession({ session: makeSession() });
    expect(html).toContain('data-testid="voice-session-active"');
    expect(html).toContain("Hi, what do you already know about load balancers?");
    expect(html).toContain("1 / 8 turns");
    expect(html).toContain('data-testid="voice-board"');
    expect(html).toContain("Request path");
    expect(html).toContain("<textarea");
    const zeroTurnHtml = renderSession({ session: makeSession({ turnCount: 0, canFinish: false }) });
    expect(zeroTurnHtml).toContain("End chat");
    expect(html).toContain('data-testid="voice-chat"');

    expect(html).toContain(VOICE_MODE_META["learn-new"].finishCta);
  });

  it("shows interrupt control while streaming and renders finished summary card", () => {
    const streamingHtml = renderSession({
      session: makeSession(),
      busy: true,
      streamingText: "Let us inspect the health check timeout.",
    });
    expect(streamingHtml).toContain("Typing...");
    expect(streamingHtml).toContain("Let us inspect the health check timeout.");
    expect(streamingHtml).toContain('aria-label="Interrupt AI response"');

    const summary: VoiceSessionSummary = {
      headline: "Solid grasp of reverse proxy routing.",
      strengths: ["Explained round-robin routing clearly."],
      improvements: [{ point: "Cover health checks.", fix: "Describe what happens when a node stops responding." }],
      nextSteps: ["Try a failover scenario next."],
      level: "intermediate",
      takeaways: ["Load balancers remove unhealthy nodes from rotation."],
    };
    const finishedHtml = renderSession({
      session: makeSession({ status: "FINISHED", summary }),
    });
    expect(finishedHtml).toContain('data-testid="voice-session-finished"');
    expect(finishedHtml).toContain('data-testid="voice-summary"');
    expect(finishedHtml).toContain("Solid grasp of reverse proxy routing.");
    expect(finishedHtml).toContain("Practice again");
  });

  it("renders Live voice badge, voice selector, and live WebSocket captions", () => {
    const readyLiveHtml = renderSession({
      status: { ...availableStatus, liveAvailable: true },
      voiceName: "Kore",
      onVoiceNameChange: noop,
    });
    expect(readyLiveHtml).toContain("Live voice");
    expect(readyLiveHtml).toContain('aria-label="Tutor voice"');
    expect(readyLiveHtml).toContain("Kore");
    expect(readyLiveHtml).toContain("Puck");

    const activeLiveHtml = renderSession({
      session: makeSession(),
      live: {
        connected: true,
        connecting: false,
        micActive: true,
        noiseFilterActive: true,
        headphonesMode: false,
        noisyRoom: true,
        livePreviewEnabled: true,
        userSpeaking: true,
        speaking: false,
        muted: false,
        audioLevel: 0.5,
        liveUserText: "Can you explain reverse proxies?",
        liveUserInterim: true,
        liveAssistantText: "Sure, a reverse proxy sits in front of your app servers.",
        error: null,
        onStartMic: async () => true,
        onStopMic: noop,
        onSendNow: noop,
        onSendText: noop,
        onSetMuted: noop,
        onInterrupt: noop,
        onToggleHeadphonesMode: noop,
        onToggleNoisyRoom: noop,
        onToggleLivePreview: noop,
      },
    });
    // The live call is a two tile call view. The old settings buttons are gone on purpose.
    expect(activeLiveHtml).toContain('data-testid="voice-live-call"');
    expect(activeLiveHtml).toContain('data-testid="voice-tile-tutor"');
    expect(activeLiveHtml).toContain('data-testid="voice-tile-you"');
    expect(activeLiveHtml).toContain("Learn new call");
    expect(activeLiveHtml).toContain("Done speaking");
    expect(activeLiveHtml).not.toContain("Voice Focus");
    expect(activeLiveHtml).not.toContain("Noisy room");
    expect(activeLiveHtml).not.toContain("Live captions");
    expect(activeLiveHtml).not.toContain("Hands-free");

    // Even before liveUserText arrives, userSpeaking immediately shows the live bubble and Done speaking button.
    const earlySpeakingHtml = renderSession({
      session: makeSession(),
      live: {
        connected: true,
        connecting: false,
        micActive: true,
        userSpeaking: true,
        speaking: false,
        muted: false,
        audioLevel: 0.4,
        liveUserText: "",
        liveAssistantText: "",
        error: null,
        onStartMic: async () => true,
        onStopMic: noop,
        onSendNow: noop,
        onSendText: noop,
        onSetMuted: noop,
        onInterrupt: noop,
      },
    });
    expect(earlySpeakingHtml).toContain("Speaking");
    expect(earlySpeakingHtml).toContain("Done speaking");
    expect(activeLiveHtml).toContain("Mute mic");
    expect(activeLiveHtml).toContain('data-testid="voice-live-caption"');
    expect(activeLiveHtml).toContain("Sure, a reverse proxy sits in front of your app servers.");

    const thinkingLiveHtml = renderSession({
      session: makeSession(),
      live: {
        connected: true,
        connecting: false,
        micActive: false,
        awaitingReply: true,
        speaking: false,
        muted: false,
        audioLevel: 0,
        liveUserText: "I know basic servers.",
        liveAssistantText: "",
        error: null,
        onStartMic: async () => true,
        onStopMic: noop,
        onSendText: noop,
        onSetMuted: noop,
        onInterrupt: noop,
      },
    });
    expect(thinkingLiveHtml).toContain("Thinking");

    // During opening greeting playback, suppress the duplicate incoming bubble so greeting appears once.
    const openingLiveHtml = renderSession({
      session: makeSession(),
      live: {
        connected: true,
        connecting: false,
        micActive: false,
        awaitingReply: false,
        speaking: true,
        isOpeningTurn: true,
        muted: false,
        audioLevel: 0,
        aiAudioLevel: 0.7,
        liveUserText: "",
        liveAssistantText: "Hi, what do you already know about load balancers?",
        error: null,
        onStartMic: async () => true,
        onStopMic: noop,
        onSendText: noop,
        onSetMuted: noop,
        onInterrupt: noop,
      },
    });
    expect(openingLiveHtml).toContain("Speaking");
    expect(openingLiveHtml).not.toContain("Your turn");
    expect(openingLiveHtml).not.toMatch(/[\u2014\u2013]/);
    const greetingMatches = openingLiveHtml.match(/Hi, what do you already know about load balancers\?/g) ?? [];
    expect(greetingMatches).toHaveLength(1);

    const micStartingHtml = renderSession({
      session: makeSession(),
      live: {
        connected: true,
        connecting: false,
        micActive: false,
        micStarting: true,
        speaking: false,
        muted: false,
        audioLevel: 0,
        liveUserText: "",
        liveAssistantText: "",
        error: null,
        onStartMic: async () => true,
        onStopMic: noop,
        onSendText: noop,
        onSetMuted: noop,
        onInterrupt: noop,
      },
    });
    expect(micStartingHtml).toContain("Opening mic...");

    const reconnectHtml = renderSession({
      session: makeSession(),
      error: "Live voice connection dropped.",
      live: {
        connected: false,
        connecting: false,
        micActive: false,
        speaking: false,
        muted: false,
        audioLevel: 0,
        liveUserText: "",
        liveAssistantText: "",
        error: null,
        onStartMic: async () => true,
        onStopMic: noop,
        onSendText: noop,
        onSetMuted: noop,
        onInterrupt: noop,
        onReconnect: noop,
      },
    });
    expect(reconnectHtml).toContain("Live paused");
    expect(reconnectHtml).toContain("Reconnect live");
    expect(reconnectHtml).not.toContain("Hands-free");
    expect(reconnectHtml).not.toContain('aria-label="Start speaking"');
  });
});

describe("VoiceBoard", () => {
  it("renders all 4 supported board kinds cleanly", () => {
    const boards: VoiceBoardData[] = [
      { kind: "diagram", title: "Pipeline", nodes: ["Input", "Queue", "Worker"], highlightIndex: 1 },
      { kind: "code", title: "limit.ts", lines: ["const count = await redis.incr(key);"] },
      { kind: "terminal", title: "Shell", lines: [{ prompt: true, text: "dig edorax.com" }, { text: "NOERROR" }] },
      { kind: "notes", title: "Key ideas", items: ["Keep timeouts short"] },
    ];
    for (const board of boards) {
      const html = renderToStaticMarkup(createElement(VoiceBoard, { board }));
      expect(html).toContain('data-testid="voice-board"');
      expect(html).toContain(board.title);
    }
  });
});

describe("VoiceSummaryCard", () => {
  it("renders mode-specific sections for recall, scenario, exercise, and interview", () => {
    const recallHtml = renderToStaticMarkup(
      createElement(VoiceSummaryCard, {
        mode: "recall",
        summary: {
          headline: "Good memory recall.",
          strengths: ["Nailed ACID atomicity."],
          improvements: [],
          nextSteps: ["Review isolation levels."],
          recallScore: { recalled: 4, total: 5 },
          missedConcepts: ["Phantom reads"],
        },
      })
    );
    expect(recallHtml).toContain("4 / 5 recalled");
    expect(recallHtml).toContain("Phantom reads");

    const scenarioHtml = renderToStaticMarkup(
      createElement(VoiceSummaryCard, {
        mode: "scenario",
        summary: {
          headline: "Calm outage triage.",
          strengths: ["Checked slow query log first."],
          improvements: [],
          nextSteps: ["Add alerting."],
          decisions: ["Rolled back deploy v2.14"],
          missedRisks: ["Replica lag"],
        },
      })
    );
    expect(scenarioHtml).toContain("Rolled back deploy v2.14");
    expect(scenarioHtml).toContain("Replica lag");

    const interviewHtml = renderToStaticMarkup(
      createElement(VoiceSummaryCard, {
        mode: "interview",
        summary: {
          headline: "Clear structure.",
          strengths: ["Owned the rollout plan."],
          improvements: [],
          nextSteps: ["Add baseline numbers."],
          flags: [{ kind: "vague-ownership", quote: "We handled the cache.", note: "Clarify your exact role." }],
        },
      })
    );
    expect(interviewHtml).toContain("Things to watch");
    expect(interviewHtml).toContain("We handled the cache.");
  });
});

const liveController = (patch: Record<string, unknown> = {}) =>
  ({
    connected: true,
    connecting: false,
    micActive: true,
    userSpeaking: false,
    speaking: false,
    muted: false,
    audioLevel: 0,
    aiAudioLevel: 0,
    liveUserText: "",
    liveAssistantText: "",
    error: null,
    onStartMic: async () => true,
    onStopMic: noop,
    onSendNow: noop,
    onSendText: noop,
    onSetMuted: noop,
    onInterrupt: noop,
    ...patch,
  }) as NonNullable<VoiceAiSessionProps["live"]>;

describe("VoiceAiSession call screen", () => {
  it("locks the interview call in a full screen dialog with a red end button", () => {
    const html = renderSession({
      mode: "interview",
      session: makeSession({ mode: "interview", canFinish: false }),
      live: liveController(),
    });
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("Interview in progress");
    expect(html).toContain("fixed inset-0");
    expect(html).toContain("End interview");
    expect(html).toContain("bg-destructive");
    // The learner cannot minimize an interview.
    expect(html).not.toContain("Minimize call");
  });

  it("lets other modes minimize the call, and keeps the small drawer inline", () => {
    const full = renderSession({ session: makeSession(), live: liveController() });
    expect(full).toContain('role="dialog"');
    expect(full).toContain("Minimize call");
    expect(full).toContain("Tutor");

    const drawer = renderSession({ variant: "drawer", session: makeSession(), live: liveController() });
    expect(drawer).toContain('data-testid="voice-live-call"');
    expect(drawer).not.toContain('role="dialog"');
    expect(drawer).not.toContain("fixed inset-0");
  });

  it("names the AI partner for each mode and shows the board next to the tiles", () => {
    const labels: Record<string, string> = {
      interview: "Interviewer",
      scenario: "Teammate",
      exercise: "Coach",
      "learn-new": "Tutor",
      recall: "Quiz coach",
    };
    for (const mode of VOICE_MODES) {
      const html = renderSession({ mode, session: makeSession({ mode }), live: liveController() });
      expect(html).toContain(labels[mode]);
    }
    const withBoard = renderSession({ session: makeSession(), live: liveController() });
    expect(withBoard).toContain('data-testid="voice-board"');
  });

  it("shows the learner's own picture or initials on their tile", () => {
    const withPicture = renderSession({
      session: makeSession(),
      live: liveController(),
      userImage: "https://example.com/me.png",
      userName: "Aqib Nawab",
    });
    expect(withPicture).toContain('src="https://example.com/me.png"');
    expect(withPicture).toContain("Aqib");
    const initials = renderSession({ session: makeSession(), live: liveController(), userName: "Aqib Nawab" });
    expect(initials).toContain(">AN<");
  });

  it("offers a Stop button while the AI is speaking in a live call", () => {
    const html = renderSession({ session: makeSession(), live: liveController({ speaking: true, aiAudioLevel: 0.4 }) });
    expect(html).toContain('aria-label="Interrupt AI response"');
  });
});

describe("VoiceAiSession start button style", () => {
  it("shows a single Let's start button instead of the intro card", () => {
    const html = renderSession({ startStyle: "button", status: { ...availableStatus, liveAvailable: true }, voiceName: "Kore", onVoiceNameChange: noop });
    expect(html).toContain("Let&#x27;s start");
    expect(html).toContain("Type instead");
    expect(html).toContain('aria-label="Tutor voice"');
    expect(html).toContain("15 turns left today");
    expect(html).not.toContain("Focus:");
    expect(html).not.toMatch(/[\u2014\u2013]/);
  });
});

describe("Tutor avatar", () => {
  it("follows the voice: Puck is a male face, the other voices are female", () => {
    const male = renderSession({ session: makeSession(), live: liveController(), voiceName: "Puck" });
    expect(male).toContain("male voice");
    expect(male).not.toContain("female voice");
    for (const voice of ["Kore", "Zephyr", "Aoede"] as const) {
      const html = renderSession({ session: makeSession(), live: liveController(), voiceName: voice });
      expect(html).toContain("female voice");
    }
  });
});

describe("VoiceAiSession chat screen", () => {
  it("shows a chat app with bubbles, quick replies and a message box when typing", () => {
    const html = renderSession({
      session: makeSession({
        transcript: [
          { role: "assistant", content: "Hi, what do you already know?", at: "2026-12-06T10:00:00.000Z", inputKind: "text" },
          { role: "user", content: "I know basic servers.", at: "2026-12-06T10:01:00.000Z", inputKind: "text" },
          { role: "assistant", content: "Good. Let us start with load balancers.", at: "2026-12-06T10:02:00.000Z", inputKind: "text" },
        ],
      }),
    });
    expect(html).toContain('data-testid="voice-chat"');
    expect(html).toContain("Hi, what do you already know?");
    expect(html).toContain("I know basic servers.");
    expect(html).toContain("Explain it simpler");
    expect(html).toContain('aria-label="Send message"');
    expect(html).toContain("Message tutor...");
    expect(html).toContain('role="log"');
  });

  it("shows a typing state with a stop button while the reply is coming, and no quick replies", () => {
    const html = renderSession({ session: makeSession(), busy: true });
    expect(html).toContain("Typing...");
    expect(html).toContain('aria-label="Interrupt AI response"');
    expect(html).not.toContain("Explain it simpler");
  });

  it("replaces the message box with a notice when the turn limit is reached", () => {
    const html = renderSession({ session: makeSession({ limitReached: true }) });
    expect(html).toContain("You reached the turn limit.");
    expect(html).not.toContain('aria-label="Send message"');
  });

  it("uses a smaller chat in the drawer and names the partner for the mode", () => {
    const html = renderSession({ variant: "drawer", mode: "exercise", session: makeSession({ mode: "exercise" }) });
    expect(html).toContain("Message coach...");
    expect(html).toContain("min(70vh, 30rem)");
  });
});
