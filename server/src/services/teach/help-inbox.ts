import { teachLinks } from "./links.js";
import type { MentorHelpInboxView } from "../../shared/api/teach.js";
import { prisma } from "../../db/prisma.js";
import type { SessionUser } from "../../types/auth.js";
import type { HelpInboxQuery } from "../../validations/teach.js";
import { mentoredCoursesWhere } from "./access.js";
import { WAITING_ON_MENTOR_SELECT, countsAsOpenForMentor } from "./help-waiting.js";
import { learnerLabel } from "./reviews.js";
import { helpAttachmentUrl } from "../help/attachments.js";

// The mentor's question inbox across every course they teach. Thread detail,
// replies and resolution reuse the shared /api/v1/help endpoints.

export async function countOpenHelpRequests(user: SessionUser): Promise<number> {
  // Same rule as the lists (help-waiting.ts): questions and reports, plus conversations the
  // instructor started once the learner has replied.
  const open = await prisma.helpThread.findMany({
    where: { status: "OPEN", kind: { in: ["QUESTION", "LESSON_REPORT", "MESSAGE"] }, course: mentoredCoursesWhere(user) },
    select: WAITING_ON_MENTOR_SELECT,
  });
  return open.filter(countsAsOpenForMentor).length;
}

export async function loadMentorHelpInbox(user: SessionUser, query: HelpInboxQuery): Promise<MentorHelpInboxView> {
  const [courses, openCount] = await Promise.all([
    prisma.course.findMany({ where: mentoredCoursesWhere(user), orderBy: { title: "asc" }, select: { id: true, title: true } }),
    countOpenHelpRequests(user),
  ]);
  const courseIds = courses.map((course) => course.id);
  const status = query.status ?? "open";

  const kind = query.kind ?? "all";
  const fetched =
    courseIds.length === 0
      ? []
      : await prisma.helpThread.findMany({
          where: {
            courseId: query.courseId && courseIds.includes(query.courseId) ? query.courseId : { in: courseIds },
            ...(status === "resolved" ? { status: "RESOLVED" } : status === "all" ? {} : { status: "OPEN" }),
            ...(kind === "reports" ? { kind: "LESSON_REPORT" } : kind === "questions" ? { kind: "QUESTION" } : kind === "messages" ? { kind: "MESSAGE" } : { kind: { not: "COURSE_RATING" } }),
            ...(query.learnerId ? { menteeId: query.learnerId } : {}),
          },
          // Open questions oldest first so nobody waits unnoticed; resolved ones newest first.
          orderBy: { updatedAt: status === "resolved" ? "desc" : "asc" },
          include: {
            mentee: { select: { name: true, email: true } },
            course: { select: { title: true, slug: true } },
            chapter: { select: { title: true } },
            messages: {
              orderBy: { createdAt: "desc" },
              take: 4,
              select: {
                id: true,
                body: true,
                createdAt: true,
                authorId: true,
                author: { select: { name: true } },
                attachments: { select: { id: true, contentType: true }, orderBy: { createdAt: "asc" } },
              },
            },
            _count: { select: { messages: true } },
          },
        });

  // Conversations the instructor started (messages, kudos) only show in the everyday view once the
  // learner has written back; all of them stay under "Your messages".
  const learnerWroteLast = (thread: (typeof fetched)[number]) => thread.messages[0]?.authorId === thread.menteeId;
  const threads = kind === "all" ? fetched.filter((thread) => thread.kind !== "MESSAGE" || learnerWroteLast(thread)) : fetched;

  // Screenshots across each whole conversation, so one in an older message is still announced.
  const withScreenshots = threads.length
    ? await prisma.helpMessage.findMany({
        where: { threadId: { in: threads.map((thread) => thread.id) }, attachments: { some: {} } },
        select: { threadId: true, _count: { select: { attachments: true } } },
      })
    : [];
  const attachmentsByThread = new Map<string, number>();
  for (const row of withScreenshots) attachmentsByThread.set(row.threadId, (attachmentsByThread.get(row.threadId) ?? 0) + row._count.attachments);

  const now = Date.now();
  // Threads waiting on the mentor come first, longest wait first; answered ones follow.
  const waiting = (thread: (typeof threads)[number]) => thread.status === "OPEN" && thread.messages[0]?.authorId === thread.menteeId;
  threads.sort((a, b) => Number(waiting(b)) - Number(waiting(a)));
  return {
    courses,
    learner: await learnerLabel(query.learnerId),
    openCount,
    needsReplyCount: threads.filter(waiting).length,
    threads: threads.map((thread) => {
      const preview = thread.messages[0] ?? null;
      return {
        id: thread.id,
        status: thread.status,
        kind: thread.kind,
        category: thread.category,
        quote: thread.quote,
        menteeLabel: thread.mentee.name ?? thread.mentee.email,
        courseTitle: thread.course.title,
        chapterTitle: thread.chapter?.title ?? null,
        ...teachLinks({ courseSlug: thread.course.slug, chapterId: thread.chapterId, learnerId: thread.menteeId }),
        preview: preview ? { body: preview.body, createdAt: preview.createdAt.toISOString() } : null,
        ageHours: preview ? (now - preview.createdAt.getTime()) / (1000 * 60 * 60) : 0,
        feedbackScope: thread.feedbackScope,
        needsReply: waiting(thread),
        messages: [...thread.messages].reverse().map((message) => ({
          id: message.id,
          body: message.body.slice(0, 4000),
          fromLearner: message.authorId === thread.menteeId,
          authorName: message.author.name ?? "Unknown",
          createdAt: message.createdAt.toISOString(),
          attachments: message.attachments.map((attachment) => ({ id: attachment.id, url: helpAttachmentUrl(attachment.id), contentType: attachment.contentType })),
        })),
        messageCount: thread._count.messages,
        attachmentCount: attachmentsByThread.get(thread.id) ?? 0,
      };
    }),
  };
}
