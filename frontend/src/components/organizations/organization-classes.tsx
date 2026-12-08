import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { NewClassForm } from "@/components/classes/new-class-form";
import { countLabel, organizationClassHref } from "@/lib/organizations";
import type { ClassCourseRef } from "@/shared/api/classes";
import type { OrganizationDetail } from "@/shared/api/organizations";

export function OrganizationClasses({ detail, options }: { detail: OrganizationDetail; options: ClassCourseRef[] }) {
  const groupLabel = detail.type === "COMPANY" ? "team" : "class";
  const groupPlural = detail.type === "COMPANY" ? "teams" : "classes";
  const peopleLabel = detail.type === "COMPANY" ? "employee" : "learner";
  const canCreate = ["ADMIN", "MENTOR"].includes(detail.viewerRole);
  const active = detail.classes.filter((item) => !item.archived);
  const archived = detail.classes.filter((item) => item.archived);
  return <section aria-label="Organization classes" className="space-y-6">
    <header><h2 className="text-2xl font-semibold tracking-tight text-foreground">{groupLabel === "team" ? "Teams" : "Classes"}</h2><p className="mt-1 text-sm text-muted-foreground">{groupLabel === "team" ? "Group employees by department or cohort, then assign training courses." : "Organize students into class groups, choose their courses, and manage access."}</p></header>
    {canCreate ? <NewClassForm options={options} startOpen={detail.classes.length === 0} organizationId={detail.id} groupLabel={groupLabel} /> : null}
    {detail.classes.length ? <>
      <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Active {groupPlural}</h3><Badge variant="secondary">{active.length}</Badge></div>
      {active.length ? <ul className="grid gap-3 xl:grid-cols-2">{active.map((item) => <ClassCard key={item.id} item={item} organizationId={detail.id} groupLabel={groupLabel} peopleLabel={peopleLabel} />)}</ul> : <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">No active {groupPlural}. Create one above or restore an archived {groupLabel}.</p>}
      {archived.length ? <details className="rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)]"><summary className="cursor-pointer px-4 py-3 text-sm font-medium">Archived {groupPlural} ({archived.length})</summary><ul className="divide-y border-t">{archived.map((item) => <ClassCard key={item.id} item={item} organizationId={detail.id} groupLabel={groupLabel} peopleLabel={peopleLabel} />)}</ul></details> : null}
    </> : <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center"><GraduationCap className="mx-auto size-8 text-muted-foreground" aria-hidden/><h3 className="mt-3 font-semibold">No {groupPlural} yet</h3><p className="mt-1 text-sm text-muted-foreground">Create your first {groupLabel} to add people and courses.</p></div>}
  </section>;
}

function ClassCard({ item, organizationId, groupLabel, peopleLabel }: { item: OrganizationDetail["classes"][number]; organizationId: string; groupLabel: string; peopleLabel: string }) {
  return <li className="flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)] p-4 sm:flex-row sm:items-center"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{item.name}</h3>{item.archived ? <Badge variant="outline">Archived</Badge> : null}</div><p className="mt-1 text-sm text-muted-foreground">{item.teacher.name} · {countLabel(item.memberCount, peopleLabel, `${peopleLabel}s`)}</p><p className="mt-1 truncate text-sm text-muted-foreground">{item.courses.length ? item.courses.map((course) => course.title).join(", ") : "No courses assigned"}</p></div>{item.canOpen ? <Link href={organizationClassHref(organizationId, item.id)} className={buttonVariants({ size: "sm", variant: "outline" })}>Open {groupLabel}</Link> : <span className="text-sm text-muted-foreground">Run by {item.teacher.name}</span>}</li>;
}
