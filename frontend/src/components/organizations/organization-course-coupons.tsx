"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { organizationErrorText } from "@/lib/organizations";
import { EmptyState, Field, Panel, inputClass, selectClass } from "@/components/organizations/organization-ui";
import type { OrganizationDetail } from "@/shared/api/organizations";

type Coupon = { id: string; code: string | null; label: string; percentOff: number; maxRedemptions: number; redemptionCount: number; remaining: number; active: boolean; autoApply: boolean; expiresAt: string | null };
type CourseCoupons = { id: string; title: string; priceCents: number; currency: string; coupons: Coupon[] };

/** Coupons on the organization's own courses. Organization admins create and switch them; instructors cannot. */
export function OrganizationCourseCoupons({ detail }: { detail: OrganizationDetail }) {
  const base = `/api/v1/organizations/${encodeURIComponent(detail.id)}`;
  const [courses, setCourses] = useState<CourseCoupons[] | null>(null);
  const [courseId, setCourseId] = useState("");
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [percentOff, setPercentOff] = useState("20");
  const [maxRedemptions, setMaxRedemptions] = useState("100");
  const [expires, setExpires] = useState("");
  const [autoApply, setAutoApply] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => apiFetch<CourseCoupons[]>(`${base}/course-coupons`).then((list) => { setCourses(list); setCourseId((current) => current || list[0]?.id || ""); });
  useEffect(() => { load().catch((reason) => setError(organizationErrorText(reason))); }, [base]);
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(null); try { await work(); await load(); } catch (reason) { setError(organizationErrorText(reason)); } finally { setBusy(false); } };

  const create = () => run(async () => {
    await apiFetch(`${base}/courses/${encodeURIComponent(courseId)}/coupons`, { method: "POST", json: { label, code: code.trim() || null, percentOff: Number(percentOff), maxRedemptions: Number(maxRedemptions), expiresAt: expires ? new Date(`${expires}T23:59:59`).toISOString() : null, autoApply } });
    setLabel(""); setCode(""); setExpires(""); setAutoApply(false);
  });
  const toggle = (course: CourseCoupons, coupon: Coupon) => run(async () => { await apiFetch(`${base}/courses/${encodeURIComponent(course.id)}/coupons/${encodeURIComponent(coupon.id)}`, { method: "PATCH", json: { active: !coupon.active } }); });
  const valid = courseId && label.trim() && (code.trim().length >= 3 || autoApply) && Number(percentOff) >= 1 && Number(percentOff) <= 100 && Number(maxRedemptions) >= 1;

  return <Panel title="Course coupons" description="Codes and automatic discounts for your own paid courses. Only organization admins manage these.">
    {courses && !courses.length ? <EmptyState>Coupons apply to published paid courses. You have none yet.</EmptyState> : null}
    {courses?.length ? <>
      <div className="space-y-3 rounded-xl bg-muted/40 p-4">
        <p className="font-medium">New coupon</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Course"><select aria-label="Course for coupon" value={courseId} onChange={(event) => setCourseId(event.target.value)} className={`${selectClass} w-full`}>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></Field>
          <Field label="Name"><input aria-label="Coupon name" value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} placeholder="Spring offer" className={inputClass} /></Field>
          <Field label="Code" hint={autoApply ? "Optional: applies automatically." : "Learners enter this."}><input aria-label="Coupon code" value={code} maxLength={32} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="SPRING20" className={`${inputClass} font-mono`} /></Field>
          <Field label="Percent off"><input aria-label="Percent off" type="number" min={1} max={100} value={percentOff} onChange={(event) => setPercentOff(event.target.value)} className={inputClass} /></Field>
          <Field label="Max uses"><input aria-label="Maximum redemptions" type="number" min={1} value={maxRedemptions} onChange={(event) => setMaxRedemptions(event.target.value)} className={inputClass} /></Field>
          <Field label="Ends (optional)"><input aria-label="Expiry date" type="date" value={expires} onChange={(event) => setExpires(event.target.value)} className={inputClass} /></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium"><input type="checkbox" checked={autoApply} onChange={(event) => setAutoApply(event.target.checked)} className="size-4 accent-primary" />Apply automatically</label>
          <div className="flex items-end justify-end"><Button type="button" size="sm" disabled={busy || !valid} loading={busy} onClick={() => void create()}>Create coupon</Button></div>
        </div>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {courses.filter((course) => course.coupons.length).map((course) => <div key={course.id} className="space-y-2">
        <p className="font-medium">{course.title} <span className="font-normal text-muted-foreground">· {course.currency} {(course.priceCents / 100).toFixed(2)}</span></p>
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">{course.coupons.map((coupon) => <li key={coupon.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
          <div className="min-w-0"><p className="font-medium">{coupon.label} · {coupon.percentOff}% off</p><p className="mt-0.5 text-muted-foreground">{coupon.code ? <code className="font-mono">{coupon.code}</code> : "No code"}{coupon.autoApply ? " · automatic" : ""} · {coupon.remaining} of {coupon.maxRedemptions} left{coupon.expiresAt ? ` · ends ${new Date(coupon.expiresAt).toLocaleDateString()}` : ""}</p></div>
          <div className="flex items-center gap-2"><Badge variant={coupon.active ? "default" : "outline"}>{coupon.active ? "On" : "Off"}</Badge><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void toggle(course, coupon)}>{coupon.active ? "Turn off" : "Turn on"}</Button></div>
        </li>)}</ul>
      </div>)}
    </> : null}
  </Panel>;
}
