"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, Panel } from "@/components/organizations/organization-ui";

export function OrganizationCourseCreate({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function create(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      const result = await apiFetch<{ courseSlug: string }>(`/api/v1/organizations/${encodeURIComponent(organizationId)}/courses`, { method: "POST", json: { title, description } });
      router.push(`/workspace/courses/${encodeURIComponent(result.courseSlug)}`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not create course."); setBusy(false); }
  }
  return <Panel title="Create an organization course" description="Start with a private draft, then build the curriculum in the instructor workspace. An admin sets who it is for and its price.">
    <form onSubmit={(event) => void create(event)} className="space-y-3">
      <Field label="Title"><Input aria-label="Course title" placeholder="Intro to Kubernetes" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required className="h-10" /></Field>
      <Field label="Short description (optional)"><Textarea aria-label="Course description" placeholder="What will learners be able to do?" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} className="min-h-20" /></Field>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button disabled={busy || title.trim().length < 3} loading={busy}>Create private course</Button>
    </form>
  </Panel>;
}
