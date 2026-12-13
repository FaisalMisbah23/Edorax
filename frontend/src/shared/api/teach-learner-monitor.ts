// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
import type { BlockType, EnrollStatus, ProgressStatus, ResponseStatus } from "../domain/enums";
import type { MenteeAttentionKind } from "./teach";

// Wire contract for GET /api/v1/teach/learners/:userId/monitor.
// Cross-course diagnostic detail for one learner, scoped strictly to courses the caller teaches.

export type LearnerStudyDay = {
  /** UTC date key (YYYY-MM-DD). */
  day: string;
  activeSeconds: number;
};

export type LearnerWeakChapter = {
  kind: "chapter";
  enrollmentId: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  chapterId: string;
  chapterTitle: string;
  status: ProgressStatus;
  score: number;
  maxScore: number;
  scorePercent: number | null;
  timeSpentSeconds: number;
  evaluationHref: string;
};

export type LearnerWeakBlock = {
  kind: "block";
  enrollmentId: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  chapterId: string;
  chapterTitle: string;
  blockId: string;
  blockType: BlockType;
  attempts: number;
  latestStatus: ResponseStatus;
  isCorrect: boolean | null;
  score: number | null;
  maxScore: number | null;
  lastSubmittedAt: string;
  evaluationHref: string;
};

export type LearnerFailedCapstone = {
  kind: "capstone";
  checkId: string;
  enrollmentId: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  chapterId: string;
  chapterTitle: string;
  blockId: string;
  attempt: number;
  status: string;
  percent: number | null;
  completed: boolean | null;
  error: string | null;
  createdAt: string;
  evaluationHref: string;
};

export type LearnerDeadlineStatus =
  | "overdue"
  | "due_soon"
  | "upcoming"
  | "completed_on_time"
  | "completed_late";

export type LearnerDeadlineItem = {
  id: string;
  classId: string;
  className: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  moduleId: string;
  moduleTitle: string;
  dueAt: string;
  status: LearnerDeadlineStatus;
  completedChapters: number;
  totalChapters: number;
  completedAt: string | null;
};

export type LearnerTimelineEventKind =
  | "study_session"
  | "chapter_started"
  | "chapter_completed"
  | "response_submitted"
  | "capstone_check";

export type LearnerTimelineEvent = {
  id: string;
  kind: LearnerTimelineEventKind;
  occurredAt: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  chapterTitle: string | null;
  title: string;
  detail: string | null;
  tone: "default" | "positive" | "warning" | "danger";
  evaluationHref: string;
};

export type LearnerEnrollmentHealth = {
  enrollmentId: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  status: EnrollStatus;
  progressState: "not-started" | "in-progress" | "completed";
  percentComplete: number;
  chaptersCompleted: number;
  chapterCount: number;
  score: number;
  maxScore: number;
  scorePercent: number | null;
  studySeconds: number;
  pendingReviews: number;
  openHelpRequests: number;
  currentChapter: string | null;
  lastActiveAt: string | null;
  lastActiveLabel: string;
  lastNudgedAt: string | null;
  nudgedRecently: boolean;
  canNudge: boolean;
  activityState: "recent" | "inactive" | "never";
  attention: Array<{ kind: MenteeAttentionKind; label: string }>;
  evaluationHref: string;
};

export type LearnerMonitorView = {
  learner: {
    id: string;
    name: string;
    email: string | null;
    image: string | null;
  };
  summary: {
    courseCount: number;
    averageProgress: number;
    averageScorePercent: number | null;
    studySeconds14d: number;
    activeDays14d: number;
    overdueDeadlines: number;
    upcomingDeadlines: number;
    weakAreasCount: number;
  };
  studySeries: {
    days: LearnerStudyDay[];
    totalSeconds: number;
    maxDaySeconds: number;
  };
  enrollments: LearnerEnrollmentHealth[];
  weakAreas: {
    chapters: LearnerWeakChapter[];
    blocks: LearnerWeakBlock[];
    capstones: LearnerFailedCapstone[];
  };
  deadlines: LearnerDeadlineItem[];
  timeline: LearnerTimelineEvent[];
};
