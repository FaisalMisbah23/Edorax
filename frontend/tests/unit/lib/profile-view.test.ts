import { describe, expect, it } from "vitest";
import type { AchievementView } from "../../../src/shared/api/public-profile";
import { achievementProgressCopy, careerNodeState, careerRequirementLine, featuredAchievements, monthYear, nextStepCopy, promotionLine, rankPhrase, standingTiles } from "../../../src/lib/profile-view";

function achievement(id: string, progress: number, tier: number, nextTarget: number | null): AchievementView {
  return {
    id,
    title: id,
    description: "",
    category: "courses",
    icon: "book",
    value: 1,
    tier,
    nextTarget,
    progress,
    tiers: [{ label: "Bronze", target: 1 }],
    earnedCredits: 0,
    nextReward: null,
  };
}

describe("careerNodeState", () => {
  it("marks tiers before, at, right after and beyond the current one", () => {
    expect([0, 1, 2, 3].map((index) => careerNodeState(index, 1))).toEqual(["done", "current", "next", "locked"]);
  });
});

describe("careerRequirementLine", () => {
  it("describes the starting tier and a gated tier", () => {
    expect(careerRequirementLine({ courses: 0, minScore: 0 })).toBe("Where every learner starts.");
    expect(careerRequirementLine({ courses: 5, minScore: 72 })).toBe("5 courses · 72% average");
  });
});

describe("nextStepCopy", () => {
  const mid = { courses: 5, minScore: 72 };

  it("states the rule without the learner's numbers", () => {
    expect(nextStepCopy("MID", mid, null)).toBe("Mid needs 5 completed courses and a 72% average quiz score.");
  });

  it("names the remaining courses and the score gap", () => {
    expect(nextStepCopy("MID", mid, { completedCourses: 2, avgScore: 65 })).toBe(
      "Complete 3 more courses and raise your average quiz score from 65% to 72%.",
    );
  });

  it("asks to keep the score when only courses are missing", () => {
    expect(nextStepCopy("MID", mid, { completedCourses: 4, avgScore: 80 })).toBe(
      "Complete 1 more course and keep your average quiz score at 72% or higher.",
    );
  });

  it("says the requirements are met when nothing is missing", () => {
    expect(nextStepCopy("MID", mid, { completedCourses: 5, avgScore: 80 })).toMatch(/^You meet the Mid requirements/);
  });
});

describe("featuredAchievements", () => {
  it("picks the two closest to their next tier and skips maxed ones", () => {
    const list = [achievement("a", 0.2, 0, 10), achievement("maxed", 1, 0, null), achievement("b", 0.75, 1, 5), achievement("c", 0.5, -1, 3)];
    expect(featuredAchievements(list).map((a) => a.id)).toEqual(["b", "c"]);
  });

  it("puts achievements with credits to claim first, even when maxed", () => {
    const list = [achievement("a", 0.2, 0, 10), achievement("maxed", 1, 0, null), achievement("b", 0.75, 1, 5)];
    expect(featuredAchievements(list, 2, new Set(["maxed", "a"])).map((x) => x.id)).toEqual(["maxed", "a"]);
  });
});

describe("monthYear", () => {
  it("formats in UTC and tolerates bad input", () => {
    expect(monthYear("2026-10-01T00:30:00.000Z")).toBe("Oct 2026");
    expect(monthYear("not a date")).toBe("");
  });
});

describe("achievementProgressCopy", () => {
  const leagueTiers = [
    { label: "Silver", target: 1 },
    { label: "Gold", target: 2 },
    { label: "Platinum", target: 3 },
    { label: "Diamond", target: 4 },
  ];

  it("formats numeric progress and maxed achievements", () => {
    expect(achievementProgressCopy({ ...achievement("chapters", 0.3, 0, 10), value: 3 })).toBe("3 / 10");
    expect(achievementProgressCopy(achievement("chapters", 1, 7, null))).toBe("All tiers reached");
  });

  it("formats league progress using tier names instead of raw indices", () => {
    expect(
      achievementProgressCopy({
        ...achievement("league", 0, -1, 1),
        value: 0,
        tiers: leagueTiers,
      }),
    ).toBe("Bronze → Silver");
    expect(
      achievementProgressCopy({
        ...achievement("league", 0, 0, 2),
        value: 1,
        tiers: leagueTiers,
      }),
    ).toBe("Silver → Gold");
  });
});

describe("profile header standing", () => {
  const records = {
    longestStreakDays: 11, bestWeeklyXp: null, mostXpInADay: null,
    bestLeagueFinish: { rank: 1, tier: "BRONZE" as const, weekKey: "2026-11-23" },
    highestLeagueTier: "SILVER" as const, bestWeekChapters: null, mostStudyMinutesInADay: null,
    longestSessionMinutes: 0, perfectQuizzes: 0, activeDays: 4,
  };

  it("says Top N% only in the top half of a big board", () => {
    expect(rankPhrase(3, 41)).toBe("Top 8%");
    expect(rankPhrase(1, 5000)).toBe("Top 1%");
    expect(rankPhrase(30, 41)).toBe("#30");
    expect(rankPhrase(2, 6)).toBe("#2");
  });

  it("tells how close the next league is", () => {
    const league = { tier: "SILVER" as const, rank: 7, groupSize: 27, promotionZone: 5, nextTier: "GOLD" as const };
    expect(promotionLine(league)).toBe("2 spots from Gold");
    expect(promotionLine({ ...league, rank: 6 })).toBe("1 spot from Gold");
    expect(promotionLine({ ...league, rank: 2 })).toBe("In the promotion zone");
    expect(promotionLine({ ...league, nextTier: null })).toBe("Top league");
  });

  it("reads each cell as a sentence, proudest first, at most four", () => {
    const tiles = standingTiles(
      { allTime: { rank: 3, total: 41 }, league: { tier: "SILVER", rank: 2, groupSize: 27, promotionZone: 5, nextTier: "GOLD" }, topThreeFinishes: 3 },
      records,
    );
    expect(tiles.map((t) => `${t.value} ${t.label}`)).toEqual(["Top 8% of all learners", "#2 in Silver league", "1st league win", "3 podium finishes"]);
    expect(tiles[2]!.sub).toBe("Bronze, week of Nov 23");
  });

  it("shows no rank for a learner who is not on the leaderboards", () => {
    expect(standingTiles(null, records)).toEqual([]);
  });
});
