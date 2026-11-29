import { raw, Router } from "express";
import * as help from "../../controllers/help.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { userRateLimit } from "../../middlewares/rate-limit.js";
import { MAX_HELP_ATTACHMENT_BYTES } from "../../services/help/attachments.js";
import { requireVerified } from "../../middlewares/require-verified.js";
import {
  validate,
  validateBody,
  validateParams,
} from "../../middlewares/validate.js";
import {
  attachmentParams,
  askFromChapterBody,
  lessonReportBody,
  replyBody,
  threadParams,
} from "../../validations/help.js";

// Learner ⇄ mentor conversations. Mentors read and act on threads through the
// same endpoints; the service decides what each role may do.
const router = Router();

router.use(authenticate, requireVerified);

router.post(
  "/attachments",
  userRateLimit({ scope: "help-attachment", max: 30, windowMs: 60 * 60 * 1000, message: "Too many screenshots. Try again in a little while." }),
  raw({ type: ["image/png", "image/jpeg", "image/webp", "image/gif"], limit: MAX_HELP_ATTACHMENT_BYTES }),
  help.uploadAttachment,
);
router.get("/attachments/:attachmentId", validateParams(attachmentParams), help.readAttachment);
router.get("/threads", help.list);
router.post("/threads", validateBody(askFromChapterBody), help.ask);
router.post("/reports", validateBody(lessonReportBody), help.reportLesson);
router.get("/threads/:threadId", validateParams(threadParams), help.detail);
router.post(
  "/threads/:threadId/seen",
  validateParams(threadParams),
  help.markSeen,
);
router.post(
  "/threads/:threadId/messages",
  validate({ params: threadParams, body: replyBody }),
  help.postMessage,
);
router.post(
  "/threads/:threadId/resolve",
  validateParams(threadParams),
  help.resolve,
);
router.post(
  "/threads/:threadId/reopen",
  validateParams(threadParams),
  help.reopen,
);

export default router;
