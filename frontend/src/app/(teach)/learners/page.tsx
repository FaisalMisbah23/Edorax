import { Users } from "lucide-react";
import type { AllMenteesView } from "@/shared/api/teach";
import { requireTeachSurface } from "@/server/auth/guards";
import { nowMs } from "@/server/time";
import { serverApiFetch } from "@/lib/api-server";
import { CohortSummary } from "@/components/teach/mentees/cohort-summary";
import { LearnerList } from "@/components/teach/mentees/learner-list";
import { LearnerListToolbar } from "@/components/teach/mentees/learner-list-toolbar";
import { listSearch, type ListParams } from "@/components/teach/mentees/list-href";
import { readListParams } from "@/components/teach/mentees/read-list-params";

// Every learner across the instructor's courses, or one course. Search, filters, sort and pages
// live in the address and run on the server, so the page stays quick with hundreds of learners.

type Search = Record<string, string | string[] | undefined>;

export default async function AllLearnersPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireTeachSurface();
  const raw = await searchParams;
  const requested = readListParams(raw);
  const view = await serverApiFetch<AllMenteesView>(`/api/v1/teach/mentees?${listSearch(requested)}`);
  const selected = view.courses.find((course) => course.id === view.courseId) ?? null;
  const list = view.list;
  const params: ListParams = list ? { ...list.query, courseId: view.courseId } : requested;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Learners</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {selected
            ? `${view.learnerCount} learners in ${selected.title}.`
            : `${view.learnerCount} learners across all ${view.courses.length} of your courses (${view.summary.total} enrollments).`}
        </p>
      </div>

      <CohortSummary
        summary={view.summary}
        learnerCount={view.learnerCount}
        facets={list?.facets}
        attentionHref={list ? `/learners?${listSearch({ ...params, attention: "any", status: undefined, activity: undefined, page: 1 })}` : undefined}
      />

      {view.summary.total === 0 && !view.courseId ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card/50 px-6 py-16 text-center">
          <span className="grid size-12 place-items-center rounded-2xl border bg-background">
            <Users className="size-5 text-muted-foreground" />
          </span>
          <h2 className="mt-4 text-base font-semibold">No learners yet</h2>
          <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
            Invite learners from a course&apos;s Learners page, and they will show up here.
          </p>
        </div>
      ) : list ? (
        <>
          <LearnerListToolbar basePath="/learners" params={params} facets={list.facets} courses={view.courses} />
          <LearnerList key={listSearch(params)} list={list} basePath="/learners" params={params} now={nowMs()} showCourse />
        </>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          The learner list needs the latest API. Reload in a minute.
        </p>
      )}
    </div>
  );
}
