"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import type { OrganizationDetail } from "@/shared/api/organizations";

type CouponRow = { id: string; label: string; code: string | null; percentOff: number; maxRedemptions: number; redemptionCount: number; remaining: number; maxSpendCents: number | null; spentCents: number; active: boolean; expiresAt: string | null; course: { title: string } | null };

export function OrganizationCoupons({ detail }: { detail: OrganizationDetail }) {
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [percentOff, setPercentOff] = useState("100");
  const [maxRedemptions, setMaxRedemptions] = useState("25");
  const [maxSpendDollars, setMaxSpendDollars] = useState("500");
  const [rows, setRows] = useState<CouponRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/v1/organizations/${encodeURIComponent(detail.id)}/coupons`;

  async function refresh() { setRows(await apiFetch<CouponRow[]>(base)); }
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [base]);
  async function create() {
    setBusy(true); setError(null);
    try {
      await apiFetch(base, { method: "POST", json: { label, code: code || null, percentOff: Number(percentOff), maxRedemptions: Number(maxRedemptions), maxSpendCents: Math.round(Number(maxSpendDollars) * 100) } });
      setLabel(""); setCode(""); await refresh();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not create coupon."); }
    finally { setBusy(false); }
  }

  return <section className="max-w-2xl space-y-5 rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)] p-5">
    <div><h2 className="text-2xl font-semibold tracking-tight text-foreground">Organization coupons</h2><p className="mt-1 text-sm text-muted-foreground">Create limited use discounts for organization learners. Redemption limits control total spend.</p></div>
    <div className="grid gap-3 sm:grid-cols-2">
      <input className="h-10 rounded-md border border-input bg-background shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 px-3 text-sm" placeholder="Coupon name" value={label} onChange={(e) => setLabel(e.target.value)} />
      <input className="h-10 rounded-md border border-input bg-background shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 px-3 text-sm" placeholder="Code (optional)" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
      <label className="text-sm">Discount %<input className="mt-1 h-10 w-full rounded-md border border-input bg-background shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 px-3" type="number" min="1" max="100" value={percentOff} onChange={(e) => setPercentOff(e.target.value)} /></label>
      <label className="text-sm">Maximum redemptions<input className="mt-1 h-10 w-full rounded-md border border-input bg-background shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 px-3" type="number" min="1" value={maxRedemptions} onChange={(e) => setMaxRedemptions(e.target.value)} /></label>
      <label className="text-sm">Spend limit (USD)<input className="mt-1 h-10 w-full rounded-md border border-input bg-background shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 px-3" type="number" min="1" step="0.01" value={maxSpendDollars} onChange={(e) => setMaxSpendDollars(e.target.value)} /></label>
    </div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex flex-wrap gap-2"><Button disabled={busy || label.trim().length < 2} onClick={create}>{busy ? "Saving…" : "Create coupon"}</Button><Button variant="outline" onClick={() => refresh().catch((e) => setError(e.message))}>Refresh coupons</Button></div>
    {rows.length ? <ul className="divide-y">{rows.map((row) => <li key={row.id} className="flex justify-between gap-3 py-3 text-sm"><span>{row.label}{row.code ? ` · ${row.code}` : ""}<span className="block text-muted-foreground">{row.percentOff}% off · {row.course?.title ?? "Any course"}</span></span><span className="text-right">{row.redemptionCount}/{row.maxRedemptions} used<span className="block text-muted-foreground">${(row.spentCents / 100).toFixed(2)} / ${((row.maxSpendCents ?? 0) / 100).toFixed(2)}</span></span></li>)}</ul> : null}
  </section>;
}
