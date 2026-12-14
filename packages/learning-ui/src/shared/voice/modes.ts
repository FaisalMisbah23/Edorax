// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
export const VOICE_MODES = ["scenario", "interview", "exercise", "learn-new", "recall"] as const;
export type VoiceMode = (typeof VOICE_MODES)[number];

export type VoiceDotMood = "happy" | "wave" | "think" | "determined" | "cheer" | "wink" | "oops";

export type VoiceModeMeta = {
  id: VoiceMode;
  label: string;
  shortLabel: string;
  description: string;
  openingFallback: string;
  defaultMaxTurns: number;
  defaultMaxMinutes: number;
  supportsBoard: boolean;
  startCta: string;
  finishCta: string;
  readyMood: VoiceDotMood;
};

export const VOICE_MODE_META: Record<VoiceMode, VoiceModeMeta> = {
  scenario: {
    id: "scenario",
    label: "Scenario",
    shortLabel: "Scenario",
    description: "Walk through a realistic production or team scenario out loud while the situation evolves.",
    openingFallback: "Traffic just spiked and checkout latency is four times normal after a release. What do you check first?",
    defaultMaxTurns: 8,
    defaultMaxMinutes: 10,
    supportsBoard: true,
    startCta: "Start scenario",
    finishCta: "End and debrief",
    readyMood: "determined",
  },
  interview: {
    id: "interview",
    label: "Interview",
    shortLabel: "Interview",
    description: "Practice a spoken mock interview with follow-up probes and structured feedback at the end.",
    openingFallback: "Tell me about one project or feature you owned recently. What was the hardest decision you made?",
    defaultMaxTurns: 10,
    defaultMaxMinutes: 12,
    supportsBoard: false,
    startCta: "Start interview",
    finishCta: "Finish and get feedback",
    readyMood: "wave",
  },
  exercise: {
    id: "exercise",
    label: "Exercise",
    shortLabel: "Exercise",
    description: "Explain your approach to an exercise out loud. Get Socratic hints without spoiling the answer.",
    openingFallback: "Walk me through how you would approach this exercise step by step. What is the first thing you would do?",
    defaultMaxTurns: 8,
    defaultMaxMinutes: 10,
    supportsBoard: true,
    startCta: "Start walkthrough",
    finishCta: "Finish and check understanding",
    readyMood: "think",
  },
  "learn-new": {
    id: "learn-new",
    label: "Learn new",
    shortLabel: "Learn new",
    description: "Talk with a voice tutor that checks your level, explains one idea at a time, and draws on a board.",
    openingFallback: "Hi, I am your voice tutor. What do you already know about this topic, and what feels unclear?",
    defaultMaxTurns: 12,
    defaultMaxMinutes: 15,
    supportsBoard: true,
    startCta: "Start lesson call",
    finishCta: "End and save takeaways",
    readyMood: "happy",
  },
  recall: {
    id: "recall",
    label: "Recall",
    shortLabel: "Recall",
    description: "Answer short questions from memory without notes, get a gentle hint on misses, and see what stuck.",
    openingFallback: "Ready for a quick memory check? Tell me the main idea of this topic in your own words.",
    defaultMaxTurns: 8,
    defaultMaxMinutes: 8,
    supportsBoard: false,
    startCta: "Start recall drill",
    finishCta: "Finish and see score",
    readyMood: "wink",
  },
};

export type PrismaVoiceMode = "SCENARIO" | "INTERVIEW" | "EXERCISE" | "LEARN_NEW" | "RECALL";

const TO_PRISMA: Record<VoiceMode, PrismaVoiceMode> = {
  scenario: "SCENARIO",
  interview: "INTERVIEW",
  exercise: "EXERCISE",
  "learn-new": "LEARN_NEW",
  recall: "RECALL",
};

const FROM_PRISMA: Record<PrismaVoiceMode, VoiceMode> = {
  SCENARIO: "scenario",
  INTERVIEW: "interview",
  EXERCISE: "exercise",
  LEARN_NEW: "learn-new",
  RECALL: "recall",
};

export function voiceModeToPrisma(mode: VoiceMode): PrismaVoiceMode {
  return TO_PRISMA[mode];
}

export function voiceModeFromPrisma(mode: PrismaVoiceMode): VoiceMode {
  return FROM_PRISMA[mode];
}
