import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { CourseSettingsView, CourseTeamView } from "@/shared/api/teach";
import { requireTeachSurface } from "@/server/auth/guards";
import { serverApiFetchOrNotFound } from "@/lib/api-server";
import { CourseSettingsTabs } from "@/components/teach/course-cms/course-settings-tabs";
import { CourseTransferPanel } from "@/components/teach/course-cms/course-transfer-panel";
import type { CourseTransferOptions } from "@/shared/api/teach";
import { CourseTeamPanel } from "@/components/teach/course-cms/course-team-panel";
import { CourseCouponsPanel } from "@/components/teach/course-cms/course-coupons-panel";
import type { CourseCouponRow } from "@/server/actions/course-coupons";
import { CourseCertificatePanel } from "@/components/teach/course-cms/course-certificate-panel";
import { CourseIntegritySettings } from "@/components/teach/course-cms/course-integrity-settings";
import { CourseManagementMenu } from "@/components/teach/course-cms/course-management-menu";
import { CourseZipUpdate } from "@/components/teach/course-cms/course-zip-update";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default async function CourseSettingsPage({
  params,
}: {
  params: Promise<{ courseSlug: string }>;
}) {
  const { courseSlug } = await params;
  await requireTeachSurface();
  const [course, team] = await Promise.all([
    serverApiFetchOrNotFound<CourseSettingsView>(
      `/api/v1/teach/courses/${encodeURIComponent(courseSlug)}/settings`,
    ),
    serverApiFetchOrNotFound<CourseTeamView>(
      `/api/v1/teach/courses/${encodeURIComponent(courseSlug)}/team`,
    ),
  ]);
  const transfer = course.organizationId
    ? null
    : await serverApiFetchOrNotFound<CourseTransferOptions>(`/api/v1/teach/courses/${encodeURIComponent(course.id)}/transfer`);

  // Discounts on an organization's course are run by its admins in the organization workspace, so instructors never see them here.
  const coupons = course.organizationId
    ? []
    : await serverApiFetchOrNotFound<CourseCouponRow[]>(`/api/v1/teach/courses/${encodeURIComponent(courseSlug)}/coupons`);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-7 pb-16">
      <header className="space-y-5 border-b pb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <Link
            href={`/courses/${course.slug}/edit`}
            className="inline-flex self-start items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Back to curriculum
          </Link>
          <div className="flex flex-wrap items-center gap-2 lg:justify-end lg:self-end">
            <Link
              href={`/courses/${course.slug}/preview`}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "gap-2",
              )}
            >
              Preview course
              <ExternalLink className="size-4" aria-hidden />
            </Link>
            <CourseManagementMenu
              course={{
                id: course.id,
                title: course.title,
                status: course.status,
                enrollmentCount: course.enrollmentCount,
              }}
              chapterCount={course.chapterCount}
            />
            {course.zipImportEnabled && (
              <CourseZipUpdate
                courseId={course.id}
                courseTitle={course.title}
              />
            )}
          </div>
        </div>
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {course.title}
            </p>
            <Badge
              variant={course.status === "PUBLISHED" ? "default" : "secondary"}
            >
              {course.status === "PUBLISHED"
                ? "Published"
                : course.status === "ARCHIVED"
                  ? "Archived"
                  : "Draft"}
            </Badge>
          </div>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            Course settings
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Manage how this course appears to learners, how they move through
            it, and who can help teach it.
          </p>
        </div>
      </header>

      <CourseSettingsTabs
        course={course}
        certificate={<CourseCertificatePanel courseId={course.id} template={course.certificateTemplate} />}
        integrity={<CourseIntegritySettings courseId={course.id} integritySnapshots={course.integritySnapshots} integrityMode={course.integrityMode} />}
        coupons={course.pricingType === "PAID" && !course.organizationId ? <CourseCouponsPanel courseId={course.id} courseSlug={course.slug} coupons={coupons} /> : null}
        team={<div id="course-team" className="scroll-mt-24 space-y-6"><CourseTeamPanel courseId={course.id} courseSlug={course.slug} team={team} />{transfer && (transfer.canTransfer || transfer.blockedReason?.startsWith("This course has earnings") || transfer.pending.length > 0) ? <CourseTransferPanel courseId={course.id} courseSlug={course.slug} options={transfer} /> : null}</div>}
      />
    </main>
  );
}
