// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
import type { VoiceMode } from "./modes";
import type { VoiceBoard, VoiceSessionSummary, VoiceTurn } from "./schema";

export type VoiceSessionStatus = "ACTIVE" | "FINISHED" | "ABANDONED";

export type VoiceStatusResponse = {
  available: boolean;
  source: "byok" | "platform" | "none";
  ttsAvailable: boolean;
  sttAvailable?: boolean;
  liveAvailable?: boolean;
  remainingTurns: number | null;
  dailyLimit: number | null;
  maxMinutes: number;
};

export type VoiceTranscribeResponse = {
  text: string;
};

export type VoiceLiveTokenResponse = {
  token: string;
  model: string;
  wsUrl: string;
  transcribeModel?: string;
  transcribeWsUrl?: string;
  voiceName: string;
  expiresAt: string;
  openingPrompt: string;
};

export type VoiceSessionView = {
  id: string;
  mode: VoiceMode;
  status: VoiceSessionStatus;
  title: string;
  topic: string | null;
  courseId: string | null;
  chapterId: string | null;
  blockId: string | null;
  transcript: VoiceTurn[];
  board: VoiceBoard | null;
  turnCount: number;
  maxTurns: number;
  maxDurationSeconds: number;
  elapsedSeconds: number;
  limitReached: boolean;
  canFinish: boolean;
  summary: VoiceSessionSummary | null;
  startedAt: string;
  finishedAt: string | null;
};

export type VoiceSessionResult = {
  session: VoiceSessionView;
};

export type VoiceSessionListResponse = {
  sessions: VoiceSessionView[];
};

export type VoiceStreamEvent =
  | { type: "delta"; text: string }
  | { type: "sentence"; text: string }
  | { type: "board"; board: VoiceBoard }
  | { type: "done"; session: VoiceSessionView }
  | { type: "error"; code: string; message: string };
