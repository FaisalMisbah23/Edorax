import { Users } from "lucide-react";
import type { CourseMenteesView } from "@/shared/api/teach";
import { requireTeachSurface } from "@/server/auth/guards";
import { nowMs } from "@/server/time";
import { serverApiFetchOrNotFound } from "@/lib/api-server";
import { MenteesHeader } from "@/components/teach/mentees/mentees-header";
import { CohortSummary } from "@/components/teach/mentees/cohort-summary";
import { InvitePanel, type AssignmentQuery } from "@/components/teach/mentees/invite-panel";
import { LearnerList } from "@/components/teach/mentees/learner-list";
import { LearnerListToolbar } from "@/components/teach/mentees/learner-list-toolbar";
import { listSearch, type ListParams } from "@/components/teach/mentees/list-href";
import { readListParams } from "@/components/teach/mentees/read-list-params";

type Search = AssignmentQuery & Record<string, string | string[] | undefined>;

export default async function CourseMenteesPage({ params, searchParams }: { params: Promise<{ courseSlug: string }>; searchParams: Promise<Search> }) {
  const { courseSlug } = await params;
  const query = await searchParams;
  await requireTeachSurface();
  const requested = readListParams(query);
  const basePath = `/courses/${encodeURIComponent(courseSlug)}/mentees`;
  const view = await serverApiFetchOrNotFound<CourseMenteesView>(`/api/v1/teach/courses/${encodeURIComponent(courseSlug)}/mentees?${listSearch({ ...requested, courseId: null })}`);
  const list = view.list;
  const listParams: ListParams = list ? list.query : requested;

  return (
    <div className="mx-auto max-w-7xl space-y-7">
      <MenteesHeader view={view} />
      <CohortSummary summary={view.summary} />
      <InvitePanel view={view} query={query} />
      {view.summary.total === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card/50 px-6 py-16 text-center">
          <span className="grid size-12 place-items-center rounded-2xl border bg-background">
            <Users className="size-5 text-muted-foreground" />
          </span>
          <h2 className="mt-4 text-base font-semibold">No learners enrolled</h2>
          <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
            {view.course.status === "PUBLISHED" ? "Use the invitation panel above to assign accounts or share an enrollment link." : "Publish this course before inviting learners."}
          </p>
        </div>
      ) : list ? (
        <section aria-labelledby="roster-title" className="space-y-3">
          <h2 id="roster-title" className="text-lg font-semibold">
            Learner roster
          </h2>
          <LearnerListToolbar basePath={basePath} params={listParams} facets={list.facets} />
          <LearnerList key={listSearch(listParams)} list={list} basePath={basePath} params={listParams} now={nowMs()} showCourse={false} fallbackCourse={view.course.title} />
        </section>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">The learner list needs the latest API. Reload in a minute.</p>
      )}
    </div>
  );
}
