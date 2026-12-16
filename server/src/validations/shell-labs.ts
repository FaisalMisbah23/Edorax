import { z } from "zod";

// Hosted shell labs (routes/v1/shell-labs.ts). The lab and its checks come from this server's own
// database, never from the browser: the page only names the steps to check.

/** POST /shell-labs/hosted/sessions/:id/check */
export const hostedCheckBody = z.object({
  stepIds: z.array(z.string().min(1).max(80)).min(1, "Name a step to check.").max(50),
  /** False skips the lab's listed mistakes for failing steps (the page's quiet live check). */
  mistakes: z.boolean().default(true),
});
export type HostedCheckBody = z.infer<typeof hostedCheckBody>;

/** A terminal dimension, clamped into a sensible range. Left out, the lab machines pick one. */
const size = (low: number, high: number) =>
  z
    .number()
    .int()
    .optional()
    .transform((value) => (value === undefined ? undefined : Math.min(high, Math.max(low, value))));

/** POST /shell-labs/hosted/sessions/:id/terminal */
export const hostedTerminalBody = z.object({
  cols: size(20, 400),
  rows: size(5, 200),
});
export type HostedTerminalBody = z.infer<typeof hostedTerminalBody>;
