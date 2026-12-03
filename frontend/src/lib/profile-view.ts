import type { AchievementView, ProfileRecords, ProfileStanding } from "@/shared/api/public-profile";
import type { CareerRequirement, CareerTier } from "@/shared/api/gamification";
import { CAREER_TIER_LABELS } from "@/shared/gamification/career";
import { LEAGUE_TIER_LABELS, LEAGUE_TIER_ORDER } from "@/shared/gamification/leagues";

// Pure presentation helpers for the profile page, kept apart from the JSX so they can be tested.

export type CareerNodeState = "done" | "current" | "next" | "locked";

export function careerNodeState(index: number, currentIndex: number): CareerNodeState {
  if (index < currentIndex) return "done";
  if (index === currentIndex) return "current";
  return index === currentIndex + 1 ? "next" : "locked";
}

/** "5 courses · 72% average", or a starter line for the first tier. */
export function careerRequirementLine(requirement: CareerRequirement): string {
  if (requirement.courses === 0 && requirement.minScore === 0) return "Where every learner starts.";
  const courses = `${requirement.courses} ${requirement.courses === 1 ? "course" : "courses"}`;
  return requirement.minScore > 0 ? `${courses} · ${requirement.minScore}% average` : courses;
}

/**
 * What the learner still needs for the next tier. With the owner's own numbers it names the gap;
 * without them (the public page, which never carries the quiz average) it states the rule.
 */
export function nextStepCopy(
  next: CareerTier,
  requirement: CareerRequirement,
  mastery: { completedCourses: number; avgScore: number } | null,
): string {
  const label = CAREER_TIER_LABELS[next];
  if (!mastery) {
    return `${label} needs ${requirement.courses} completed ${requirement.courses === 1 ? "course" : "courses"} and a ${requirement.minScore}% average quiz score.`;
  }
  const remaining = Math.max(0, requirement.courses - mastery.completedCourses);
  const parts: string[] = [];
  if (remaining > 0) parts.push(`complete ${remaining} more ${remaining === 1 ? "course" : "courses"}`);
  if (mastery.avgScore < requirement.minScore) {
    parts.push(`raise your average quiz score from ${mastery.avgScore}% to ${requirement.minScore}%`);
  } else if (remaining > 0) {
    parts.push(`keep your average quiz score at ${requirement.minScore}% or higher`);
  }
  if (parts.length === 0) return `You meet the ${label} requirements. Your tier updates when you next finish a course.`;
  const sentence = parts.join(" and ");
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}

/**
 * The achievements to show large: ones with credits waiting to be claimed first, then those closest
 * to their next tier. Maxed ones with nothing to claim are left out.
 */
export function featuredAchievements(achievements: AchievementView[], count = 2, claimable: ReadonlySet<string> = new Set()): AchievementView[] {
  return achievements
    .filter((achievement) => achievement.nextTarget !== null || claimable.has(achievement.id))
    .map((achievement, order) => ({ achievement, order, claim: claimable.has(achievement.id) ? 1 : 0 }))
    .sort(
      (a, b) =>
        b.claim - a.claim || b.achievement.progress - a.achievement.progress || b.achievement.tier - a.achievement.tier || a.order - b.order,
    )
    .slice(0, count)
    .map(({ achievement }) => achievement);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Oct 2026" from an ISO timestamp, in UTC so the server and browser agree. */
export function monthYear(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** "Oct 26" from a "2026-10-26" day or week key. */
export function shortDate(key: string): string {
  const [, month, day] = key.split("-");
  return `${MONTHS[Number(month) - 1] ?? month} ${Number(day)}`;
}

/** Human-readable progress copy for an achievement card, turning raw league indices into tier names. */
export function achievementProgressCopy(a: AchievementView): string {
  if (a.nextTarget === null) return "All tiers reached";
  if (a.id === "league") {
    const currentTier = LEAGUE_TIER_ORDER[Math.max(0, Math.min(LEAGUE_TIER_ORDER.length - 1, a.value))] ?? "BRONZE";
    const currentLabel = LEAGUE_TIER_LABELS[currentTier];
    const nextLabel = a.tiers.find((t) => t.target === a.nextTarget)?.label ?? LEAGUE_TIER_LABELS[LEAGUE_TIER_ORDER[a.nextTarget] ?? "DIAMOND"];
    return `${currentLabel} → ${nextLabel}`;
  }
  return `${a.value} / ${a.nextTarget}`;
}

export type StandingTile = { key: string; value: string; label: string; sub: string };

/**
 * A rank as people like to hear it. "Top 8%" when the learner is in the top half of a board big
 * enough for a percent to mean something. Otherwise the plain place ("#30"), never "Top 73%":
 * a big percent reads as a failure, and the header is there to show what the learner has earned.
 */
export function rankPhrase(rank: number, total: number): string {
  const percent = Math.max(1, Math.ceil((rank / total) * 100));
  return total >= 20 && percent <= 50 ? `Top ${percent}%` : `#${rank}`;
}

/** How close the next league is: a near goal pulls harder than a far one. */
export function promotionLine(league: NonNullable<ProfileStanding["league"]>): string {
  if (!league.nextTier) return "Top league";
  if (league.promotionZone > 0 && league.rank <= league.promotionZone) return `In the promotion zone`;
  if (league.promotionZone <= 0) return "Keep earning XP this week";
  const gap = league.rank - league.promotionZone;
  return `${gap} ${gap === 1 ? "spot" : "spots"} from ${LEAGUE_TIER_LABELS[league.nextTier]}`;
}

/**
 * The profile header's strip: what the learner has earned against other learners, proudest
 * first, at most four. Each reads as a sentence, number first ("Top 8%" "of all learners").
 * Empty when there is no rank to show (hidden, not on the boards, nothing yet).
 */
export function standingTiles(standing: ProfileStanding | null, records: ProfileRecords | null): StandingTile[] {
  const tiles: StandingTile[] = [];
  if (standing?.allTime) {
    const { rank, total } = standing.allTime;
    const phrase = rankPhrase(rank, total);
    tiles.push(phrase.startsWith("Top")
      ? { key: "all-time", value: phrase, label: "of all learners", sub: `#${rank} of ${total} by XP` }
      : { key: "all-time", value: phrase, label: `of ${total} learners`, sub: "By lifetime XP" });
  }
  if (standing?.league) {
    const { tier, rank } = standing.league;
    tiles.push({ key: "league", value: `#${rank}`, label: `in ${LEAGUE_TIER_LABELS[tier]} league`, sub: promotionLine(standing.league) });
  }
  const best = records?.bestLeagueFinish;
  if (standing && best) {
    tiles.push(best.rank === 1
      ? { key: "best", value: "1st", label: "league win", sub: `${LEAGUE_TIER_LABELS[best.tier]}, week of ${shortDate(best.weekKey)}` }
      : { key: "best", value: `#${best.rank}`, label: "best league finish", sub: `${LEAGUE_TIER_LABELS[best.tier]}, week of ${shortDate(best.weekKey)}` });
  }
  if (standing && standing.topThreeFinishes > 0) {
    const n = standing.topThreeFinishes;
    tiles.push({ key: "top3", value: String(n), label: n === 1 ? "podium finish" : "podium finishes", sub: "Top 3 on a course board" });
  }
  if (standing && !best && records?.highestLeagueTier) {
    tiles.push({ key: "highest", value: LEAGUE_TIER_LABELS[records.highestLeagueTier], label: "highest league", sub: "Reached so far" });
  }
  return tiles.slice(0, 4);
}
