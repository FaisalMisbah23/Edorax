// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
// Wire contract for kudos: praise an instructor gives a learner in one click (with an optional
// note), and kudos Edorax gives automatically on real milestones. Automatic kudos come at most
// once per milestone per learner. Kudos for a course are also a message in the learner's
// conversation with the instructor, so the learner can reply there.

export const KUDOS_MILESTONES = ["capstone_passed", "module_finished", "course_finished", "streak", "manual"] as const;
export type KudosMilestone = (typeof KUDOS_MILESTONES)[number];

/** Streak lengths (days) that earn automatic kudos. Shorter milestones only get the streak popup. */
export const KUDOS_STREAK_DAYS = [7, 30, 100, 365] as const;

export const KUDOS_NOTE_MAX = 500;

/** One instructor cannot send the same learner kudos twice within this window (double clicks, bulk repeats). */
export const KUDOS_MANUAL_GAP_MINUTES = 10;

export type KudosItem = {
  id: string;
  source: "AUTO" | "MANUAL";
  milestone: KudosMilestone;
  title: string;
  body: string;
  course: { slug: string; title: string } | null;
  senderName: string | null;
  /** The conversation to reply in; null for kudos with no course (a streak). */
  threadId: string | null;
  createdAt: string;
  seenAt: string | null;
};

/** GET /api/v1/learner/kudos */
export type LearnerKudosView = { items: KudosItem[]; unseen: number; total: number };

/** POST /api/v1/teach/kudos */
export type GiveKudosInput = { enrollmentIds: string[]; note?: string };
export type GiveKudosResult = {
  given: Array<{ enrollmentId: string; kudosId: string; threadId: string }>;
  skipped: Array<{ enrollmentId: string; reason: "not_found" | "not_your_course" | "yourself" | "too_soon" }>;
  /** Could not be given (an error for that learner only); safe to send again to just these. */
  failed: Array<{ enrollmentId: string }>;
};

export const KUDOS_RECIPIENTS_PER_REQUEST = 100;
