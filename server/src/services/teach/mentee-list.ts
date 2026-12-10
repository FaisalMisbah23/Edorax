import {
  MENTEE_LIST_ACTIVITY,
  MENTEE_LIST_ATTENTION,
  MENTEE_LIST_DEFAULT_PAGE_SIZE,
  MENTEE_LIST_MAX_SELECTION,
  MENTEE_LIST_PAGE_SIZES,
  MENTEE_LIST_SORTS,
  MENTEE_LIST_STATUS,
  type MenteeListActivity,
  type MenteeListAttention,
  type MenteeListPage,
  type MenteeListPerson,
  type MenteeListQuery,
  type MenteeListSort,
  type MenteeListStatus,
  type MenteeRosterItem,
} from "../../shared/api/teach.js";

// Filters, sort and pages for the learner list, run on the server over light roster rows. One
// person is one row: their enrollments that match the filters are grouped under them, and the
// sort uses the person's totals (average percent, summed study time, latest activity).

const DAY_MS = 24 * 60 * 60 * 1000;
const QUERY_KEYS = ["q", "status", "activity", "attention", "sort", "dir", "page", "pageSize"] as const;

type Raw = Record<string, unknown>;

const pick = <T extends string>(allowed: readonly T[], value: unknown): T | undefined =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;

/** Whether the request asked for the list at all; without any key the endpoint answers as before. */
export function wantsMenteeList(raw: Raw): boolean {
  return QUERY_KEYS.some((key) => raw[key] !== undefined && raw[key] !== "");
}

/** Reads query parameters, dropping anything unknown instead of failing (a stale link still loads). */
export function parseMenteeListQuery(raw: Raw): MenteeListPage["query"] {
  const q = typeof raw.q === "string" ? raw.q.trim().slice(0, 120) : "";
  const pageSizeNumber = Number(raw.pageSize);
  const pageSize = (MENTEE_LIST_PAGE_SIZES as readonly number[]).includes(pageSizeNumber) ? pageSizeNumber : MENTEE_LIST_DEFAULT_PAGE_SIZE;
  const pageNumber = Math.floor(Number(raw.page));
  const sort = pick(MENTEE_LIST_SORTS, raw.sort) ?? "attention";
  const dir = pick(["asc", "desc"] as const, raw.dir) ?? defaultDir(sort);
  return {
    ...(q ? { q } : {}),
    ...(pick(MENTEE_LIST_STATUS, raw.status) ? { status: raw.status as MenteeListStatus } : {}),
    ...(pick(MENTEE_LIST_ACTIVITY, raw.activity) ? { activity: raw.activity as MenteeListActivity } : {}),
    ...(pick(MENTEE_LIST_ATTENTION, raw.attention) ? { attention: raw.attention as MenteeListAttention } : {}),
    sort,
    dir,
    page: Number.isFinite(pageNumber) && pageNumber >= 1 ? Math.min(pageNumber, 100_000) : 1,
    pageSize,
  };
}

/** Most useful first: newest, most done, most waiting; names A to Z; attention most urgent first. */
export function defaultDir(sort: MenteeListSort): "asc" | "desc" {
  return sort === "name" || sort === "attention" ? "asc" : "desc";
}

export function matchesActivity(row: MenteeRosterItem, activity: MenteeListActivity, now: number): boolean {
  const last = row.lastActiveAt ? new Date(row.lastActiveAt).getTime() : null;
  switch (activity) {
    case "today":
      return last !== null && now - last < DAY_MS;
    case "week":
      return last !== null && now - last < 7 * DAY_MS;
    case "inactive7":
      return last !== null && now - last >= 7 * DAY_MS;
    case "inactive30":
      return last !== null && now - last >= 30 * DAY_MS;
    case "never":
      return last === null;
  }
}

export function matchesAttention(row: MenteeRosterItem, attention: MenteeListAttention): boolean {
  if (attention === "any") return row.attention.length > 0;
  if (attention === "none") return row.attention.length === 0;
  return row.attention.some((flag) => flag.kind === attention);
}

function matchesRow(row: MenteeRosterItem, query: MenteeListQuery, now: number): boolean {
  if (query.status && row.status !== query.status) return false;
  if (query.activity && !matchesActivity(row, query.activity, now)) return false;
  if (query.attention && !matchesAttention(row, query.attention)) return false;
  return true;
}

