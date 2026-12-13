"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, BadgePercent, BookOpen, Building2, ClipboardList, CreditCard, Gauge, GraduationCap, LayoutDashboard, Menu, Settings2, Ticket, UserCheck, Users } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { NotificationCenter } from "@/components/notifications/notification-center";
import { WorkspaceAccountMenu } from "@/components/workspace/workspace-account-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { MyOrganization } from "@/shared/api/organizations";

export type OrganizationSection = { key: string; label: string; node: ReactNode };

const ICONS = { overview: LayoutDashboard, monitoring: Gauge, classes: GraduationCap, people: Users, enrollments: UserCheck, courses: BookOpen, campaigns: BadgePercent, billing: CreditCard, reports: Activity, audit: ClipboardList, invites: Ticket, settings: Settings2 } as const;
const GROUPS: Array<{ title: string; keys: string[] }> = [
  { title: "Overview", keys: ["overview", "monitoring"] },
  { title: "People & learning", keys: ["classes", "people", "enrollments"] },
  { title: "Catalog & sales", keys: ["courses", "campaigns", "billing", "reports"] },
  { title: "Administration", keys: ["audit", "invites", "settings"] },
];

type Props = {
  children: ReactNode;
  user: { name?: string | null; email?: string | null; image?: string | null; role?: string };
  signOutAction: () => Promise<void>;
  organizations: MyOrganization[];
  /** Absent on the organization list page. */
  organization?: { id: string; type: "COMPANY" | "EDUCATION" };
  sections?: Array<{ key: string; label: string }>;
  activeKey?: string;
};

/** The organization workspace chrome: the same fixed sidebar, grouped navigation and account menu as the admin console. */
export function OrganizationShell({ children, user, signOutAction, organizations, organization, sections = [], activeKey }: Props) {
  const router = useRouter();
  const href = (key: string) => `/organizations/${encodeURIComponent(organization!.id)}?tab=${key}`;
  const labelFor = (section: { key: string; label: string }) => section.key === "classes" && organization?.type === "COMPANY" ? "Teams" : section.label;
  const groups = GROUPS.map((group) => ({ title: group.title, items: sections.filter((section) => group.keys.includes(section.key)) })).filter((group) => group.items.length);
  const current = sections.find((section) => section.key === (activeKey ?? "overview")) ?? sections[0];

  const picker = organizations.length > 0 ? <label className="block space-y-1.5 px-1">
    <span className="px-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Organization</span>
    <select aria-label="Switch organization" value={organization?.id ?? ""} onChange={(event) => router.push(event.target.value ? `/organizations/${encodeURIComponent(event.target.value)}` : "/organizations")}
      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {organization ? null : <option value="">Choose organization</option>}
      {organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  </label> : null;

  return <div className="min-h-dvh bg-muted/30 text-foreground">
    <div className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur lg:hidden">
      <div className="flex h-14 items-center justify-between gap-2 px-4">
        <Link href="/organizations" aria-label="Organizations" className="inline-flex items-center gap-2"><Logo size="sm" /><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Organization</span></Link>
        <div className="flex items-center gap-1">
          <NotificationBell />
          <WorkspaceAccountMenu current="learn" user={user} signOutAction={signOutAction} compact />
          {groups.length ? <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" className="grid size-11 place-items-center rounded-lg border bg-card outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" aria-label="Open organization navigation" />}><Menu className="size-5" /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-[calc(100dvh-5rem)] w-[min(21rem,calc(100vw-2rem))] overflow-y-auto p-1.5">
              {groups.map((group, index) => <div key={group.title}>{index > 0 ? <DropdownMenuSeparator /> : null}<DropdownMenuGroup><DropdownMenuLabel>{group.title}</DropdownMenuLabel>
                {group.items.map((item) => { const Icon = ICONS[item.key as keyof typeof ICONS] ?? LayoutDashboard; return <DropdownMenuItem key={item.key} className={cn("min-h-11 py-2 text-[15px]", current?.key === item.key && "bg-accent font-medium")} onClick={() => router.push(href(item.key))}><Icon /><span className="min-w-0 flex-1 truncate">{labelFor(item)}</span></DropdownMenuItem>; })}
              </DropdownMenuGroup></div>)}
              <DropdownMenuSeparator />
              <DropdownMenuItem className="min-h-11 py-2 text-[15px]" onClick={() => router.push("/organizations")}><Building2 /><span className="min-w-0 flex-1 truncate">All organisations</span></DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu> : null}
        </div>
      </div>
      {current ? <p className="flex items-center gap-2 border-t px-4 py-2 text-sm font-medium">{(() => { const Icon = ICONS[current.key as keyof typeof ICONS] ?? LayoutDashboard; return <Icon className="size-4 text-primary" aria-hidden />; })()}{labelFor(current)}</p> : null}
    </div>

    <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-border/70 bg-card lg:flex">
      <div className="flex h-16 shrink-0 items-center justify-between gap-3 border-b px-4">
        <Link href="/organizations" className="inline-flex flex-col gap-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"><Logo size="sm" /><span className="pl-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Organization workspace</span></Link>
        <NotificationBell />
      </div>
      <div className="shrink-0 border-b px-2 py-3">{picker}</div>
      <nav aria-label="Organization sections" className="flex-1 space-y-5 overflow-y-auto p-3">
        {groups.length ? groups.map((group) => <div key={group.title} className="space-y-0.5">
          <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{group.title}</p>
          {group.items.map((item) => { const Icon = ICONS[item.key as keyof typeof ICONS] ?? LayoutDashboard; const active = current?.key === item.key;
            return <Link key={item.key} href={href(item.key)} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring", active ? "bg-primary/10 font-semibold text-primary" : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground")}><Icon className="size-4 shrink-0" aria-hidden /><span className="min-w-0 flex-1 truncate">{labelFor(item)}</span></Link>; })}
        </div>) : <div className="space-y-0.5"><p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Workspace</p><Link href="/organizations" aria-current="page" className="flex items-center gap-2.5 rounded-lg bg-primary/10 px-2.5 py-2 text-sm font-semibold text-primary"><Building2 className="size-4" aria-hidden />All organisations</Link></div>}
        {organization ? <div className="space-y-0.5"><p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Workspace</p><Link href="/organizations" className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><Building2 className="size-4" aria-hidden />All organisations</Link></div> : null}
      </nav>
      <div className="shrink-0 border-t border-border/70 p-2"><WorkspaceAccountMenu current="learn" user={user} signOutAction={signOutAction} /></div>
    </aside>

    <main className="min-h-dvh lg:pl-60"><div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-10"><NotificationCenter />{children}</div></main>
  </div>;
}
