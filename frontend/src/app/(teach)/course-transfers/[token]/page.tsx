import { redirect } from "next/navigation";
import { requireTeachSurface } from "@/server/auth/guards";
import { acceptCourseTransfer } from "@/server/actions/course-transfer";
import { Button } from "@/components/ui/button";

export default async function AcceptCourseTransferPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const query = await searchParams;
  await requireTeachSurface();
  async function accept() {
    "use server";
    const result = await acceptCourseTransfer(token);
    if (!result.ok) redirect(`/course-transfers/${encodeURIComponent(token)}?error=${encodeURIComponent(result.errors.join(" "))}`);
    redirect(`/courses/${result.courseSlug}/edit`);
  }
  return <main className="mx-auto max-w-lg px-5 py-20">
    <div className="rounded-2xl border bg-card p-7 text-center">
      <h1 className="text-2xl font-semibold">Take over a course</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Accepting makes you the owner. You receive the earnings from sales after this point, and the previous owner stays on as a course creator. The offer must match your signed-in email.</p>
      {query.error ? <p role="alert" className="mt-4 text-sm text-destructive">{query.error}</p> : null}
      <form action={accept}><Button className="mt-6">Accept course</Button></form>
    </div>
  </main>;
}
