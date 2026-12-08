import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import type { MyOrganizationsView } from "@/shared/api/organizations";
import { OrganizationShell } from "@/components/organizations/organization-shell";
import { signOutAction } from "@/server/auth/actions";
import { requireVerifiedUser } from "@/server/auth/guards";
import { serverApiFetch } from "@/lib/api-server";
import { countLabel, organizationHref, organizationRoleLabel } from "@/lib/organizations";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Organisations" };

export default async function OrganizationsPage() {
  const user = await requireVerifiedUser();
  const { organizations } = await serverApiFetch<MyOrganizationsView>("/api/v1/organizations");

  return (
    <OrganizationShell user={user} signOutAction={signOutAction} organizations={organizations}>
    <div>
      <header className="border-b border-border pb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">Workspace</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Organisations</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Manage company training or education programs, their people, courses, and groups.</p>
      </header>

      {organizations.length > 0 ? (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {organizations.map((org) => (
            <li key={org.id} className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-[0_1px_2px_rgb(10_15_44/4%)]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="min-w-0 break-words text-lg font-semibold tracking-tight">{org.name}</h2>
                <div className="flex flex-wrap gap-2"><Badge variant="outline">{org.type === "COMPANY" ? "Company" : "Education"}</Badge><Badge variant="secondary">{organizationRoleLabel(org.role, org.type)}</Badge></div>
              </div>
              <p className="text-sm text-muted-foreground">
                {countLabel(org.memberCount, org.type === "COMPANY" ? "employee" : "learner", org.type === "COMPANY" ? "employees" : "learners")} · {countLabel(org.classCount, org.type === "COMPANY" ? "team" : "class", org.type === "COMPANY" ? "teams" : "classes")}
              </p>
              <div className="mt-auto">
                <Link href={organizationHref(org.id)} className={buttonVariants({ size: "sm" })}>
                  Open
                </Link>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-8 flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
          <span className="grid size-12 place-items-center rounded-2xl border bg-background">
            <Building2 className="size-5 text-muted-foreground" aria-hidden />
          </span>
          <h2 className="mt-4 text-base font-semibold">You are not in an organisation yet</h2>
          <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">An Edorax platform admin creates organizations and assigns the first mentor. You can join when they send you an invite or enable your verified email domain.</p>
        </div>
      )}

    </div>
    </OrganizationShell>
  );
}
