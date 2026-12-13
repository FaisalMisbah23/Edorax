// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
/** Shared response types for the Educator (EDUCATION) organization admin dashboard. */

export interface EducatorOrgDashboardKpis {
  activeCohorts: number;
  totalLearners: number;
  activeLearners7d: number;
  completionRatePercent: number;
  certificatesTotal: number;
  certificates30d: number;
  pendingReviews: number;
  openHelpThreads: number;
}

export interface EducatorInstructorWorkloadRow {
  userId: string;
  name: string;
  email: string;
  classCount: number;
  learnerCount: number;
  pendingReviews: number;
  openHelpThreads: number;
}

export interface EducatorCohortHealthRow {
  id: string;
  name: string;
  teacherName: string;
  memberCount: number;
  courseCount: number;
  avgProgressPercent: number;
  overdueCount: number;
  nextDueAt: string | null;
}

export interface EducatorCourseSnapshotRow {
  id: string;
  slug: string;
  title: string;
  enrolledCount: number;
  completedCount: number;
  avgProgressPercent: number;
  certificatesCount: number;
}

export interface EducatorOrgDashboardView {
  organizationId: string;
  organizationName: string;
  generatedAt: string;
  kpis: EducatorOrgDashboardKpis;
  instructors: EducatorInstructorWorkloadRow[];
  cohorts: EducatorCohortHealthRow[];
  courses: EducatorCourseSnapshotRow[];
}
