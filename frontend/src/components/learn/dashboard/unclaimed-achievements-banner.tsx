"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { celebrate } from "@/lib/celebrate";

const STORAGE_PREFIX = "buildment:achievements-ready:";

export type UnclaimedAchievementsInfo = {
  count: number;
  totalCredits: number;
  ids: string[];
};

/**
 * Surfaces newly unlocked achievements right on the dashboard (and plays a gentle celebration
 * once per newly unlocked set) so learners don't miss rewards waiting on `/profile`.
 */
export function UnclaimedAchievementsBanner({ unclaimed }: { unclaimed: UnclaimedAchievementsInfo | null | undefined }) {
  const bannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!unclaimed || unclaimed.count <= 0) return;
    const key = STORAGE_PREFIX + unclaimed.ids.join(",");
    try {
      if (window.localStorage.getItem(key) === "1") return;
      window.localStorage.setItem(key, "1");
    } catch {
      /* Ignore storage failures. */
    }
    const timer = window.setTimeout(() => {
      if (bannerRef.current) celebrate("small", bannerRef.current);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [unclaimed]);

  if (!unclaimed || unclaimed.count <= 0) return null;

  const noun = unclaimed.count === 1 ? "achievement" : "achievements";
  return (
    <section
      ref={bannerRef}
      aria-label="Unclaimed achievements"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-yellow/60 bg-brand-yellow/10 p-4 sm:px-5"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-yellow text-[#0a0f2c]">
          <Trophy className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            You unlocked {unclaimed.count} {noun}
          </p>
          <p className="text-xs text-muted-foreground">
            +{unclaimed.totalCredits.toLocaleString()} Build Credits ready to claim on your profile.
          </p>
        </div>
      </div>
      <Link href="/profile#achievements-heading" className={buttonVariants({ size: "sm" })}>
        Claim on profile
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}
