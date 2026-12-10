import { redirect } from "next/navigation";

/** Compatibility URL used by the organization course list. */
export default async function OrganizationWorkspaceCoursePage({ params }: { params: Promise<{ courseSlug: string }> }) {
  const { courseSlug } = await params;
  redirect(`/courses/${encodeURIComponent(courseSlug)}/edit`);
}
