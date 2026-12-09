"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Field, Panel, selectClass } from "@/components/organizations/organization-ui";
import type { OrganizationDetail } from "@/shared/api/organizations";

type Pool = { course: { id: string; title: string; assignable: boolean; freeForOrganization: boolean; pricingType: "FREE" | "PAID"; priceCents: number; currency: string }; purchased: number; assigned: number; remaining: number };

export function OrganizationSeatManager({ detail }: { detail: OrganizationDetail }) {
  const [pools, setPools] = useState<Pool[]>([]);
  const [targetType, setTargetType] = useState<"member" | "class">("member");
  const [courseId, setCourseId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/v1/organizations/${encodeURIComponent(detail.id)}`;
  async function refresh() { const next = await apiFetch<Pool[]>(`${base}/seats`); setPools(next); if (!courseId && next[0]) setCourseId(next[0].course.id); }
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [base]);
  const targets = targetType === "member" ? detail.members.map((member) => ({ id: member.userId, name: member.name })) : detail.classes.map((item) => ({ id: item.id, name: item.name }));
  async function assign() {
    setBusy(true); setError(null);
    try {
      await apiFetch(`${base}/seats/${targetType === "member" ? "members" : "classes"}`, { method: "POST", json: targetType === "member" ? { courseId, userId: targetId } : { courseId, classId: targetId } });
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not assign seat."); }
    finally { setBusy(false); }
  }
  const assignable = pools.filter((pool) => pool.course.assignable);
  return <Panel title="Seats for external courses" description="Seats you bought or were given for courses outside your own. Assign them to a member or a class.">
    {pools.length ? <>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border">{pools.map((pool) => <li key={pool.course.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0"><p className="font-medium">{pool.course.title}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge variant={pool.course.freeForOrganization ? "default" : "secondary"}>{pool.course.freeForOrganization ? "Free for your organization" : pool.course.pricingType === "PAID" ? `Paid · ${pool.course.currency} ${(pool.course.priceCents / 100).toFixed(2)}` : "Free"}</Badge>
            {pool.course.assignable ? null : <Badge variant="destructive">Not assignable</Badge>}
          </div></div>
        <p className="text-sm tabular-nums text-muted-foreground"><span className="font-bold text-foreground">{pool.remaining}</span> of {pool.purchased} seats left · {pool.assigned} assigned</p>
      </li>)}</ul>
      {assignable.length ? <div className="grid gap-3 rounded-xl bg-muted/40 p-4 sm:grid-cols-2 lg:grid-cols-[8rem_1fr_1fr_auto] lg:items-end">
        <Field label="Assign to"><select aria-label="Seat target type" className={`${selectClass} w-full`} value={targetType} onChange={(e) => { setTargetType(e.target.value as "member" | "class"); setTargetId(""); }}><option value="member">Member</option><option value="class">Class</option></select></Field>
        <Field label="Course"><select aria-label="Course" className={`${selectClass} w-full`} value={courseId} onChange={(e) => setCourseId(e.target.value)}>{assignable.map((pool) => <option key={pool.course.id} value={pool.course.id}>{pool.course.title}</option>)}</select></Field>
        <Field label={targetType === "member" ? "Member" : "Class"}><select aria-label="Member or class" className={`${selectClass} w-full`} value={targetId} onChange={(e) => setTargetId(e.target.value)}><option value="">Choose {targetType}</option>{targets.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}</select></Field>
        <Button disabled={busy || !targetId || !courseId} loading={busy} onClick={assign}>Assign seat</Button>
      </div> : <p className="text-sm text-muted-foreground">The platform has turned off assignment for these courses.</p>}
    </> : <EmptyState>No seats yet. Buy seats in Billing, or accept a course another organization shares with you.</EmptyState>}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
  </Panel>;
}
