// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
import type { BlockType } from "../domain/enums";

export interface DiagnosticsClassOption {
  id: string;
  name: string;
  memberCount: number;
}

export interface ChapterDiagnosticsRow {
  chapterId: string;
  chapterTitle: string;
  moduleId: string;
  moduleTitle: string;
  order: number;
  startedCount: number;
  completedCount: number;
  dropOffCount: number;
  completionRate: number;
  avgStudySeconds: number;
  avgScorePercent: number | null;
  attemptsCount: number;
  failedCount: number;
  retryCount: number;
  openHelpThreads: number;
  totalHelpThreads: number;
  lessonReports: number;
  pendingReviews: number;
  avgLearnerRating: number | null;
  struggleScore: number;
}

export interface DiagnosticsSuggestion {
  id: string;
  priority: "high" | "medium";
  title: string;
  reason: string;
  actionLabel: string;
  actionHref: string;
}

export interface HardestBlockRow {
  blockId: string;
  chapterId: string;
  chapterTitle: string;
  moduleTitle: string;
  type: BlockType;
  attempts: number;
  uniqueLearners: number;
  failedAttempts: number;
  retryAttempts: number;
  failRate: number;
  retryRate: number;
  avgScorePercent: number | null;
  pendingReviews: number;
  openHelpThreads: number;
  struggleScore: number;
}

export interface DiagnosticsDailyPoint {
  date: string;
  studyMinutes: number;
  activeLearners: number;
  submissions: number;
  failedSubmissions: number;
}

export interface CourseDiagnosticsView {
  course: {
    id: string;
    slug: string;
    title: string;
  };
  classes: DiagnosticsClassOption[];
  selectedClassId: string | null;
  enrolledCount: number;
  summary: {
    totalChapters: number;
    avgCompletionRate: number;
    avgStudySeconds: number;
    totalStudySeconds: number;
    totalOpenHelpThreads: number;
    strugglingChaptersCount: number;
  };
  dailyTrend: DiagnosticsDailyPoint[];
  chapters: ChapterDiagnosticsRow[];
  hardestBlocks: HardestBlockRow[];
  suggestions: DiagnosticsSuggestion[];
}
