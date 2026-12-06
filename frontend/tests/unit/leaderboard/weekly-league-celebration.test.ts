import { describe, expect, it } from "vitest";
import type { LeaderboardHubView, LeagueInfo } from "@/shared/api/gamification";
import {
  personalBestCelebrationFor,
  weeklyLeagueCelebrationFor,
} from "@/components/learn/leaderboard/weekly-league-celebration";

function readyView(overrides: Partial<Extract<LeaderboardHubView, { status: "ready" }>> = {}): Extract<LeaderboardHubView, { status: "ready" }> {
  return {
    status: "ready",
    category: "weekly_xp",
    scope: "global",
    courseId: null,
    courseTitle: null,
    metricLabel: "XP",
    weekStart: "2026-11-30",
    resetsAt: "2026-12-07T00:00:00.000Z",
    groupSize: 12,
    you: { rank: 5, score: 150, bestScore: 300 },
    entries: [],
    lastWeek: null,
    league: null,
    ...overrides,
  };
}

function leagueInfo(overrides: Partial<LeagueInfo> = {}): LeagueInfo {
  return {
    tier: "SILVER",
    nextTier: "GOLD",
    prevTier: "BRONZE",
    rank: 5,
    groupSize: 12,
    promotionZone: 3,
    demotionZone: 10,
    goal: 200,
    goalMet: false,
    inPromotionZone: false,
    promotionPath: null,
    recovery: null,
    lastWeek: null,
    ...overrides,
  };
}

describe("weeklyLeagueCelebrationFor", () => {
  it("builds large promotion rewards for Monday rank and goal promotions", () => {
    const byRank = weeklyLeagueCelebrationFor(
      readyView({ league: leagueInfo({ lastWeek: { outcome: "PROMOTED", fromTier: "BRONZE" } }) })
    );
    expect(byRank?.key).toBe("league-promo:2026-11-30:PROMOTED");
    expect(byRank?.reward).toMatchObject({
      size: "large",
      title: "Promoted to Silver League",
      action: { label: "View league", href: "/leaderboard" },
    });
    expect(byRank?.reward.description).toContain("promotion zone");

    const byTarget = weeklyLeagueCelebrationFor(
      readyView({ league: leagueInfo({ lastWeek: { outcome: "PROMOTED_TARGET", fromTier: "BRONZE" } }) }),
      { onLeaderboard: true }
    );
    expect(byTarget?.reward.description).toContain("weekly XP goal");
    expect(byTarget?.reward.action).toBeUndefined();

    const byBoth = weeklyLeagueCelebrationFor(
      readyView({ league: leagueInfo({ lastWeek: { outcome: "PROMOTED_BOTH", fromTier: "BRONZE" } }) })
    );
    expect(byBoth?.reward.description).toContain("promotion zone and hitting your weekly goal");
  });

  it("celebrates finishing in last week's top 3", () => {
    const podium = weeklyLeagueCelebrationFor(
      readyView({
        lastWeek: {
          weekStart: "2026-11-23",
          winners: [{ rank: 2, name: "You", score: 420, isYou: true }],
        },
      })
    );
    expect(podium?.key).toBe("last-week-podium:2026-11-23:2");
    expect(podium?.reward).toMatchObject({
      size: "large",
      title: "You finished #2 last week",
    });
    expect(podium?.reward.description).toContain("420 XP");
  });

  it("celebrates League Shield and Recovery Quest saves with medium size", () => {
    const shield = weeklyLeagueCelebrationFor(
      readyView({ league: leagueInfo({ tier: "GOLD", lastWeek: { outcome: "SHIELD_HELD", fromTier: "GOLD" } }) })
    );
    expect(shield?.reward).toMatchObject({ size: "medium", title: "Gold League held" });
    expect(shield?.reward.description).toContain("League Shield");

    const recovery = weeklyLeagueCelebrationFor(
      readyView({ league: leagueInfo({ tier: "GOLD", lastWeek: { outcome: "RECOVERY_HELD", fromTier: "GOLD" } }) })
    );
    expect(recovery?.reward).toMatchObject({ size: "medium", title: "Gold League held" });
    expect(recovery?.reward.description).toContain("recovery quest");
  });

  it("returns null for HELD, DEMOTED, or missing reset outcomes", () => {
    expect(weeklyLeagueCelebrationFor(null)).toBeNull();
    expect(
      weeklyLeagueCelebrationFor(readyView({ league: leagueInfo({ lastWeek: { outcome: "HELD", fromTier: "SILVER" } }) }))
    ).toBeNull();
    expect(
      weeklyLeagueCelebrationFor(readyView({ league: leagueInfo({ lastWeek: { outcome: "DEMOTED", fromTier: "GOLD" } }) }))
    ).toBeNull();
  });
});

describe("personalBestCelebrationFor", () => {
  it("returns a celebration only when score strictly beats a positive prior best", () => {
    expect(personalBestCelebrationFor(readyView({ you: { rank: 1, score: 350, bestScore: 300 } }))).toEqual({
      key: "personal-best:weekly_xp:global:global:2026-11-30",
      message: "New personal best! 350 XP.",
    });
    expect(personalBestCelebrationFor(readyView({ you: { rank: 2, score: 300, bestScore: 300 } }))).toBeNull();
    expect(personalBestCelebrationFor(readyView({ you: { rank: 1, score: 100, bestScore: 0 } }))).toBeNull();
    expect(personalBestCelebrationFor(readyView({ you: { rank: 1, score: 100, bestScore: null } }))).toBeNull();
  });
});
