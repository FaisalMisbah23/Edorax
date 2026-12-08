"use client";

import Link from "next/link";
import { BookOpen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Field, MoneyInput, PageHeading, Panel, Segmented, selectClass } from "@/components/organizations/organization-ui";
import { apiFetch } from "@/lib/api-client";
import { organizationErrorText } from "@/lib/organizations";
import type { OrganizationDetail } from "@/shared/api/organizations";
import { OrganizationCourseCreate } from "@/components/organizations/organization-course-create";
import { OrganizationEarnings } from "@/components/organizations/organization-earnings";
import { OrganizationSharing } from "@/components/organizations/organization-sharing";
import { OrganizationSeatManager } from "@/components/organizations/organization-seat-manager";

export function OrganizationCourses({ detail }: { detail: OrganizationDetail }) {
  const ownedIds = new Set(detail.courses.map((course) => course.id));
  const externalCourses = new Map<string, { course: OrganizationDetail["classes"][number]["courses"][number]; classes: string[] }>();
  for (const classroom of detail.classes) for (const course of classroom.courses) {
    if (ownedIds.has(course.id)) continue;
    const current = externalCourses.get(course.id) ?? { course, classes: [] };
    current.classes.push(classroom.name);
    externalCourses.set(course.id, current);
  }
  const isAdmin = detail.viewerRole === "ADMIN";
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const allSelected = detail.courses.length > 0 && selected.size === detail.courses.length;

  return <section aria-label="Organization courses" className="space-y-6">
    {isAdmin || detail.viewerRole === "MENTOR" ? <OrganizationCourseCreate organizationId={detail.id} /> : null}
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeading title="Organization courses" description="Admins choose who a course is for and what it costs. Mentors build the content." />
        {isAdmin && detail.courses.length > 1 ? <label className="flex cursor-pointer items-center gap-2 text-sm font-bold"><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(detail.courses.map((course) => course.id)))} className="size-4 accent-primary" />Select all</label> : null}
      </div>
      {isAdmin && selected.size > 0 ? <BulkAccessBar organizationId={detail.id} internalOnly={detail.type === "COMPANY"} courseIds={[...selected]} onClear={() => setSelected(new Set())} /> : null}
      {detail.courses.length
        ? <ul className="space-y-3">{detail.courses.map((course) => <li key={course.id}><CourseCard organizationId={detail.id} internalOnly={detail.type === "COMPANY"} course={course} isAdmin={isAdmin} selected={selected.has(course.id)} onToggle={() => toggle(course.id)} /></li>)}</ul>
        : <EmptyState>No organization courses yet. Create one above, or invite a mentor to create one.</EmptyState>}
    </div>
    {isAdmin ? <OrganizationSeatManager detail={detail} /> : null}
    {isAdmin ? <OrganizationSharing detail={detail} /> : null}
    {isAdmin && detail.type === "EDUCATION" ? <OrganizationEarnings detail={detail} /> : null}
    {externalCourses.size ? <Panel title="Other courses used by classes" description="These belong to individual instructors or the Edorax catalog. Seats you bought are assigned in the section above.">
      <ul className="divide-y">{[...externalCourses.values()].sort((a, b) => a.course.title.localeCompare(b.course.title)).map(({ course, classes }) => <li key={course.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><div><p className="font-medium">{course.title}</p><p className="mt-0.5 text-sm text-muted-foreground">Used in {classes.join(", ")}</p></div><Link href={`/courses/${encodeURIComponent(course.slug)}`} className={buttonVariants({ variant: "outline", size: "sm" })}>View course</Link></li>)}</ul>
    </Panel> : null}
  </section>;
}

type OrgCourse = OrganizationDetail["courses"][number];

function priceLabel(type: "FREE" | "PAID", cents: number | null, currency: string) {
  return type === "PAID" ? `${currency} ${((cents ?? 0) / 100).toFixed(2)}` : "Free";
}

