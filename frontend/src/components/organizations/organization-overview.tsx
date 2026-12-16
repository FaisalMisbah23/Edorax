import Link from "next/link";
import { ArrowRight, BookOpen, Check, GraduationCap, Users } from "lucide-react";
import type { OrganizationDetail } from "@/shared/api/organizations";
import { countLabel } from "@/lib/organizations";
import { EducatorOverviewDashboard } from "@/components/organizations/educator-overview-dashboard";
import { CompanyOverviewDashboard } from "@/components/organizations/company-overview-dashboard";

export function OrganizationOverview({ detail }: { detail: OrganizationDetail; options?: unknown[] }) {
  const { stats } = detail;
  const company = detail.type === "COMPANY";
  const groupName = company ? "team" : "class";
  const peopleName = company ? "employee" : "learner";
  const activeClasses = detail.classes.filter((item) => !item.archived);
  const steps = [
    { label: "Invite your team", description: "Add mentors, teachers, and learners.", complete: detail.members.length > 1, href: "invites", icon: Users },
    { label: "Add an organization course", description: "Create a course or bring in a mentor.", complete: detail.courses.length > 0, href: "courses", icon: BookOpen },
    { label: `Create your first ${groupName}`, description: company ? "Group employees and assign their training." : "Group learners and choose their courses.", complete: activeClasses.length > 0, href: "classes", icon: GraduationCap },
  ];
  const setupChecklist = detail.viewerRole === "ADMIN" && steps.some((step) => !step.complete) ? <section className="rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)] p-5 sm:p-6"><div><h2 className="text-2xl font-semibold tracking-tight text-foreground">Get your organization started</h2><p className="mt-1 text-sm text-muted-foreground">A short setup checklist to get your team learning.</p></div><ol className="mt-4 grid gap-3 lg:grid-cols-3">{steps.map((step) => { const Icon = step.icon; return <li key={step.label}><Link href={`/organizations/${encodeURIComponent(detail.id)}?tab=${step.href}`} className="flex h-full items-start gap-3 rounded-xl border border-border p-4 transition-colors hover:bg-muted/40"><span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-muted">{step.complete ? <Check className="size-4 text-emerald-600" aria-hidden /> : <Icon className="size-4 text-muted-foreground" aria-hidden />}</span><span><span className="block text-sm font-semibold">{step.label}</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{step.complete ? "Done" : step.description}</span></span><ArrowRight className="ml-auto mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden /></Link></li>; })}</ol></section> : null;

  if (detail.type === "EDUCATION" && detail.viewerRole === "ADMIN") {
    return <section aria-label="Overview" className="space-y-6">
      {setupChecklist}
      <EducatorOverviewDashboard detail={detail} />
    </section>;
  }
  if (company && detail.viewerRole === "ADMIN") {
    return <section aria-label="Overview" className="space-y-6">
      {setupChecklist}
      <CompanyOverviewDashboard detail={detail} />
    </section>;
  }
  const numbers = [
    { label: "Members", value: detail.members.length },
    { label: company ? "Teams" : "Active classes", value: stats.classes },
    { label: company ? "Employees" : "Learners", value: stats.learners },
    { label: "Active this week", value: stats.activeLearners7d },
  ];
  return <section aria-label="Overview" className="space-y-6">
    <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">{numbers.map((item) => <div key={item.label} className="rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)] p-4"><dt className="text-sm text-muted-foreground">{item.label}</dt><dd className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">{item.value}</dd></div>)}</dl>
    {setupChecklist}
    <section className="space-y-3"><div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-base font-semibold tracking-tight text-foreground">Your {company ? "teams" : "classes"}</h2><p className="mt-1 text-sm text-muted-foreground">{countLabel(activeClasses.length, company ? "active team" : "active class", company ? "active teams" : "active classes")} · {countLabel(stats.teachers, company ? "instructor" : "teacher", company ? "instructors" : "teachers")}</p></div><Link href={`/organizations/${encodeURIComponent(detail.id)}?tab=classes`} className="text-sm font-medium text-primary hover:underline">Manage {company ? "teams" : "classes"}</Link></div>
      {activeClasses.length ? <ul className="grid gap-3 xl:grid-cols-2">{activeClasses.slice(0, 4).map((item) => <li key={item.id} className="rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)] p-4"><h3 className="font-semibold">{item.name}</h3><p className="mt-1 text-sm text-muted-foreground">{item.teacher.name} · {countLabel(item.memberCount, peopleName, `${peopleName}s`)}</p><p className="mt-2 truncate text-sm text-muted-foreground">{item.courses.length ? item.courses.map((course) => course.title).join(", ") : "No courses assigned"}</p></li>)}</ul> : <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">No {company ? "teams" : "classes"} yet. Use the setup checklist or open {company ? "Teams" : "Classes"} to create one.</p>}
    </section>
  </section>;
}
