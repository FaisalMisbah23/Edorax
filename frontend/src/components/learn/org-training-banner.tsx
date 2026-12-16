import Link from "next/link";
import { ArrowRight } from "lucide-react";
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
  overdue: boolean;
  showDot: boolean;
} {
  if (org.overdueCount > 0) {
    return {
      label: `${org.overdueCount} overdue`,
      overdue: true,
      showDot: false,
    };
  }
  if (org.dueSoonCount > 0) {
    return {
      label: `${org.dueSoonCount} due soon`,
      overdue: false,
      showDot: true,
    };
  }
  if (org.completionPercent >= 100) {
    return {
      label: "Complete",
      overdue: false,
      showDot: false,
    };
  }
  return {
    label: "On track",
    overdue: false,
    showDot: true,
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
    <section
      aria-label="Organization training and classes"
      className="divide-y divide-border border border-border bg-card"
    >
      {activeOrgs.map((org) => {
        const isCompany = org.type === "COMPANY";
        const courseCount = uniqueAssignedCourseCount(org);
        const status = getOrgStatus(org);
        const percent = Math.max(0, Math.min(100, org.completionPercent));

        return (
          <div key={org.id} className="p-4 sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    {org.name}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {isCompany ? "Company training" : "Classes"}
                  </span>
                  <span className="text-muted-foreground/40" aria-hidden>
                    ·
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-xs font-medium",
                      status.overdue ? "text-destructive" : "text-muted-foreground"
                    )}
                  >
                    {status.showDot ? (
                      <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                    ) : null}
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
                      className="h-full rounded-full bg-primary transition-[width] duration-200"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="shrink-0 text-xs font-medium tabular-nums text-foreground">
                    {percent}%
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    {courseCount} {courseCount === 1 ? "course" : "courses"} assigned
                  </span>
                  {org.nextDueAt ? (
                    <>
                      <span className="text-muted-foreground/40" aria-hidden>
                        ·
                      </span>
                      <span>
                        Next due{org.nextDueTitle ? ` (${org.nextDueTitle})` : ""}:{" "}
                        <LocalDate iso={org.nextDueAt} />
                      </span>
                    </>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <Link
                  href="/my-classes"
                  className="text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  {isCompany ? "View training" : "View classes"}
                </Link>
                {org.resumeHref ? (
                  <Link
                    href={org.resumeHref}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-primary bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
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
