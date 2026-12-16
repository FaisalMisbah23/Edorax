// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
// Wire contract for the Corporate (COMPANY) Organization Admin Dashboard.
// Route: GET /api/v1/organizations/:organizationId/company-dashboard

export type CompanyOrgDashboardKpis = {
  /** Average completion percentage (0-100) across assigned employee-course pairs. */
  overallCompletionPercent: number;
  /** Distinct assigned employees with zero overdue modules. */
  onTimeEmployeeCount: number;
  /** Distinct assigned employees with at least one overdue module. */
  overdueEmployeeCount: number;
  /** Distinct employees assigned to active teams in the organization. */
  totalEmployees: number;
  /** Distinct assigned employees active in the last 7 days. */
  activeEmployees7d: number;
  /** Total recorded learning hours over the last 30 days (rounded to 1 decimal). */
  learningHours30d: number;
  /** Weighted average assessment score percentage (0-100), or null when no graded work exists. */
  averageAssessmentScorePercent: number | null;
};

export type CompanySeatPoolRow = {
  courseId: string;
  courseTitle: string;
  totalSeats: number;
  assignedSeats: number;
  remainingSeats: number;
  utilizationPercent: number;
};

export type CompanySeatUtilization = {
  totalSeats: number;
  assignedSeats: number;
  remainingSeats: number;
  utilizationPercent: number;
  pools: CompanySeatPoolRow[];
};

export type CompanyTeamHealthCard = {
  id: string;
  name: string;
  teacherName: string;
  memberCount: number;
  courseCount: number;
  avgProgressPercent: number;
  overdueCount: number;
  nextDueAt: string | null;
};

export type CompanyOverdueEmployee = {
  userId: string;
  name: string;
  email: string | null;
  teamId: string;
  teamName: string;
  courseId: string;
  courseTitle: string;
  overdueModules: number;
  percentComplete: number;
  lastActiveAt: string | null;
};

export type CompanyOrgDashboardView = {
  organizationId: string;
  generatedAt: string;
  kpis: CompanyOrgDashboardKpis;
  seats: CompanySeatUtilization;
  teams: CompanyTeamHealthCard[];
  overdueEmployees: CompanyOverdueEmployee[];
};
