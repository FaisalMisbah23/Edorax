"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, DollarSign, Globe, UserCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { formatPriceCents } from "@/lib/format-price";
import { organizationErrorText } from "@/lib/organizations";
import { StatTile } from "@/components/organizations/organization-ui";
import { AdminEmptyState, AdminTable, AdminTableBody, AdminTableCell, AdminTableHead, AdminTableHeaderCell, AdminTableRow, adminSelectClassName } from "@/components/admin/admin-ui";
import type { OrganizationDetail } from "@/shared/api/organizations";

type Row = { id: string; learner: string; email: string | null; signedUp: boolean; unlinked: boolean; audience: "MEMBER" | "EXTERNAL"; course: { id: string; title: string }; lifecycle: string; source: string; progressPercent: number; enrolledAt: string; completedAt: string | null; amountCents: number; dueCents: number; currency: string };
type Result = { summary: { total: number; members: number; external: number; completed: number; paidCents: number }; page: number; pageSize: number; total: number; rows: Row[] };

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const STATUS_LABEL: Record<string, string> = { ACTIVE: "Active", COMPLETED: "Completed", PAYMENT_REQUIRED: "Awaiting payment", PENDING_ACCOUNT: "Not signed up", CANCELLED: "Cancelled", EXPIRED: "Expired" };
/** Only how the organization itself put someone in a course is worth showing. Self sign-ups already read as External or Member. */
const ORG_SOURCE_LABEL: Record<string, string> = { ORGANIZATION: "Assigned by organization", INVITE: "Invited", PATHMENT: "Via Pathment" };

