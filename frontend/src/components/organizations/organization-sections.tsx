"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, BookOpen, CreditCard, GraduationCap, LayoutDashboard, Settings2, Ticket, Users, ClipboardList, UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MyOrganization } from "@/shared/api/organizations";

export type OrganizationSection = { key: string; label: string; node: ReactNode };

const ICONS = {
  overview: LayoutDashboard,
  classes: GraduationCap,
  people: Users,
  courses: BookOpen,
  enrollments: UserCheck,
  billing: CreditCard,
  reports: Activity,
  audit: ClipboardList,
  invites: Ticket,
  settings: Settings2,
} as const;

export function OrganizationSections({ sections, organizations, organizationId, organizationType, activeKey }: { sections: OrganizationSection[]; organizations: MyOrganization[]; organizationId: string; organizationType: "COMPANY" | "EDUCATION"; activeKey: string }) {
  const router = useRouter();
  const activeSection = sections.find((section) => section.key === activeKey) ?? sections[0];
  const navItems = sections.map((section) => {
    const Icon = ICONS[section.key as keyof typeof ICONS] ?? LayoutDashboard;
    const label = section.key === "classes" && organizationType === "COMPANY" ? "Teams" : section.label;
    return <Link key={section.key} href={`/organizations/${encodeURIComponent(organizationId)}?tab=${section.key}`} aria-current={activeKey === section.key ? "page" : undefined} className={cn("flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-left text-sm font-medium transition-colors", activeKey === section.key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground")}><Icon className="size-4" aria-hidden />{label}</Link>;
  });

  const organizationPicker = <label className="block space-y-2"><span className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Organization</span><select aria-label="Switch organization" value={organizationId} onChange={(event) => router.push(event.target.value === "all" ? "/organizations" : `/organizations/${encodeURIComponent(event.target.value)}`)} className="h-11 w-full rounded-lg border bg-background px-3 text-sm"><option value="all">All organizations</option>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>;

  return <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
    <aside className="flex flex-col gap-4 border-b pb-4 lg:sticky lg:top-6 lg:h-fit lg:border-b-0 lg:border-r lg:pb-0 lg:pr-4">
      {organizationPicker}
      <nav aria-label="Organization sections" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">{navItems}</nav>
    </aside>
    <div className="min-w-0">{activeSection?.node}</div>
  </div>;
}
