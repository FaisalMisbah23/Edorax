import type { BlockType, ProgressStatus, ResponseStatus } from "../../generated/prisma/index.js";
import { isLlmGradedOpenQuestion } from "../../shared/blocks/open-question/schema.js";

// Completion math for chapter progress and sequential gating.
// Presentational blocks never receive a Response, so counting them as required
// work makes a chapter impossible to complete (the bug that kept course % at 0).

export const COMPLETABLE_BLOCK_TYPES = new Set<BlockType>([
  "QUIZ",
  "TEST",
  "MUST_READ",
  "OPEN_QUESTION",
  "CODE",
  "PREDICT",
  // Counts once a session has finished and its feedback is saved; never scored.
  "AI_INTERVIEW",
  // Counts once a finished check is sent to the mentor; the mentor verdict is the quality signal.
  "CAPSTONE_CHECK",
]);

export type BlockForProgress = {
  type: BlockType;
  required: boolean;
  archivedAt?: Date | null;
};

export function isCompletableBlock(block: BlockForProgress): boolean {
  return !block.archivedAt && block.required && COMPLETABLE_BLOCK_TYPES.has(block.type);
}

/**
 * True when a block was created after the learner's stored progress reached
 * COMPLETED. Content added later (a new required read, a reworded quiz that the
 * importer recreates) must not reopen a finished chapter and lock every chapter
 * after it. Blocks with no createdAt predate the column and keep the old rules,
 * so a genuine regression on an existing block, such as a submission sent back
 * in review, still reopens the chapter.
 */
export function addedAfterCompletion(
  blockCreatedAt: Date | null | undefined,
  progress: { status: ProgressStatus; completedAt: Date | null } | null | undefined
): boolean {
  if (!blockCreatedAt || progress?.status !== "COMPLETED" || !progress.completedAt) return false;
  return blockCreatedAt.getTime() > progress.completedAt.getTime();
}

export function isCompleteResponseStatus(status: ResponseStatus | string): boolean {
  return status !== "DRAFT";
}

const SCORED_CHECKPOINT_TYPES = new Set<BlockType>(["QUIZ", "PREDICT", "CODE"]);

/** Missing or unreadable config keeps retries open, so a wrong answer does not finish the checkpoint. */
export function allowRetryFromConfig(config: unknown): boolean {
  if (!config || typeof config !== "object") return true;
  return (config as { allowRetry?: unknown }).allowRetry !== false;
}

/**
 * Mentor-reviewed open questions and required reads count once submitted.
 * Quiz, predict, code, and LLM-graded shorts count when the answer is correct,
 * or when retry is off and the attempt is in.
 */
export function checkpointSatisfied(args: {
  type: BlockType;
  config: unknown;
  status: ResponseStatus | string | null;
  isCorrect: boolean | null;
}): boolean {
  if (!args.status || !isCompleteResponseStatus(args.status)) return false;
  const scored =
    SCORED_CHECKPOINT_TYPES.has(args.type) ||
    (args.type === "OPEN_QUESTION" && isLlmGradedOpenQuestion(args.config));
  if (!scored) return true;
  if (args.isCorrect === true) return true;
  return !allowRetryFromConfig(args.config);
}

export function chapterProgressStatus(args: {
  completableTotal: number;
  completableCompleted: number;
  markedComplete: boolean;
  visited: boolean;
  /** Module-gate chapter whose checklist or learning log is still unfinished. */
  reflectionBlocked?: boolean;
}): ProgressStatus {
  if (args.completableTotal === 0) {
    if (args.markedComplete && !args.reflectionBlocked) return "COMPLETED";
    if (args.visited || args.markedComplete) return "IN_PROGRESS";
    return "NOT_STARTED";
  }
  if (args.completableCompleted >= args.completableTotal) {
    if (args.markedComplete && !args.reflectionBlocked) return "COMPLETED";
    return "IN_PROGRESS";
  }
  if (args.completableCompleted > 0 || args.visited) return "IN_PROGRESS";
  return "NOT_STARTED";
}

export function flattenChapterIds<
  TModule extends { order: number; chapters: Array<{ id: string; order: number }> },
>(modules: TModule[]): string[] {
  return modules
    .slice()
    .sort((a, b) => a.order - b.order)
    .flatMap((mod) =>
      mod.chapters.slice().sort((a, b) => a.order - b.order).map((chapter) => chapter.id)
    );
}

/** Chapter N+1 is locked until every earlier chapter is COMPLETED. First chapter is always open. */
export function lockedChapterIds(
  orderedIds: string[],
  progressById: Map<string, ProgressStatus>,
  sequential: boolean
): Set<string> {
  const locked = new Set<string>();
  if (!sequential || orderedIds.length < 2) return locked;

  for (let i = 1; i < orderedIds.length; i++) {
    const previousId = orderedIds[i - 1]!;
    const previousStatus = progressById.get(previousId) ?? "NOT_STARTED";
    if (previousStatus !== "COMPLETED") {
      for (let j = i; j < orderedIds.length; j++) {
        locked.add(orderedIds[j]!);
      }
      break;
    }
  }
  return locked;
}

export function previousChapterId(orderedIds: string[], chapterId: string): string | null {
  const index = orderedIds.indexOf(chapterId);
  if (index <= 0) return null;
  return orderedIds[index - 1] ?? null;
}

/**
 * How far the sequential lock reaches. COURSE: every chapter waits for the one
 * before it, across modules. MODULE: chapters wait inside their module only, so
 * every module's first chapter is open. A course whose modules stand alone (a
 * programme takes some as core, some as optional, in its own order) uses MODULE.
 */
export type LockScope = "COURSE" | "MODULE";

type LockModule = { order: number; chapters: Array<{ id: string; order: number }> };

/** The chapter runs the lock walks: one for the whole course, or one per module. */
export function lockSequences(modules: LockModule[], scope: LockScope = "COURSE"): string[][] {
  if (scope === "COURSE") return [flattenChapterIds(modules)];
  return modules
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((mod) => flattenChapterIds([mod]));
}

/** `lockedChapterIds` applied to each run `lockSequences` returns. */
export function lockedChapterIdsInScope(
  modules: LockModule[],
  progressById: Map<string, ProgressStatus>,
  sequential: boolean,
  scope: LockScope = "COURSE"
): Set<string> {
  const locked = new Set<string>();
  for (const run of lockSequences(modules, scope)) {
    for (const id of lockedChapterIds(run, progressById, sequential)) locked.add(id);
  }
  return locked;
}

/** The chapter that must be finished before this one opens, or null when nothing gates it. */
export function lockPredecessorId(modules: LockModule[], chapterId: string, scope: LockScope = "COURSE"): string | null {
  for (const run of lockSequences(modules, scope)) {
    if (run.includes(chapterId)) return previousChapterId(run, chapterId);
  }
  return null;
}
