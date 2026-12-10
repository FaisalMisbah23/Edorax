import { prisma } from "../../db/prisma.js";
import { KUDOS_STREAK_DAYS } from "../../shared/api/kudos.js";
import { firstName } from "../../shared/lib/message-templates.js";
import { readModuleVersionChoices, readReleaseContent, applyModuleVersions, variantForRelease } from "../courses/releases.js";
import { resolveCourseFamily } from "../../shared/lib/course-tracks.js";
import { loadLearnerHabit } from "../progress/learner-habit.js";
import { awardMilestoneKudos } from "./service.js";

/** A completion older than this is history (a repair, a release upgrade, a backfill), not a moment to celebrate. */
const FRESH_MS = 24 * 60 * 60 * 1000;

// The real milestones that earn automatic kudos, each called right after the learner's own action
// has been saved. Each one names its milestone with a key, so a repeat (a recompute, a second
// certificate attempt, the same streak acknowledged twice) never gives kudos again.

async function learnerEnrollment(enrollmentId: string) {
  return prisma.enrollment.findUnique({
    where: { id: enrollmentId },
    select: {
      id: true,
      userId: true,
      status: true,
      courseId: true,
      releaseId: true,
      variantSlug: true,
      moduleVersions: true,
      user: { select: { name: true } },
      course: { select: { title: true, activeReleaseId: true, familySlug: true, variantFamily: true } },
    },
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Every chapter done. Also called when the certificate is issued; one kudos either way. Only for an
 * enrollment that is saved as COMPLETED: the progress hook runs just after its transaction, so it
 * may wait up to `waitForCommitMs` for the completion to be committed, and gives nothing if it
 * never is (the transaction rolled back).
 */
export async function kudosForCourseFinished(enrollmentId: string, options: { waitForCommitMs?: number } = {}): Promise<boolean> {
  const deadline = Date.now() + (options.waitForCommitMs ?? 0);
  let enrollment = await learnerEnrollment(enrollmentId);
  while (enrollment && enrollment.status !== "COMPLETED" && Date.now() < deadline) {
    await sleep(500);
    enrollment = await learnerEnrollment(enrollmentId);
  }
  if (!enrollment?.userId || enrollment.status !== "COMPLETED") return false;
  // Only a course finished just now: the last chapter must have been completed in the last day.
  // A mentor's progress repair or a release upgrade that flips an old enrollment to COMPLETED
  // finds old chapter completions and gives nothing.
  const latest = await prisma.chapterProgress.findFirst({
    where: { enrollmentId, status: "COMPLETED", completedAt: { not: null } },
    orderBy: { completedAt: "desc" },
    select: { completedAt: true },
  });
  if (!latest?.completedAt || Date.now() - latest.completedAt.getTime() > FRESH_MS) return false;
  const name = firstName(enrollment.user?.name);
  return awardMilestoneKudos({
    userId: enrollment.userId,
    milestone: "course_finished",
    key: enrollment.id,
    courseId: enrollment.courseId,
    enrollmentId: enrollment.id,
    title: `Kudos! You finished ${enrollment.course.title}`,
    body: `Kudos, ${name}! You finished every chapter of ${enrollment.course.title}. That takes real commitment. Well done, and reply here if you want to share what you built.`,
  });
}

/**
 * The learner just completed `chapterId`. If that finished its module (and not the whole course,
 * which has its own kudos), give kudos for the module. Only the chapter's own module is checked,
 * so modules finished before this feature existed never get late kudos.
 */
export async function kudosForModuleOfChapter(enrollmentId: string, chapterId: string): Promise<boolean> {
  const enrollment = await learnerEnrollment(enrollmentId);
  if (!enrollment?.userId) return false;
  const releaseId = enrollment.releaseId ?? enrollment.course.activeReleaseId;
  const release = releaseId ? await prisma.courseRelease.findUnique({ where: { id: releaseId }, select: { content: true } }) : null;
  if (!release) return false;
  const family = resolveCourseFamily(enrollment.course.familySlug, enrollment.course.variantFamily);
  const content = readReleaseContent(release.content);
  const variant = content.variants[variantForRelease(family, enrollment.variantSlug)] ?? content.variants.default;
  if (!variant) return false;
  const modules = applyModuleVersions(variant, readModuleVersionChoices(enrollment.moduleVersions));
  const module = modules.find((item) => item.chapters.some((chapter) => chapter.id === chapterId));
  if (!module || module.chapters.length === 0) return false;

  const allIds = modules.flatMap((item) => item.chapters.map((chapter) => chapter.id));
  const completed = new Set(
    (
      await prisma.chapterProgress.findMany({
        where: { enrollmentId, status: "COMPLETED", chapterId: { in: allIds } },
        select: { chapterId: true },
      })
    ).map((row) => row.chapterId),
  );
  if (!module.chapters.every((chapter) => completed.has(chapter.id))) return false;
  if (allIds.every((id) => completed.has(id))) return false;

  const name = firstName(enrollment.user?.name);
  return awardMilestoneKudos({
    userId: enrollment.userId,
    milestone: "module_finished",
    key: `${enrollment.id}:${module.key ?? module.id}`,
    courseId: enrollment.courseId,
    enrollmentId: enrollment.id,
    title: `Kudos! You finished ${module.title}`,
    body: `Kudos, ${name}! You finished ${module.title} in ${enrollment.course.title}. Nice steady progress. Keep the streak going with the next module.`,
  });
}

/** A capstone check that marked the project complete. */
export async function kudosForCapstonePassed(checkId: string): Promise<boolean> {
  const check = await prisma.capstoneCheck.findUnique({
    where: { id: checkId },
    select: { completed: true, blockId: true, userId: true, enrollmentId: true, block: { select: { chapter: { select: { title: true } } } } },
  });
  if (!check?.completed) return false;
  const enrollment = await learnerEnrollment(check.enrollmentId);
  if (!enrollment?.userId) return false;
  const name = firstName(enrollment.user?.name);
  const project = check.block.chapter.title;
  return awardMilestoneKudos({
    userId: enrollment.userId,
    milestone: "capstone_passed",
    key: `${enrollment.id}:${check.blockId}`,
    courseId: enrollment.courseId,
    enrollmentId: enrollment.id,
    title: `Kudos! Your capstone passed`,
    body: `Kudos, ${name}! Your capstone for ${project} in ${enrollment.course.title} passed its checks. That is real, working software. Great job.`,
  });
}

/**
 * A study streak reached one of KUDOS_STREAK_DAYS. Platform kudos: no course, no conversation. The
 * streak is counted here on the server; the number the browser sends is never trusted.
 */
export async function kudosForStreak(userId: string, days: number): Promise<boolean> {
  if (!(KUDOS_STREAK_DAYS as readonly number[]).includes(days)) return false;
  const habit = await loadLearnerHabit(userId, { applyFreezes: false });
  if (habit.streakCount < days) return false;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  if (!user) return false;
  return awardMilestoneKudos({
    userId,
    milestone: "streak",
    key: String(days),
    title: `Kudos! ${days} days in a row`,
    body: `Kudos, ${firstName(user.name)}! You studied ${days} days in a row. Showing up every day is how skills stick. Keep it up.`,
  });
}
