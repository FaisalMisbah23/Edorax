import type { ProgressStatus } from "../../generated/prisma/index.js";
import { lockedChapterIdsInScope, lockSequences, type LockScope } from "./rules.js";
import type { SyllabusChapter, SyllabusModule } from "../../types/syllabus.js";

type ModuleInput = {
  id: string;
  order: number;
  title: string;
  chapters: Array<{
    id: string;
    slug: string;
    title: string;
    order: number;
    blockCount: number;
    blocksCompleted?: number;
  }>;
};

export function decorateSyllabus(args: {
  modules: ModuleInput[];
  progressByChapter: Map<string, ProgressStatus>;
  sequential: boolean;
  lockScope?: LockScope;
  bypassLocking?: boolean;
}): SyllabusModule[] {
  const sequential = args.bypassLocking ? false : args.sequential;
  const lockedIds = lockedChapterIdsInScope(args.modules, args.progressByChapter, sequential, args.lockScope);
  const titleById = new Map(args.modules.flatMap((mod) => mod.chapters.map((chapter) => [chapter.id, chapter.title])));
  const unlocksAfterById = new Map<string, string>();
  for (const run of lockSequences(args.modules, args.lockScope)) {
    for (let index = 1; index < run.length; index += 1) {
      const previousTitle = titleById.get(run[index - 1]!);
      if (previousTitle) unlocksAfterById.set(run[index]!, previousTitle);
    }
  }

  return args.modules.map((mod) => {
    const chapters: SyllabusChapter[] = mod.chapters.map((chapter) => ({
      id: chapter.id,
      slug: chapter.slug,
      title: chapter.title,
      order: chapter.order,
      status: args.progressByChapter.get(chapter.id) ?? "NOT_STARTED",
      blockCount: chapter.blockCount,
      blocksCompleted: chapter.blocksCompleted ?? 0,
      locked: lockedIds.has(chapter.id),
      unlocksAfter: lockedIds.has(chapter.id) ? unlocksAfterById.get(chapter.id) ?? null : null,
    }));
    return {
      id: mod.id,
      order: mod.order,
      title: mod.title,
      chapters,
      completedCount: chapters.filter((chapter) => chapter.status === "COMPLETED").length,
    };
  });
}
