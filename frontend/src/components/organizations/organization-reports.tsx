"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import type { OrganizationDetail } from "@/shared/api/organizations";
import { Button } from "@/components/ui/button";

type Row = { memberId: string; memberName: string; email: string | null; team: string; courseId: string; course: string; enrollment: string; progressPercent: number; completedAt: string | null; timeSpentSeconds: number };

export function OrganizationReports({ detail }: { detail: OrganizationDetail }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState(detail.billingEmail ?? "");
  const [dayOfWeek, setDayOfWeek] = useState("1");
  const [saved, setSaved] = useState(false);
  useEffect(() => { setLoading(true); apiFetch<Row[]>(`/api/v1/organizations/${encodeURIComponent(detail.id)}/reports`).then(setRows).catch((e) => setError(e.message)).finally(() => setLoading(false)); }, [detail.id]);
  async function schedule() {
    setError(null); setSaved(false);
    try { await apiFetch(`/api/v1/organizations/${encodeURIComponent(detail.id)}/reports/schedule`, { method: "POST", json: { email, dayOfWeek: Number(dayOfWeek) } }); setSaved(true); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not schedule report."); }
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-semibold tracking-tight text-foreground">{detail.type === "COMPANY" ? "Team training reports" : "Learner reports"}</h2><p className="mt-1 text-sm text-muted-foreground">Enrollment, progress, completion, and recorded study time by {detail.type === "COMPANY" ? "employee, team, and" : "learner, class, and"} course.</p></div><Link className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-medium shadow-xs hover:bg-muted" href={`/api/v1/organizations/${encodeURIComponent(detail.id)}/reports.csv`}>Download CSV</Link></div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)]"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground"><tr>{["Member", "Team", "Course", "Enrollment", "Progress", "Completed", "Study time"].map((head) => <th key={head} className="px-4 py-3 font-medium">{head}</th>)}</tr></thead><tbody className="divide-y divide-border">{rows.map((row) => <tr key={`${row.memberId}:${row.courseId}`} className="transition-colors hover:bg-primary/[0.03]"><td className="px-4 py-3 align-middle">{row.memberName}</td><td className="px-4 py-3 align-middle">{row.team}</td><td className="px-4 py-3 align-middle">{row.course}</td><td className="px-4 py-3 align-middle">{row.enrollment}</td><td className="px-4 py-3 align-middle">{row.progressPercent}%</td><td className="px-4 py-3 align-middle">{row.completedAt ? new Date(row.completedAt).toLocaleDateString() : "—"}</td><td className="px-4 py-3 align-middle">{Math.round(row.timeSpentSeconds / 60)} min</td></tr>)}{loading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">Loading reports…</td></tr> : null}{!loading && !rows.length && !error ? <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">No class enrollment data yet.</td></tr> : null}</tbody></table></div>
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)] p-4"><label className="space-y-1 text-sm">Weekly email<input className="block h-10 rounded-md border border-input bg-background shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 px-3" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="reports@company.com" /></label><label className="space-y-1 text-sm">Send on<select className="block h-10 rounded-md border border-input bg-background shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 px-3" value={dayOfWeek} onChange={(e) => setDayOfWeek(e.target.value)}>{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label><Button variant="outline" disabled={!email} onClick={() => void schedule()}>Schedule weekly report</Button>{saved ? <span role="status" className="text-sm text-muted-foreground">Weekly report scheduled.</span> : null}</div>
  </section>;
}
