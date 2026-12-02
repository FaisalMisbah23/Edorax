"use client";

import { useEffect, useRef, useState } from "react";
import { ShieldCheck, Trophy } from "lucide-react";
import { toast } from "@/components/ui/app-toast";
import { celebrate } from "@/lib/celebrate";
import { RewardCelebrationDialog, type RewardCelebration } from "@/components/rewards/reward-celebration-dialog";
import { LEAGUE_TIER_LABELS, nextLeagueTier } from "@/shared/gamification/leagues";
import type { LeaderboardHubView } from "@/shared/api/gamification";
import { formatScore } from "./leaderboard-format";

const STORAGE_PREFIX = "buildment:weekly-celebration:";
const MODAL_SELECTOR = "dialog[open], [role='dialog'][aria-modal='true']";

function hasSeen(key: string): boolean {
  try {
    return window.localStorage.getItem(STORAGE_PREFIX + key) === "1";
  } catch {
    return false;
  }
}

function markSeen(key: string): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, "1");
  } catch {
    /* Private mode or full storage: best effort only. */
  }
}

export function weeklyLeagueCelebrationFor(
  view: LeaderboardHubView | null,
  options: { onLeaderboard?: boolean } = {}
): { key: string; reward: RewardCelebration } | null {
  if (!view || view.status !== "ready" || !view.weekStart) return null;

  const action = options.onLeaderboard ? undefined : { label: "View league", href: "/leaderboard" };
  const lastWeek = view.league?.lastWeek ?? null;

  if (
    lastWeek &&
    (lastWeek.outcome === "PROMOTED" || lastWeek.outcome === "PROMOTED_TARGET" || lastWeek.outcome === "PROMOTED_BOTH")
  ) {
    const to = nextLeagueTier(lastWeek.fromTier) ?? view.league?.tier ?? lastWeek.fromTier;
    const toLabel = LEAGUE_TIER_LABELS[to];
    const path =
      lastWeek.outcome === "PROMOTED_TARGET"
        ? "by reaching your weekly XP goal"
        : lastWeek.outcome === "PROMOTED_BOTH"
          ? "by finishing in the promotion zone and hitting your weekly goal"
          : "by finishing in the promotion zone";
    return {
      key: `league-promo:${view.weekStart}:${lastWeek.outcome}`,
      reward: {
        size: "large",
        icon: Trophy,
        kicker: "Weekly league",
        title: `Promoted to ${toLabel} League`,
        description: `You moved up at the Monday reset ${path}.`,
        ...(action ? { action } : {}),
      },
    };
  }

  const podiumWinner = view.lastWeek?.winners.find((winner) => winner.isYou);
  if (podiumWinner && view.lastWeek) {
    return {
      key: `last-week-podium:${view.lastWeek.weekStart}:${podiumWinner.rank}`,
      reward: {
        size: "large",
        icon: Trophy,
        kicker: "Last week's podium",
        title: `You finished #${podiumWinner.rank} last week`,
        description: `You closed the week with ${formatScore(podiumWinner.score, view.metricLabel)}.`,
        ...(action ? { action } : {}),
      },
    };
  }

  if (lastWeek && view.league && (lastWeek.outcome === "SHIELD_HELD" || lastWeek.outcome === "RECOVERY_HELD")) {
    const tierLabel = LEAGUE_TIER_LABELS[view.league.tier];
    return {
      key: `league-held:${view.weekStart}:${lastWeek.outcome}`,
      reward: {
        size: "medium",
        icon: ShieldCheck,
        kicker: "League protected",
        title: `${tierLabel} League held`,
        description:
          lastWeek.outcome === "SHIELD_HELD"
            ? "Your League Shield protected your place at the Monday reset."
            : "Your recovery quest protected your place at the Monday reset.",
        ...(action ? { action } : {}),
      },
    };
  }

  return null;
}

export function personalBestCelebrationFor(
  view: LeaderboardHubView | null
): { key: string; message: string } | null {
  if (!view || view.status !== "ready") return null;
  const best = view.you.bestScore;
  if (best === null || best <= 0 || view.you.score <= best) return null;
  return {
    key: `personal-best:${view.category}:${view.scope}:${view.courseId ?? "global"}:${view.weekStart ?? "all"}`,
    message: `New personal best! ${formatScore(view.you.score, view.metricLabel)}.`,
  };
}

/**
 * Celebrates Monday weekly league results (promotion, top-3 podium, shield/recovery save) and
 * beaten personal records once per week, waiting until any active modal closes first.
 */
export function WeeklyLeagueCelebration({
  view,
  onLeaderboard = false,
}: {
  view: LeaderboardHubView | null;
  onLeaderboard?: boolean;
}) {
  const [reward, setReward] = useState<RewardCelebration | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);

  const weekly = weeklyLeagueCelebrationFor(view, { onLeaderboard });
  const personalBest = personalBestCelebrationFor(view);

  useEffect(() => {
    if (!weekly && !personalBest) return;
    let active = true;

    const tryPresent = () => {
      if (!active || document.querySelector(MODAL_SELECTOR) !== null) return;
      if (weekly && !hasSeen(weekly.key)) {
        markSeen(weekly.key);
        setReward(weekly.reward);
        return;
      }
      if (personalBest && !hasSeen(personalBest.key)) {
        markSeen(personalBest.key);
        celebrate("medium", anchorRef.current);
        toast(personalBest.message, "success");
      }
    };

    const timer = window.setTimeout(tryPresent, 450);
    const observer = new MutationObserver(() => {
      window.setTimeout(tryPresent, 250);
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });

    return () => {
      active = false;
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [weekly, personalBest]);

  return (
    <>
      <span ref={anchorRef} className="pointer-events-none fixed left-1/2 top-24 size-1 -translate-x-1/2" aria-hidden />
      <RewardCelebrationDialog reward={reward} onClose={() => setReward(null)} />
    </>
  );
}
