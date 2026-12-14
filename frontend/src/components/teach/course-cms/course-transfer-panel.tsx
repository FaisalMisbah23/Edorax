"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Loader2, Mail, X } from "lucide-react";
import type { CourseTransferOptions } from "@/shared/api/teach";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inviteCourseTransfer, revokeCourseTransfer, transferCourseToOrganization } from "@/server/actions/course-transfer";

/** Hand an individual course to an organization the owner belongs to, or to another mentor by email. */
export function CourseTransferPanel({ courseId, courseSlug, options }: { courseId: string; courseSlug: string; options: CourseTransferOptions }) {
  const router = useRouter();
  const [organizationId, setOrganizationId] = useState(options.organizations[0]?.id ?? "");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<"org" | "email" | null>(null);
  const [message, setMessage] = useState("");
  const [confirmOrg, setConfirmOrg] = useState(false);
  const disabled = !options.canTransfer;

  return (
    <section className="space-y-5 rounded-xl border bg-card p-5" aria-labelledby="course-transfer-heading">
      <div>
        <h2 id="course-transfer-heading" className="text-lg font-semibold">Hand over this course</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Sales after the move go to the new owner. Learners keep their progress and access. When you give it to another mentor you stay on as a course creator; in an organization the organization’s admins take over pricing, discounts and earnings.
        </p>
      </div>
      {options.blockedReason ? <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{options.blockedReason}</p> : null}
      {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Building2 className="size-4" /> Move into an organization</h3>
          {options.organizations.length === 0 ? (
            <p className="text-sm text-muted-foreground">You are not an admin or mentor of any organization yet. Ask an organization admin to invite you as a mentor.</p>
          ) : (
            <>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={organizationId} onChange={(event) => { setOrganizationId(event.target.value); setConfirmOrg(false); }} disabled={disabled} aria-label="Organization">
                {options.organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
              </select>
              <label className="flex items-start gap-2 text-sm text-muted-foreground">
                <input type="checkbox" className="mt-1 size-4" checked={confirmOrg} onChange={(event) => setConfirmOrg(event.target.checked)} disabled={disabled} />
                I understand the organization will own this course and only its admins can move it back.
              </label>
              <Button type="button" disabled={disabled || !confirmOrg || !organizationId || busy !== null} onClick={async () => {
                setBusy("org"); setMessage("");
                const result = await transferCourseToOrganization({ courseId, courseSlug, organizationId });
                setBusy(null);
                if (!result.ok) { setMessage(result.errors.join(" ")); return; }
                router.refresh();
              }}>{busy === "org" ? <Loader2 className="animate-spin" /> : <Building2 />} Move course</Button>
            </>
          )}
        </div>

        <form className="space-y-3 rounded-lg border p-4" onSubmit={async (event) => {
          event.preventDefault(); setBusy("email"); setMessage("");
          const result = await inviteCourseTransfer({ courseId, courseSlug, email });
          setBusy(null);
          if (!result.ok) { setMessage(result.errors.join(" ")); return; }
          setMessage(result.emailSent ? "Offer sent. The course moves when they accept." : `Email is not configured. Share this link with them: ${result.url}`);
          setEmail("");
          router.refresh();
        }}>
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Mail className="size-4" /> Give to another mentor</h3>
          <Input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="mentor@example.com" aria-label="New owner email" disabled={disabled} />
          <p className="text-xs text-muted-foreground">They must sign in with this email and accept within 7 days.</p>
          <Button type="submit" disabled={disabled || busy !== null}>{busy === "email" ? <Loader2 className="animate-spin" /> : <Mail />} Send offer</Button>
        </form>
      </div>

      {options.pending.length ? (
        <div className="divide-y rounded-lg border">
          {options.pending.map((offer) => (
            <div key={offer.id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <div className="min-w-0"><p className="truncate font-medium">Waiting for {offer.email}</p><p className="text-xs text-muted-foreground">Expires {new Date(offer.expiresAt).toLocaleDateString()}</p></div>
              <Button type="button" variant="outline" size="sm" onClick={async () => {
                const result = await revokeCourseTransfer({ courseId, courseSlug, transferId: offer.id });
                if (!result.ok) { setMessage(result.errors.join(" ")); return; }
                router.refresh();
              }}><X /> Cancel</Button>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