/** Everyone enrolled in the organization's own courses, laid out like the admin and instructor lists. */
export function OrganizationEnrollments({ detail }: { detail: OrganizationDetail }) {
  const [courseId, setCourseId] = useState("");
  const [audience, setAudience] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page) });
    if (courseId) params.set("courseId", courseId);
    if (audience) params.set("audience", audience);
    if (status) params.set("status", status);
    if (query) params.set("q", query);
    apiFetch<Result>(`/api/v1/organizations/${encodeURIComponent(detail.id)}/enrollments?${params}`).then((result) => { setData(result); setError(null); }).catch((reason) => setError(organizationErrorText(reason)));
  }, [detail.id, courseId, audience, status, query, page]);

  // Typing searches after a short pause, like the admin lists.
  useEffect(() => { const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350); return () => clearTimeout(timer); }, [search]);

  const filtering = Boolean(courseId || audience || status || query);
  const reset = () => { setCourseId(""); setAudience(""); setStatus(""); setSearch(""); setQuery(""); setPage(1); };
  const change = (apply: () => void) => { apply(); setPage(1); };
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const first = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  const metrics = data ? [
    { label: "Enrolled", value: String(data.summary.total), note: "Across your courses", icon: Users, tone: "primary" as const },
    { label: "Members", value: String(data.summary.members), note: "Your own people", icon: UserCheck, tone: "blue" as const },
    { label: "External", value: String(data.summary.external), note: "Outside learners", icon: Globe, tone: "amber" as const },
    { label: "Completed", value: String(data.summary.completed), note: "Finished the course", icon: CheckCircle2, tone: "green" as const },
    { label: "Sales", value: formatPriceCents(data.summary.paidCents), note: "Paid by learners", icon: DollarSign, tone: "green" as const },
  ] : [];
  const field = "flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground lg:min-w-40";

  return <section aria-label="Enrollments" className="space-y-6">
    <div>
      <h2 className="text-2xl font-semibold tracking-tight text-foreground">Enrollments</h2>
      <p className="mt-1 text-sm text-muted-foreground">Everyone enrolled in your organization’s courses, including outside learners who bought them.</p>
    </div>

    {metrics.length ? <section aria-label="Enrollment overview" className="grid grid-cols-2 gap-4 lg:grid-cols-5">
      {metrics.map((metric) => <StatTile key={metric.label} label={metric.label} value={metric.value} note={metric.note} icon={metric.icon} tone={metric.tone} />)}
    </section> : null}

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
      <label className={`${field} lg:min-w-64`}>Search learner<input aria-label="Search learners" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or email" className={adminSelectClassName} /></label>
      <label className={field}>Course<select aria-label="Filter by course" value={courseId} onChange={(event) => change(() => setCourseId(event.target.value))} className={adminSelectClassName}><option value="">All courses</option>{detail.courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
      <label className={field}>Who<select aria-label="Filter by audience" value={audience} onChange={(event) => change(() => setAudience(event.target.value))} className={adminSelectClassName}><option value="">Everyone</option><option value="MEMBER">Members</option><option value="EXTERNAL">External</option></select></label>
      <label className={field}>Access<select aria-label="Filter by status" value={status} onChange={(event) => change(() => setStatus(event.target.value))} className={adminSelectClassName}><option value="">Any</option><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option><option value="PAYMENT_REQUIRED">Payment required</option><option value="CANCELLED">Cancelled</option></select></label>
      {filtering ? <div className="pb-0.5"><Button type="button" variant="ghost" size="sm" onClick={reset}>Clear filters</Button></div> : null}
    </div>

    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

    {data && data.rows.length === 0 ? <AdminEmptyState title={filtering ? "No enrollments match these filters" : "No enrollments yet"} description={filtering ? "Try a different search, course or access state." : "Enrollments appear here as learners join your courses."} /> : null}
    {data?.rows.length ? <AdminTable minWidth="900px">
      <AdminTableHead><tr>
        <AdminTableHeaderCell>Learner</AdminTableHeaderCell>
        <AdminTableHeaderCell>Course</AdminTableHeaderCell>
        <AdminTableHeaderCell className="w-px whitespace-nowrap">Enrolled</AdminTableHeaderCell>
        <AdminTableHeaderCell className="w-px whitespace-nowrap">Progress</AdminTableHeaderCell>
        <AdminTableHeaderCell align="right" className="w-px whitespace-nowrap">Paid</AdminTableHeaderCell>
      </tr></AdminTableHead>
      <AdminTableBody>{data.rows.map((row) => <AdminTableRow key={row.id}>
        <AdminTableCell>
          <p className="truncate font-medium">{row.learner}</p>
          {row.email && row.email !== row.learner ? <p className="truncate font-mono text-xs text-muted-foreground">{row.email}</p> : null}
          {row.signedUp ? null : <p className="text-xs text-muted-foreground">{row.unlinked ? "Account not linked" : "Not signed up yet"}</p>}
        </AdminTableCell>
        <AdminTableCell>
          <p className="truncate">{row.course.title}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge variant={row.audience === "MEMBER" ? "secondary" : "outline"}>{row.audience === "MEMBER" ? "Member" : "External"}</Badge>
            <Badge variant={row.lifecycle === "COMPLETED" ? "default" : "outline"}>{STATUS_LABEL[row.lifecycle] ?? row.lifecycle}</Badge>
            {ORG_SOURCE_LABEL[row.source] ? <Badge variant="outline">{ORG_SOURCE_LABEL[row.source]}</Badge> : null}
          </div>
        </AdminTableCell>
        <AdminTableCell className="w-px whitespace-nowrap tabular-nums text-muted-foreground">{dateFormat.format(new Date(row.enrolledAt))}</AdminTableCell>
        <AdminTableCell className="w-px whitespace-nowrap"><div className="flex items-center gap-2"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden><div className="h-full bg-primary" style={{ width: `${row.progressPercent}%` }} /></div><span className="tabular-nums text-muted-foreground">{row.progressPercent}%</span></div></AdminTableCell>
        <AdminTableCell align="right" className="w-px whitespace-nowrap tabular-nums font-medium">{row.amountCents > 0 ? formatPriceCents(row.amountCents, row.currency) : row.dueCents > 0 ? <span className="font-normal text-muted-foreground">{formatPriceCents(row.dueCents, row.currency)} due</span> : <span className="font-normal text-muted-foreground">—</span>}</AdminTableCell>
      </AdminTableRow>)}</AdminTableBody>
    </AdminTable> : null}

    {data && data.total > 0 ? <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground">{pageCount > 1 ? `${first}–${last} of ${data.total} · page ${data.page} of ${pageCount}` : `${data.total} result${data.total === 1 ? "" : "s"}`}</p>
      {pageCount > 1 ? <div className="flex items-center gap-1.5"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Next</Button></div> : null}
    </nav> : null}
  </section>;
}
