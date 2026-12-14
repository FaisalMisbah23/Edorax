"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { organizationErrorText } from "@/lib/organizations";
import { EmptyState, PageHeading, Panel } from "@/components/organizations/organization-ui";
import { OrganizationCourseCoupons } from "@/components/organizations/organization-course-coupons";
import type { OrganizationDetail } from "@/shared/api/organizations";

type Campaign = { id: string; label: string; code: string | null; scope: string; percentOff: number; maxRedemptions: number; autoApply: boolean; expiresAt: string | null; participatingCourseIds: string[]; eligibleCourseIds: string[] };
type View = { campaigns: Campaign[]; courses: Array<{ id: string; title: string; priceCents: number; currency: string }> };

/** Platform discount campaigns. The platform creates them; the organization decides which of its own courses join. */
export function OrganizationCampaigns({ detail }: { detail: OrganizationDetail }) {
  const base = `/api/v1/organizations/${encodeURIComponent(detail.id)}/campaigns`;
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { apiFetch<View>(base).then(setView).catch((reason) => setError(organizationErrorText(reason))); }, [base]);

  return <section aria-label="Discounts" className="space-y-6">
    <PageHeading title="Discounts" description="Discounts on your organization’s own courses are managed here by organization admins. Instructors and the platform don’t change them." />
    <OrganizationCourseCoupons detail={detail} />
    <PageHeading title="Platform campaigns" description="Campaigns run by the platform. Choose which of your paid courses take part." />
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {view && !view.campaigns.length ? <EmptyState>No campaigns are running right now.</EmptyState> : null}
    {view && view.campaigns.length && !view.courses.length ? <EmptyState>Campaigns apply to published paid courses. You have none yet.</EmptyState> : null}
    {view?.courses.length ? view.campaigns.map((campaign) => <CampaignPanel key={campaign.id} base={base} campaign={campaign} courses={view.courses} />) : null}
  </section>;
}

function CampaignPanel({ base, campaign, courses }: { base: string; campaign: Campaign; courses: View["courses"] }) {
  const eligible = courses.filter((course) => campaign.eligibleCourseIds.includes(course.id));
  const [selected, setSelected] = useState(new Set(campaign.participatingCourseIds));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const initial = new Set(campaign.participatingCourseIds);
  const dirty = selected.size !== initial.size || [...selected].some((id) => !initial.has(id));
  const toggle = (id: string) => { setSaved(false); setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; }); };
  const save = async () => {
    setBusy(true); setError(null);
    try { await apiFetch(`${base}/${encodeURIComponent(campaign.id)}/participate`, { method: "POST", json: { courseIds: [...selected] } }); setSaved(true); }
    catch (reason) { setError(organizationErrorText(reason)); }
    finally { setBusy(false); }
  };
  return <Panel title={campaign.label} description={`${campaign.percentOff}% off${campaign.code ? ` · code ${campaign.code}` : ""}${campaign.autoApply ? " · applied automatically" : ""}${campaign.expiresAt ? ` · ends ${new Date(campaign.expiresAt).toLocaleDateString()}` : ""}`}
    action={<Badge variant="secondary">{selected.size} of {eligible.length} courses</Badge>}>
    {eligible.length ? <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">{eligible.map((course) => <li key={course.id}><label className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-primary/[0.03]"><input type="checkbox" checked={selected.has(course.id)} onChange={() => toggle(course.id)} className="size-4 accent-primary" /><span className="min-w-0 flex-1 truncate font-medium">{course.title}</span><span className="tabular-nums text-muted-foreground">{course.currency} {(course.priceCents / 100).toFixed(2)}</span></label></li>)}</ul>
      : <p className="text-sm text-muted-foreground">None of your courses fit this campaign.</p>}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex items-center justify-end gap-3">{saved && !dirty ? <span role="status" className="mr-auto text-sm font-medium text-ok">Saved</span> : null}<Button type="button" size="sm" disabled={busy || !dirty || !eligible.length} loading={busy} onClick={() => void save()}>Save participation</Button></div>
  </Panel>;
}
