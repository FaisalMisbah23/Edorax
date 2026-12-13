// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
export type TeachDashboardAttentionReason =
  | "overdue"
  | "waiting-review"
  | "waiting-help"
  | "stuck-checkpoint"
  | "inactive";

export type TeachDashboardKpis = {
  totalCourses: number;
  publishedCourses: number;
  activeClasses: number;
  totalLearners: number;
  activeLearners7d: number;
  averageCompletionPercent: number;
  pendingReviews: number;
  openHelpThreads: number;
  overdueLearners: number;
};

export type TeachDashboardAttentionItem = {
  id: string;
  enrollmentId: string;
  userId: string;
  learnerName: string;
  learnerEmail: string | null;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  percentComplete: number;
  lastActiveAt: string | null;
  reasons: TeachDashboardAttentionReason[];
  overdueCount: number;
  pendingReviews: number;
  openHelpCount: number;
  href: string;
};

export type TeachDashboardClassSnapshot = {
  id: string;
  name: string;
  organizationName: string | null;
  organizationType: "COMPANY" | "EDUCATION" | null;
  memberCount: number;
  courseCount: number;
  overdueCount: number;
  nextDueAt: string | null;
  href: string;
};

export type TeachDashboardActivityKind =
  | "chapter_completed"
  | "submission"
  | "help_request"
  | "capstone_check";

export type TeachDashboardActivityItem = {
  id: string;
  kind: TeachDashboardActivityKind;
  learnerId: string;
  learnerName: string;
  courseSlug: string;
  courseTitle: string;
  detail: string;
  occurredAt: string;
  href: string;
};

export type TeachDashboardView = {
  kpis: TeachDashboardKpis;
  attentionQueue: TeachDashboardAttentionItem[];
  classes: TeachDashboardClassSnapshot[];
  recentActivity: TeachDashboardActivityItem[];
};
