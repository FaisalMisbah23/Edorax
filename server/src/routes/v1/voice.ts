import { Router } from "express";
import * as voice from "../../controllers/voice.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { userRateLimit } from "../../middlewares/rate-limit.js";
import { requireVerified } from "../../middlewares/require-verified.js";
import { validate, validateBody, validateParams, validateQuery } from "../../middlewares/validate.js";
import {
  listVoiceSessionsQuery,
  startVoiceSessionBody,
  voiceLiveTokenBody,
  voiceSessionParams,
  voiceSyncTurnsBody,
  voiceTranscribeBody,
  voiceTtsBody,
  voiceTurnBody,
} from "../../validations/voice.js";

const router = Router();
const learner = [authenticate, requireVerified] as const;

router.get("/status", ...learner, voice.status);
router.get("/sessions", ...learner, validateQuery(listVoiceSessionsQuery), voice.listSessions);
router.post(
  "/sessions",
  ...learner,
  validateBody(startVoiceSessionBody),
  userRateLimit({
    scope: "voice-start",
    max: 12,
    message: "Too many voice sessions started. Please wait a minute.",
  }),
  voice.createSession
);
router.get("/sessions/:sessionId", ...learner, validateParams(voiceSessionParams), voice.getSession);
router.post(
  "/sessions/:sessionId/turn",
  ...learner,
  validate({ params: voiceSessionParams, body: voiceTurnBody }),
  userRateLimit({
    scope: "voice-turn",
    max: 24,
    message: "You are sending voice turns quickly. Please pause for a moment.",
  }),
  voice.sendTurn
);
router.post(
  "/sessions/:sessionId/finish",
  ...learner,
  validateParams(voiceSessionParams),
  userRateLimit({
    scope: "voice-finish",
    max: 12,
    message: "Please wait a moment before finishing another session.",
  }),
  voice.finishSession
);
router.post("/sessions/:sessionId/abandon", ...learner, validateParams(voiceSessionParams), voice.abandonSession);
router.post(
  "/sessions/:sessionId/live-token",
  ...learner,
  validate({ params: voiceSessionParams, body: voiceLiveTokenBody }),
  userRateLimit({
    scope: "voice-live-token",
    max: 12,
    message: "Too many live voice sessions started. Please wait a minute.",
  }),
  voice.issueLiveToken
);
router.post(
  "/sessions/:sessionId/sync",
  ...learner,
  validate({ params: voiceSessionParams, body: voiceSyncTurnsBody }),
  userRateLimit({
    scope: "voice-sync",
    max: 60,
    message: "Too many transcript sync requests. Please wait a moment.",
  }),
  voice.syncLiveTurns
);
router.post(
  "/tts",
  ...learner,
  validateBody(voiceTtsBody),
  userRateLimit({
    scope: "voice-tts",
    max: 20,
    message: "Too many speech synthesis requests. Please wait a moment.",
  }),
  voice.synthesizeTts
);
router.post(
  "/transcribe",
  ...learner,
  validateBody(voiceTranscribeBody),
  userRateLimit({
    scope: "voice-transcribe",
    max: 20,
    message: "Too many voice recordings sent. Please wait a moment.",
  }),
  voice.transcribeAudio
);

export default router;
