import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { AppError, NotFoundError } from "../utils/errors.js";
import {
  HostedLabs,
  LabsClient,
  LabsError,
  checkLab,
  type EdoraxLab,
  type SessionView,
  type StepResult,
} from "../vendor/community-cloud-labs/index.js";
import { runsInBrowser, toPublicShellLab, type PublicShellLab } from "./shell-labs-public.js";
import { listActiveShellLabs, shellLabHash } from "./shell-labs.service.js";

// Hosted shell labs: a lab that needs more than a browser tab (Docker, Kubernetes, more machines,
// a firewall) runs on Community Cloud's lab machines instead of the learner's computer. The page
// gets a terminal; the checks run here, through the Labs API, so the passed steps are saved from
// results this server saw. Off unless CC_LABS_URL and CC_LABS_KEY are set (config/env.ts).

export function hostedLabsEnabled(): boolean {
  return Boolean(env.CC_LABS_URL && env.CC_LABS_KEY);
}

/** Whether a published lab runs hosted: hosting is on, the browser cannot run it, and Community Cloud can. */
export function runsHosted(lab: Record<string, unknown>): boolean {
  return hostedLabsEnabled() && !runsInBrowser(lab) && checkLab(lab as unknown as EdoraxLab).length === 0;
}

/** The public catalogue, each lab marked with whether it runs on the lab machines. */
export async function listPublicShellLabsWithHosting(): Promise<(PublicShellLab & { hosted: boolean })[]> {
  return (await listActiveShellLabs()).map((lab) => ({ ...toPublicShellLab(lab), hosted: runsHosted(lab) }));
}

async function findHostedLab(slug: string): Promise<EdoraxLab | null> {
  const row = await prisma.shellLab.findFirst({ where: { slug, active: true }, select: { data: true } });
  const lab = row?.data as Record<string, unknown> | undefined;
  return lab && runsHosted(lab) ? (lab as unknown as EdoraxLab) : null;
}

/** Adds steps the server saw pass to the learner's saved progress. */
async function savePassed(userId: string, slug: string, stepIds: string[]): Promise<void> {
  const row = await prisma.shellLabProgress.findUnique({ where: { userId_labSlug: { userId, labSlug: slug } }, select: { steps: true } });
  const steps = [...new Set([...(row?.steps ?? []), ...stepIds])];
  await prisma.shellLabProgress.upsert({
    where: { userId_labSlug: { userId, labSlug: slug } },
    create: { userId, labSlug: slug, steps },
    update: { steps },
  });
}

let hosted: { url: string; key: string; labs: HostedLabs } | null = null;

function service(): HostedLabs {
  const url = env.CC_LABS_URL;
  const key = env.CC_LABS_KEY;
  if (!url || !key) throw new AppError("Hosted labs are not set up on this server.", 503, "HOSTED_LABS_OFF");
  if (hosted?.url !== url || hosted.key !== key) {
    const labs = new HostedLabs({
      client: new LabsClient({ baseUrl: url, key }),
      findLab: findHostedLab,
      versionOf: (lab) => shellLabHash(lab).slice(0, 16),
      onPassed: savePassed,
    });
    hosted = { url, key, labs };
  }
  return hosted.labs;
}

/** The Labs API's errors as this API's own: same status, a stable code, a message a person can read. */
async function call<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof LabsError) {
      // 401 or 403 from the Labs API means this server's key is wrong or revoked: a setup problem
      // to fix here, not the learner's, so it is reported as one and not passed on as a sign-in error.
      if (error.status === 401 || error.status === 403) {
        throw new AppError("The lab machines are not available right now.", 502, "LABS_NOT_SET_UP", { isOperational: false, cause: error });
      }
      const status = error.status >= 400 && error.status < 600 ? error.status : 502;
      // "No room right now" (503) and "too many sessions" (429) are expected: the learner sees the message.
      throw new AppError(error.message, status, `LABS_${error.code.toUpperCase()}`, { isOperational: status < 500 || status === 503, cause: error });
    }
    throw new AppError("The lab machines cannot be reached right now.", 502, "LABS_UNREACHABLE", { isOperational: false, cause: error });
  }
}

/**
 * One hosted lab for the lab page: everything the page shows, but no check scripts, mistake
 * scripts or solutions. Those stay on this server, which runs the checks.
 */
export async function hostedShellLab(slug: string): Promise<Record<string, unknown>> {
  const lab = (await findHostedLab(slug)) as unknown as Record<string, unknown> | null;
  if (!lab) throw new NotFoundError("This lab does not run on the lab machines");
  const steps = Array.isArray(lab.steps) ? (lab.steps as Record<string, unknown>[]) : [];
  const { setup: _setup, boot: _boot, shutdown: _shutdown, machines: _machines, ...rest } = lab;
  return {
    ...rest,
    steps: steps.map(({ solution: _solution, mistakes: _mistakes, checks, ...step }) => ({
      ...step,
      checks: Array.isArray(checks)
        ? (checks as Record<string, unknown>[]).map((check) => ({ id: check.id, label: check.label, run: "", fail: check.fail }))
        : undefined,
    })),
  };
}

export const startHostedLab = (userId: string, slug: string): Promise<SessionView> => call(() => service().start(userId, slug));

export const hostedLabStatus = (userId: string, sessionId: string): Promise<SessionView> => call(() => service().status(userId, sessionId));

/** Runs these steps' checks on the lab machines (validations/shell-labs.ts bounds the list). */
export const checkHostedLab = (userId: string, sessionId: string, stepIds: string[], mistakes: boolean): Promise<StepResult[]> =>
  call(() => service().check(userId, sessionId, stepIds, { mistakes }));

export const hostedLabTerminal = (userId: string, sessionId: string, size: { cols?: number; rows?: number }): Promise<{ url: string }> =>
  call(() => service().terminal(userId, sessionId, size));

export const stopHostedLab = (userId: string, sessionId: string): Promise<void> => call(() => service().stop(userId, sessionId));