function CourseCard({ organizationId, internalOnly, course, isAdmin, selected, onToggle }: { organizationId: string; internalOnly: boolean; course: OrgCourse; isAdmin: boolean; selected: boolean; onToggle: () => void }) {
  const both = course.visibility === "PUBLIC" && Boolean(course.internalPricingType);
  return <article className={`rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgb(10_15_44/4%)] ${selected ? "outline-2 outline-primary" : ""}`}>
    <div className="flex flex-wrap items-start justify-between gap-3 p-5">
      {isAdmin ? <input type="checkbox" aria-label={`Select ${course.title}`} checked={selected} onChange={onToggle} className="mt-1 size-4 shrink-0 accent-primary" /> : null}
      <div className="min-w-0 flex-1 space-y-2">
        <h3 className="text-base font-semibold leading-snug tracking-tight">{course.title}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={course.status === "PUBLISHED" ? "default" : "outline"}>{course.status === "PUBLISHED" ? "Published" : course.status === "DRAFT" ? "Draft" : "Archived"}</Badge>
          <Badge variant="secondary">{course.visibility === "PUBLIC" ? "Internal and external" : "Internal only"}</Badge>
        </div>
      </div>
      <Link href={`/workspace/courses/${encodeURIComponent(course.slug)}`} className={buttonVariants({ variant: "outline", size: "sm" })}><BookOpen className="mr-2 size-4" aria-hidden />Manage course</Link>
    </div>
    <dl className="grid gap-px border-t bg-border sm:grid-cols-2">
      <PriceTile label={both ? "Members pay" : "Price"} value={priceLabel(both ? course.internalPricingType! : course.pricingType, both ? course.internalPriceCents : course.priceCents, course.currency)} hint={both ? "Your own members" : "Your own members only"} />
      {both ? <PriceTile label="Public pays" value={priceLabel(course.pricingType, course.priceCents, course.currency)} hint="Everyone outside your organization" /> : <PriceTile label="Public" value="Not for sale" hint="Switch to internal and external to sell it" muted />}
    </dl>
    {isAdmin ? <CourseAccessControl organizationId={organizationId} internalOnly={internalOnly} course={course} /> : null}
  </article>;
}

function PriceTile({ label, value, hint, muted }: { label: string; value: string; hint: string; muted?: boolean }) {
  return <div className="bg-card px-5 py-3"><dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</dt><dd className={`mt-0.5 text-lg font-semibold tracking-tight ${muted ? "text-muted-foreground" : "text-foreground"}`}>{value}</dd><p className="text-xs text-muted-foreground">{hint}</p></div>;
}

function PriceRow({ title, hint, course, type, price, currency, onType, onPrice, onCurrency }: { title: string; hint: string; course: string; type: "FREE" | "PAID"; price: string; currency: string; onType: (value: "FREE" | "PAID") => void; onPrice: (value: string) => void; onCurrency?: (value: string) => void }) {
  return <Field label={title} hint={hint}>
    <div className="flex flex-wrap items-center gap-2">
      <Segmented label={`${title} for ${course}`} value={type} onChange={onType} options={[{ value: "FREE", label: "Free" }, { value: "PAID", label: "Paid" }]} />
      <MoneyInput label={`${title} amount for ${course}`} value={type === "PAID" ? price : ""} currency={currency} onChange={onPrice} onCurrency={onCurrency} disabled={type === "FREE"} />
    </div>
  </Field>;
}

