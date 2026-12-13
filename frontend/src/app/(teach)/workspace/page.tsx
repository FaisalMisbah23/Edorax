import type { Metadata } from "next";
import type { TeachDashboardView } from "@/shared/api/teach-dashboard";
import { requireTeachSurface } from "@/server/auth/guards";
import { nowMs } from "@/server/time";
import { serverApiFetch } from "@/lib/api-server";
import { InstructorDashboard } from "@/components/teach/dashboard/instructor-dashboard";

export const metadata: Metadata = { title: "Instructor dashboard" };

export default async function TeachWorkspaceDashboardPage() {
  await requireTeachSurface();
  const view = await serverApiFetch<TeachDashboardView>("/api/v1/teach/dashboard");
  return <InstructorDashboard view={view} nowMs={nowMs()} />;
}
