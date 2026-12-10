import { redirect } from "next/navigation";

export default async function OrganizationAliasPage({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  redirect(`/organizations/${encodeURIComponent(organizationId)}`);
}
