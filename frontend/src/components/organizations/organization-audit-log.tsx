"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import type { OrganizationDetail } from "@/shared/api/organizations";

type EventRow = { id: string; actorId: string | null; action: string; summary: string; createdAt: string };

export function OrganizationAuditLog({ detail }: { detail: OrganizationDetail }) {
  const [rows, setRows] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setLoading(true); apiFetch<EventRow[]>(`/api/v1/organizations/${encodeURIComponent(detail.id)}/audit-log`).then(setRows).catch((e) => setError(e.message)).finally(() => setLoading(false)); }, [detail.id]);
  return <section className="space-y-4"><div><h2 className="text-2xl font-semibold tracking-tight text-foreground">Audit log</h2><p className="mt-1 text-sm text-muted-foreground">Recent organization role changes, seat assignments, coupons, and completed spend.</p></div>{error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}<ol className="divide-y divide-border overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)]">{rows.map((row) => <li key={row.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm transition-colors hover:bg-primary/[0.03]"><span>{row.summary}</span><time className="text-muted-foreground">{new Date(row.createdAt).toLocaleString()}</time></li>)}{loading ? <li className="px-4 py-8 text-center text-sm text-muted-foreground">Loading audit events…</li> : null}{!loading && !rows.length && !error ? <li className="px-4 py-8 text-center text-sm text-muted-foreground">No organization events recorded yet.</li> : null}</ol></section>;
}
