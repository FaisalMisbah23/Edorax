// For a learning platform's server. The browser part is "@community-cloud/labs/browser".
export { LabsClient } from "./client.js";
export type { LabsClientOptions, WaitOptions } from "./client.js";
export { LabsError, errorFromResponse } from "./errors.js";
export type { LabsErrorCode } from "./errors.js";
export { LIMITS } from "./types.js";
export type * from "./types.js";
export { CHECK_SECONDS, HostedLabs, checkLab, runSteps, sessionView, toSessionRequest } from "./edorax.js";
export { solutionRuns, verifyLab } from "./verify.js";
export type { VerifyOptions, VerifyResult } from "./verify.js";
export type {
  EdoraxCheck,
  EdoraxExtraMachine,
  EdoraxLab,
  EdoraxMachine,
  EdoraxMistake,
  EdoraxStep,
  HostedLabsOptions,
  SessionOptions,
  SessionView,
  StepResult,
} from "./edorax.js";
