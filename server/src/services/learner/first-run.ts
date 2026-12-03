import type { Prisma } from "../../generated/prisma/index.js";
import { prisma } from "../../db/prisma.js";
import type { FirstRunInput } from "../../shared/api/learner.js";

/**
 * Save the first-run screen. Picking a course and closing it both mark it done, so the home
 * screen never shows it again.
 */
export async function saveFirstRun(userId: string, input: FirstRunInput): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { firstRun: input as Prisma.InputJsonValue, firstRunAt: new Date() },
  });
}
