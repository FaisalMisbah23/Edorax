import Link from "next/link";
import { ArrowRight, Building2, CalendarClock, GraduationCap } from "lucide-react";
import { LocalDate } from "@/components/classes/local-date";
import { cn } from "@/lib/utils";
import type { LearnerOrganizationTraining, LearnerOrgTrainingView } from "@/shared/api/learner-org-training";

function uniqueAssignedCourseCount(org: LearnerOrganizationTraining): number {
  const ids = new Set<string>();
  for (const cls of org.classes) {
    for (const course of cls.courses) ids.add(course.id);
  }
  for (const course of org.directCourses) ids.add(course.id);
  return ids.size;
}

function getOrgStatus(org: LearnerOrganizationTraining): {
  label: string;
  textClass: string;
  dotClass: string;
} {
  if (org.overdueCount > 0) {
    return {
      label: `${org.overdueCount} overdue`,
      textClass: "text-destructive",
      dotClass: "bg-destructive",
    };
  }
  if (org.dueSoonCount > 0) {
    return {
      label: `${org.dueSoonCount} due soon`,
      textClass: "text-amber-700 dark:text-amber-400",
      dotClass: "bg-amber-500",
    };
  }
  if (org.completionPercent >= 100) {
    return {
      label: "Complete",
      textClass: "text-emerald-700 dark:text-emerald-400",
      dotClass: "bg-emerald-600",
    };
  }
  return {
    label: "On track",
    textClass: "text-emerald-700 dark:text-emerald-400",
    dotClass: "bg-emerald-600",
  };
}

export function OrgTrainingBanner({
  orgTraining,
}: {
  orgTraining: LearnerOrgTrainingView | null | undefined;
}) {
  if (!orgTraining) return null;

  const activeOrgs = orgTraining.organizations.filter(
    (org) => org.classes.length > 0 || org.directCourses.length > 0
  );
  if (activeOrgs.length === 0) return null;

  return (
    <section aria-label="Organization training and classes" className="space-y-3">
      {activeOrgs.map((org) => {
        const isCompany = org.type === "COMPANY";
        const Icon = isCompany ? Building2 : GraduationCap;
        const courseCount = uniqueAssignedCourseCount(org);
        const status = getOrgStatus(org);
        const percent = Math.max(0, Math.min(100, org.completionPercent));

        return (
          <div
            key={org.id}
            className="border border-border bg-card p-4 sm:p-5"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="inline-flex size-7 shrink-0 items-center justify-center border border-[#2434E0]/25 bg-[#2434E0]/10 text-[#2434E0]">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    {org.name}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {isCompany ? "Company training" : "Classes"}
                  </span>
                  <span className="text-muted-foreground/40" aria-hidden>
                    ·
                  </span>
                  <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", status.textClass)}>
                    <span className={cn("size-1.5 rounded-full", status.dotClass)} aria-hidden />
                    {status.label}
                  </span>
                </div>

                <div className="flex max-w-md items-center gap-3">
                  <div
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label={`${org.name} completion`}
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-200",
                        percent >= 100 ? "bg-emerald-600" : "bg-[#2434E0]"
                      )}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="shrink-0 text-xs font-medium tabular-nums text-foreground">
                    {percent}%
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    {courseCount} {courseCount === 1 ? "course" : "courses"} assigned
                  </span>
                  {org.nextDueAt ? (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1",
                        org.overdueCount === 0 && org.dueSoonCount > 0 && "font-medium text-amber-700 dark:text-amber-400"
                      )}
                    >
                      <CalendarClock className="size-3.5 shrink-0 text-[#2434E0]" aria-hidden />
                      Next due{org.nextDueTitle ? ` (${org.nextDueTitle})` : ""}:{" "}
                      <LocalDate iso={org.nextDueAt} />
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link
                  href="/my-classes"
                  className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  {isCompany ? "View training" : "View classes"}
                </Link>
                {org.resumeHref ? (
                  <Link
                    href={org.resumeHref}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-[#2434E0] bg-[#2434E0] px-3 text-xs font-medium text-white transition-colors hover:bg-[#2434E0]/90"
                  >
                    {isCompany ? "Resume training" : "Resume"}
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
