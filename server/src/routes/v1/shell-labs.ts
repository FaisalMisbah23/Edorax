import { Router } from "express";
import * as shellLabs from "../../controllers/shell-labs.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { userRateLimit } from "../../middlewares/rate-limit.js";
import { requireVerified } from "../../middlewares/require-verified.js";
import { validateBody } from "../../middlewares/validate.js";
import { hostedCheckBody, hostedTerminalBody } from "../../validations/shell-labs.js";

// Shell labs for the signed-in desktop app. The app runs the checks, so the whole
// lab (checks and solutions) is sent, as the bundled files were before.
const router = Router();

// Public: names, summaries and step goals only, so the website can list the labs before sign-in.
router.get("/public", shellLabs.listPublic);

router.use(authenticate, requireVerified);

// Hosted labs run on Community Cloud's lab machines, which cost money while they run, so each
// learner has limits: starts, checks (the lab page checks the open step every few seconds) and
// terminals (one per connection, more when the connection drops).
const hostedStartLimiter = userRateLimit({
  scope: "hosted-lab-start",
  max: 10,
  windowMs: 10 * 60_000,
  message: "You started labs many times in a few minutes. Please wait a moment and try again.",
});
const hostedCheckLimiter = userRateLimit({ scope: "hosted-lab-check", max: 40 });
const hostedTerminalLimiter = userRateLimit({ scope: "hosted-lab-terminal", max: 20 });

router.get("/version", shellLabs.version);
router.get("/browser/:slug", shellLabs.browserLab);
router.get("/hosted/labs/:slug", shellLabs.hostedLab);
router.post("/hosted/labs/:slug/start", hostedStartLimiter, shellLabs.startHosted);
router.get("/hosted/sessions/:id", shellLabs.hostedStatus);
router.post("/hosted/sessions/:id/check", hostedCheckLimiter, validateBody(hostedCheckBody), shellLabs.checkHosted);
router.post("/hosted/sessions/:id/terminal", hostedTerminalLimiter, validateBody(hostedTerminalBody), shellLabs.hostedTerminal);
router.delete("/hosted/sessions/:id", shellLabs.stopHosted);
router.get("/progress", shellLabs.progress);
router.put("/progress/:slug", shellLabs.saveProgress);
router.get("/", shellLabs.list);

export default router;
