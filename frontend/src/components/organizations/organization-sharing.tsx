"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, MoneyInput, Panel, Segmented, inputClass, selectClass } from "@/components/organizations/organization-ui";
import { apiFetch } from "@/lib/api-client";
import { organizationErrorText } from "@/lib/organizations";
import type { OrganizationDetail } from "@/shared/api/organizations";

type Share = { id: string; seats: number; pricingType: "FREE" | "PAID"; priceCents: number; currency: string; status: string; createdAt: string; course: { id: string; title: string }; toOrganization?: { name: string }; fromOrganization?: { name: string } };
type Shares = { sent: Share[]; received: Share[] };

const terms = (share: Share) => share.pricingType === "PAID" ? `${share.currency} ${(share.priceCents / 100).toFixed(2)} per seat` : "Free";

/** Share courses with other organizations by share ID, and accept courses shared with you. */
export function OrganizationSharing({ detail }: { detail: OrganizationDetail }) {
  const router = useRouter();
  const base = `/api/v1/organizations/${encodeURIComponent(detail.id)}`;
  const [code, setCode] = useState<string | null>(null);
  const [shares, setShares] = useState<Shares>({ sent: [], received: [] });
  const [courseIds, setCourseIds] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Array<{ courseId: string; message: string }>>([]);
  const [recipient, setRecipient] = useState("");
  const [seats, setSeats] = useState("10");
  const [pricingType, setPricingType] = useState<"FREE" | "PAID">("FREE");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ownCourses = detail.courses.filter((course) => course.status === "PUBLISHED");

  const load = async () => {
    const [codeResult, list] = await Promise.all([apiFetch<{ shareCode: string }>(`${base}/share-code`), apiFetch<Shares>(`${base}/shares`)]);
    setCode(codeResult.shareCode); setShares(list);
  };
  useEffect(() => { load().catch((reason) => setError(organizationErrorText(reason))); }, [base]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await work(); await load(); router.refresh(); } catch (reason) { setError(organizationErrorText(reason)); } finally { setBusy(false); }
  };
  const send = () => run(async () => {
    setFailed([]);
    const result = await apiFetch<{ created: string[]; failed: Array<{ courseId: string; message: string }> }>(`${base}/shares/bulk`, { method: "POST", json: { courseIds: [...courseIds], recipientShareCode: recipient, seats: Number(seats), pricingType, priceCents: pricingType === "PAID" ? Math.round(Number(price) * 100) : 0, currency } });
    setFailed(result.failed);
    setCourseIds(new Set(result.failed.map((item) => item.courseId)));
    if (!result.failed.length) setRecipient("");
  });
  const toggleCourse = (id: string) => setCourseIds((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const accept = (id: string) => run(async () => {
    const result = await apiFetch<{ url: string | null }>(`${base}/shares/${encodeURIComponent(id)}/accept`, { method: "POST" });
    if (result.url) window.location.assign(result.url);
  });
  const act = (id: string, action: "decline" | "revoke") => run(async () => { await apiFetch(`${base}/shares/${encodeURIComponent(id)}/${action}`, { method: "POST" }); });
  const valid = Boolean(courseIds.size > 0 && recipient.trim().length >= 6 && Number(seats) >= 1 && (pricingType === "FREE" || Number(price) > 0) && currency.length === 3);
  const copy = async () => { if (code) { await navigator.clipboard.writeText(code).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 1500); } };

  return <Panel title="Share courses with other organizations" description="Give another organization seats in one of your courses, free or paid. They accept, then assign the seats to their own members and classes.">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary p-4">
      <div><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Your share ID</p><code className="font-mono text-lg font-bold tracking-wider text-foreground">{code ?? "…"}</code><p className="mt-0.5 text-xs text-muted-foreground">Give this to organizations that want to share a course with you.</p></div>
      <Button type="button" size="sm" variant="outline" disabled={!code} onClick={() => void copy()}>{copied ? "Copied" : "Copy ID"}</Button>
    </div>

    <div className="space-y-3 rounded-xl border border-border p-4">
      <p className="font-medium">Share your courses</p>
      <Field label={`Courses (${courseIds.size} selected)`}>
        {ownCourses.length ? <ul className="max-h-48 divide-y overflow-auto rounded-md border-2 border-input bg-card">{ownCourses.map((course) => <li key={course.id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted"><input type="checkbox" checked={courseIds.has(course.id)} onChange={() => toggleCourse(course.id)} className="size-4 accent-primary" />{course.title}</label></li>)}</ul> : <p className="text-sm text-muted-foreground">Publish a course first. Only published courses can be shared.</p>}
      </Field>
      <div className="grid gap-3 sm:grid-cols-[1fr_6rem]">
        <Field label="Their share ID"><input aria-label="Recipient share ID" value={recipient} onChange={(event) => setRecipient(event.target.value.toUpperCase())} placeholder="ORG-XXXXXXXX" className={`${inputClass} font-mono`} /></Field>
        <Field label="Seats per course"><input aria-label="Seats" type="number" min={1} value={seats} onChange={(event) => setSeats(event.target.value)} className={inputClass} /></Field>
      </div>
      <Field label="Price per seat"><div className="flex flex-wrap items-center gap-2">
        <Segmented label="Share pricing" value={pricingType} onChange={setPricingType} options={[{ value: "FREE", label: "Free" }, { value: "PAID", label: "Paid" }]} />
        <MoneyInput label="Price per seat" value={pricingType === "PAID" ? price : ""} currency={currency} onChange={setPrice} onCurrency={setCurrency} disabled={pricingType === "FREE"} />
      </div></Field>
      {failed.length ? <div role="alert" className="space-y-1 rounded-md bg-muted/40 p-3 text-sm"><p className="font-medium text-destructive">{failed.length} course{failed.length === 1 ? "" : "s"} not shared. The rest were sent.</p><ul className="list-disc pl-5 text-muted-foreground">{failed.map((item) => <li key={item.courseId}>{ownCourses.find((course) => course.id === item.courseId)?.title ?? "Course"}: {item.message}</li>)}</ul></div> : null}
      <div className="flex justify-end"><Button type="button" size="sm" disabled={busy || !valid} loading={busy} onClick={() => void send()}>Share {courseIds.size || ""} course{courseIds.size === 1 ? "" : "s"}</Button></div>
    </div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

    <ShareList title="Shared with you" empty="Nothing has been shared with you yet." shares={shares.received} party={(share) => `from ${share.fromOrganization?.name ?? "another organization"}`}
      actions={(share) => share.status === "PENDING" ? <><Button size="sm" disabled={busy} onClick={() => void accept(share.id)}>{share.pricingType === "PAID" ? "Accept and pay" : "Accept"}</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void act(share.id, "decline")}>Decline</Button></> : null} />
    <ShareList title="Shared by you" empty="You haven’t shared a course yet." shares={shares.sent} party={(share) => `to ${share.toOrganization?.name ?? "another organization"}`}
      actions={(share) => share.status === "PENDING" ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(share.id, "revoke")}>Revoke</Button> : null} />
  </Panel>;
}

function ShareList({ title, empty, shares, party, actions }: { title: string; empty: string; shares: Share[]; party: (share: Share) => string; actions: (share: Share) => React.ReactNode }) {
  return <div className="space-y-2"><p className="font-medium">{title}</p>
    {shares.length ? <ul className="divide-y divide-border overflow-hidden rounded-xl border">{shares.map((share) => <li key={share.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0"><p className="font-medium">{share.course.title}</p><p className="mt-0.5 text-sm text-muted-foreground">{share.seats} seats · {terms(share)} · {party(share)}</p></div>
      <div className="flex items-center gap-2"><Badge variant={share.status === "ACCEPTED" ? "default" : share.status === "PENDING" ? "secondary" : "outline"}>{share.status.charAt(0) + share.status.slice(1).toLowerCase()}</Badge>{actions(share)}</div>
    </li>)}</ul> : <p className="text-sm text-muted-foreground">{empty}</p>}
  </div>;
}
