// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
import type { OrganizationRole, OrganizationType } from "./organizations";

export type OrgMonitoringAttentionReason =
  | "pending_review"
  | "open_help"
  | "overdue"
  | "inactive_7d"
  | "never_started";

export type OrgMonitoringClassSummary = {
  classId: string;
  className: string;
  teacherId: string;
  teacherName: string;
  archived: boolean;
  startsAt: string | null;
  endsAt: string | null;
  courses: Array<{ id: string; slug: string; title: string }>;
  learnerCount: number;
  avgProgress: number;
  overdueCount: number;
  inactive7dCount: number;
  pendingReviews: number;
  openHelpThreads: number;
  classHref: string;
};

export type OrgMonitoringLearnerAttention = {
  userId: string;
  name: string;
  email: string | null;
  classId: string;
  className: string;
  classes: Array<{ id: string; name: string }>;
  avgProgress: number;
  overdueCount: number;
  pendingReviews: number;
  openHelpThreads: number;
  inactiveDays: number | null;
  lastActiveAt: string | null;
  reasons: OrgMonitoringAttentionReason[];
  links: {
    learnerHref: string;
    classHref: string;
    reviewHref: string;
  };
};

export type OrgMentorMonitoringSummary = {
  classCount: number;
  learnerCount: number;
  avgProgress: number;
  overdueCount: number;
  inactive7dCount: number;
  pendingReviews: number;
  openHelpThreads: number;
};

export type OrgMentorMonitoringView = {
  organizationId: string;
  organizationName: string;
  organizationType: OrganizationType;
  viewerRole: Extract<OrganizationRole, "ADMIN" | "MENTOR">;
  summary: OrgMentorMonitoringSummary;
  classes: OrgMonitoringClassSummary[];
  learners: OrgMonitoringLearnerAttention[];
  generatedAt: string;
};