function CourseAccessControl({ organizationId, internalOnly, course }: { organizationId: string; internalOnly: boolean; course: OrgCourse }) {
  const router = useRouter();
  const current = course.status === "DRAFT" ? "DRAFT" : course.visibility;
  const [setting, setSetting] = useState<"PUBLIC" | "ORGANIZATION" | "DRAFT">(current);
  const [pricingType, setPricingType] = useState(course.pricingType);
  const [price, setPrice] = useState(course.priceCents ? (course.priceCents / 100).toFixed(2) : "");
  const [internalType, setInternalType] = useState<"FREE" | "PAID">(course.internalPricingType ?? course.pricingType);
  const [internalPrice, setInternalPrice] = useState((course.internalPriceCents ?? course.priceCents) ? ((course.internalPriceCents ?? course.priceCents ?? 0) / 100).toFixed(2) : "");
  const [currency, setCurrency] = useState(course.currency ?? "USD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // A draft keeps the audience it already had. Internal-only has one price; internal and external has two.
  const audience = setting === "DRAFT" ? course.visibility : setting;
  const both = audience === "PUBLIC";
  const cents = (value: string) => Math.round(Number(value) * 100);
  const validPrice = (type: "FREE" | "PAID", value: string) => type === "FREE" || (Number.isFinite(Number(value)) && Number(value) > 0);
  const save = async () => {
    setBusy(true); setError(null); setSaved(false);
    try {
      await apiFetch(`/api/v1/organizations/${encodeURIComponent(organizationId)}/courses/${encodeURIComponent(course.id)}/access`, { method: "PATCH", json: {
        setting, pricingType, priceCents: pricingType === "PAID" ? cents(price) : 0, currency,
        ...(both ? { internalPricingType: internalType, internalPriceCents: internalType === "PAID" ? cents(internalPrice) : 0 } : {}),
      } });
      setSaved(true);
      router.refresh();
    } catch (reason) { setError(organizationErrorText(reason)); }
    finally { setBusy(false); }
  };
  const priceChanged = pricingType !== course.pricingType || (pricingType === "PAID" && cents(price) !== (course.priceCents ?? 0)) || currency.toUpperCase() !== (course.currency ?? "USD")
    || (both && (internalType !== (course.internalPricingType ?? course.pricingType) || (internalType === "PAID" && cents(internalPrice) !== (course.internalPriceCents ?? course.priceCents ?? 0))))
    || (both !== (course.visibility === "PUBLIC" && Boolean(course.internalPricingType)));
  const valid = validPrice(pricingType, price) && (!both || validPrice(internalType, internalPrice)) && currency.length === 3;
  const dirty = setting !== current || priceChanged;
  return <div className="space-y-4 border-t bg-muted/40 p-5">
    <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
      <Field label="Who is it for?">
        <select aria-label={`Audience for ${course.title}`} value={setting} onChange={(event) => { setSetting(event.target.value as typeof setting); setSaved(false); }} className={`${selectClass} w-full`}>
          <option value="ORGANIZATION">Internal only</option>{!internalOnly ? <option value="PUBLIC">Internal and external</option> : null}<option value="DRAFT">Draft (not open)</option>
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {both
          ? <>
              <PriceRow title="Internal price" hint="What your members pay." course={course.title} type={internalType} price={internalPrice} currency={currency} onType={(value) => { setInternalType(value); setSaved(false); }} onPrice={(value) => { setInternalPrice(value); setSaved(false); }} />
              <PriceRow title="External price" hint="What the public pays." course={course.title} type={pricingType} price={price} currency={currency} onType={(value) => { setPricingType(value); setSaved(false); }} onPrice={(value) => { setPrice(value); setSaved(false); }} onCurrency={(value) => { setCurrency(value); setSaved(false); }} />
            </>
          : <PriceRow title="Price" hint="One price, paid by your members." course={course.title} type={pricingType} price={price} currency={currency} onType={(value) => { setPricingType(value); setSaved(false); }} onPrice={(value) => { setPrice(value); setSaved(false); }} onCurrency={(value) => { setCurrency(value); setSaved(false); }} />}
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-end gap-3">
      {error ? <span role="alert" className="mr-auto text-sm text-destructive">{error}</span> : saved && !dirty ? <span role="status" className="mr-auto text-sm font-bold text-ok">Saved</span> : null}
      <Button type="button" size="sm" disabled={busy || !dirty || !valid} loading={busy} onClick={() => void save()}>Save changes</Button>
    </div>
  </div>;
}

type BulkResult = { updated: string[]; failed: Array<{ courseId: string; message: string }> };

/** Applies one audience and price to every ticked course. A course that cannot change is listed, the others still save. */
function BulkAccessBar({ organizationId, internalOnly, courseIds, onClear }: { organizationId: string; internalOnly: boolean; courseIds: string[]; onClear: () => void }) {
  const router = useRouter();
  const [setting, setSetting] = useState<"PUBLIC" | "ORGANIZATION" | "DRAFT">("ORGANIZATION");
  const [pricingType, setPricingType] = useState<"FREE" | "PAID">("FREE");
  const [price, setPrice] = useState("");
  const [internalType, setInternalType] = useState<"FREE" | "PAID">("FREE");
  const [internalPrice, setInternalPrice] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<BulkResult["failed"]>([]);
  const both = setting === "PUBLIC";
  const draft = setting === "DRAFT";
  const cents = (value: string) => Math.round(Number(value) * 100);
  const ok = (type: "FREE" | "PAID", value: string) => type === "FREE" || (Number.isFinite(Number(value)) && Number(value) > 0);
  const valid = draft || (ok(pricingType, price) && (!both || ok(internalType, internalPrice)) && currency.length === 3);
  const apply = async () => {
    setBusy(true); setError(null); setFailed([]);
    try {
      const result = await apiFetch<BulkResult>(`/api/v1/organizations/${encodeURIComponent(organizationId)}/courses/access`, { method: "PATCH", json: {
        courseIds, setting,
        ...(draft ? {} : { pricingType, priceCents: pricingType === "PAID" ? cents(price) : 0, currency, ...(both ? { internalPricingType: internalType, internalPriceCents: internalType === "PAID" ? cents(internalPrice) : 0 } : {}) }),
      } });
      setFailed(result.failed);
      router.refresh();
      if (!result.failed.length) onClear();
    } catch (reason) { setError(organizationErrorText(reason)); }
    finally { setBusy(false); }
  };
  return <div role="region" aria-label="Bulk course settings" className="space-y-4 rounded-lg border-2 border-primary bg-secondary p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-base font-semibold tracking-tight">{courseIds.length} course{courseIds.length === 1 ? "" : "s"} selected</p>
      <Button type="button" size="sm" variant="ghost" onClick={onClear}>Clear selection</Button>
    </div>
    <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
      <Field label="Who is it for?"><select aria-label="Audience for selected courses" value={setting} onChange={(event) => setSetting(event.target.value as typeof setting)} className={`${selectClass} w-full`}>
        <option value="ORGANIZATION">Internal only</option>{!internalOnly ? <option value="PUBLIC">Internal and external</option> : null}<option value="DRAFT">Draft (not open)</option></select></Field>
      {draft ? <p className="self-end text-sm text-muted-foreground">The selected courses close for enrollment. Their prices stay as they are.</p> : <div className="grid gap-4 sm:grid-cols-2">
        {both
          ? <>
              <PriceRow title="Internal price" hint="What your members pay." course="selected courses" type={internalType} price={internalPrice} currency={currency} onType={setInternalType} onPrice={setInternalPrice} />
              <PriceRow title="External price" hint="What the public pays." course="selected courses" type={pricingType} price={price} currency={currency} onType={setPricingType} onPrice={setPrice} onCurrency={setCurrency} />
            </>
          : <PriceRow title="Price" hint="One price, paid by your members." course="selected courses" type={pricingType} price={price} currency={currency} onType={setPricingType} onPrice={setPrice} onCurrency={setCurrency} />}
      </div>}
    </div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {failed.length ? <div role="alert" className="space-y-1 rounded-md bg-card p-3 text-sm"><p className="font-medium text-destructive">{failed.length} course{failed.length === 1 ? "" : "s"} could not be changed. The rest were saved.</p><ul className="list-disc pl-5 text-muted-foreground">{failed.map((item) => <li key={item.courseId}>{item.message}</li>)}</ul></div> : null}
    <div className="flex justify-end"><Button type="button" size="sm" disabled={busy || !valid} loading={busy} onClick={() => void apply()}>Apply to {courseIds.length} course{courseIds.length === 1 ? "" : "s"}</Button></div>
  </div>;
}
