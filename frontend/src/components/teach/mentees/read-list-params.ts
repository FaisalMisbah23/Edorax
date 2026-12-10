import {
  MENTEE_LIST_ACTIVITY,
  MENTEE_LIST_ATTENTION,
  MENTEE_LIST_DEFAULT_PAGE_SIZE,
  MENTEE_LIST_PAGE_SIZES,
  MENTEE_LIST_SORTS,
  MENTEE_LIST_STATUS,
  defaultMenteeListDir,
  type MenteeListSort,
} from "@/shared/api/teach";
import type { ListParams } from "./list-href";

type Search = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const pick = <T extends string>(allowed: readonly T[], value: string): T | undefined => ((allowed as readonly string[]).includes(value) ? (value as T) : undefined);

/** The list view the address asks for. Always sets a sort, so the API answers with a page. */
export function readListParams(raw: Search): ListParams {
  const sort: MenteeListSort = pick(MENTEE_LIST_SORTS, one(raw.sort)) ?? "attention";
  const pageSize = Number(one(raw.pageSize));
  const page = Math.floor(Number(one(raw.page)));
  const q = one(raw.q).trim().slice(0, 120);
  const courseId = one(raw.courseId).trim().slice(0, 64);
  return {
    ...(courseId ? { courseId } : {}),
    ...(q ? { q } : {}),
    status: pick(MENTEE_LIST_STATUS, one(raw.status)),
    activity: pick(MENTEE_LIST_ACTIVITY, one(raw.activity)),
    attention: pick(MENTEE_LIST_ATTENTION, one(raw.attention)),
    sort,
    dir: pick(["asc", "desc"] as const, one(raw.dir)) ?? defaultMenteeListDir(sort),
    page: Number.isFinite(page) && page > 1 ? page : 1,
    pageSize: (MENTEE_LIST_PAGE_SIZES as readonly number[]).includes(pageSize) ? pageSize : MENTEE_LIST_DEFAULT_PAGE_SIZE,
  };
}