/** Lower is more urgent: something waits on the mentor, then gone quiet, then the rest. */
function urgency(person: MenteeListPerson): number {
  const flags = person.enrollments.flatMap((row) => row.attention.map((flag) => flag.kind));
  if (person.pendingReviews + person.openHelpRequests > 0) return 0;
  if (flags.includes("revision") || flags.includes("stalled")) return 1;
  if (flags.includes("inactive")) return 2;
  if (person.enrollments.every((row) => row.progressState === "not-started")) return 3;
  if (person.enrollments.every((row) => row.progressState === "completed")) return 5;
  return 4;
}

export function groupPeople(rows: MenteeRosterItem[], allRows: MenteeRosterItem[]): MenteeListPerson[] {
  const totalBy = new Map<string, number>();
  for (const row of allRows) totalBy.set(row.userId, (totalBy.get(row.userId) ?? 0) + 1);
  const byUser = new Map<string, MenteeRosterItem[]>();
  for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
  return [...byUser.entries()].map(([userId, enrollments]) => {
    const latest = [...enrollments].sort((a, b) => (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? ""))[0]!;
    return {
      userId,
      name: latest.name,
      email: latest.email,
      image: latest.image,
      enrollments,
      otherCourses: Math.max(0, (totalBy.get(userId) ?? enrollments.length) - enrollments.length),
      averagePercent: Math.round(enrollments.reduce((sum, row) => sum + row.percentComplete, 0) / enrollments.length),
      chaptersCompleted: enrollments.reduce((sum, row) => sum + row.chaptersCompleted, 0),
      studySeconds: enrollments.reduce((sum, row) => sum + row.studySeconds, 0),
      pendingReviews: enrollments.reduce((sum, row) => sum + row.pendingReviews, 0),
      openHelpRequests: enrollments.reduce((sum, row) => sum + row.openHelpRequests, 0),
      lastActiveAt: latest.lastActiveAt,
      lastActiveLabel: latest.lastActiveLabel,
    };
  });
}

function compare(sort: MenteeListSort, a: MenteeListPerson, b: MenteeListPerson): number {
  switch (sort) {
    case "lastActive":
      return (a.lastActiveAt ?? "").localeCompare(b.lastActiveAt ?? "");
    case "percent":
      return a.averagePercent - b.averagePercent;
    case "chapters":
      return a.chaptersCompleted - b.chaptersCompleted;
    case "study":
      return a.studySeconds - b.studySeconds;
    case "pendingReviews":
      return a.pendingReviews - b.pendingReviews;
    case "name":
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    case "attention":
      return urgency(a) - urgency(b);
  }
}

function countPeople<K extends string>(keys: readonly K[], rows: MenteeRosterItem[], test: (row: MenteeRosterItem, key: K) => boolean) {
  return Object.fromEntries(keys.map((key) => [key, new Set(rows.filter((row) => test(row, key)).map((row) => row.userId)).size])) as Record<K, number>;
}

/** Applies filters, sort and paging. `rows` are already narrowed by course and search. */
export function buildMenteeList(rows: MenteeRosterItem[], query: MenteeListPage["query"], now: number): MenteeListPage {
  const matching = rows.filter((row) => matchesRow(row, query, now));
  const people = groupPeople(matching, rows);
  const direction = query.dir === "asc" ? 1 : -1;
  people.sort(
    (a, b) =>
      direction * compare(query.sort, a, b) ||
      // Ties: most recent activity first, then name, so pages are stable.
      (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? "") ||
      a.name.localeCompare(b.name) ||
      a.userId.localeCompare(b.userId),
  );

  const total = people.length;
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const page = Math.min(query.page, totalPages);
  const start = (page - 1) * query.pageSize;
  const allIds = matching.map((row) => row.id);

  return {
    query: { ...query, page },
    people: people.slice(start, start + query.pageSize),
    total,
    totalPages,
    matchingEnrollmentIds: allIds.slice(0, MENTEE_LIST_MAX_SELECTION),
    matchingTruncated: allIds.length > MENTEE_LIST_MAX_SELECTION,
    facets: {
      activity: countPeople(MENTEE_LIST_ACTIVITY, rows, (row, key) => matchesActivity(row, key, now)),
      attention: countPeople(MENTEE_LIST_ATTENTION, rows, (row, key) => matchesAttention(row, key)),
      status: countPeople(MENTEE_LIST_STATUS, rows, (row, key) => row.status === key),
    },
  };
}
