import type { WeeklyGoalInput } from "../../shared/api/learner.js";
import { queueMilestoneKudos } from "../kudos/service.js";
import { kudosForStreak } from "../kudos/milestones.js";
import { STREAK_MILESTONES, type StreakMilestone } from "../../shared/lib/streak.js";
import { prisma } from "../../db/prisma.js";

export async function setWeeklyGoal(userId: string, goal: WeeklyGoalInput) {
  const period = goal.period ?? "WEEKLY";
  await prisma.user.update({
    where: { id: userId },
    data: {
      goalPeriod: period,
      weeklyGoalKind: goal.kind,
      weeklyGoalTarget: goal.target,
      weeklyGoalNote: goal.note?.trim() || null,
      ...(goal.dailyReminder !== undefined ? { weeklyGoalReminderEnabled: goal.dailyReminder } : {}),
    },
  });
}

export async function clearWeeklyGoal(userId: string) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      goalPeriod: null,
      weeklyGoalKind: null,
      weeklyGoalTarget: null,
      weeklyGoalNote: null,
      weeklyGoalReminderEnabled: false,
      weeklyGoalReminderSentOn: null,
    },
  });
}

/** Reaching a milestone also marks every smaller one as celebrated. */
export async function acknowledgeStreakMilestone(userId: string, milestone: StreakMilestone) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { celebratedStreakMilestones: true } });
  const recorded = new Set<number>(row?.celebratedStreakMilestones ?? []);
  for (const reached of STREAK_MILESTONES) {
    if (reached <= milestone) recorded.add(reached);
  }
  await prisma.user.update({ where: { id: userId }, data: { celebratedStreakMilestones: [...recorded] } });
  // 7, 30, 100 and 365 days also earn kudos, once each.
  queueMilestoneKudos(() => kudosForStreak(userId, milestone));
}
