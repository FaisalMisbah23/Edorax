import { MENTEE_LIST_DEFAULT_PAGE_SIZE, type MenteeListPage, defaultMenteeListDir } from "@/shared/api/teach";

// The learner list keeps its filters in the address, so a filtered view can be shared, reloaded
// and stepped back through, and the server does the filtering. These helpers build those links.

export type ListParams = MenteeListPage["query"] & { courseId?: string | null };

/** Query string for a list view; defaults are left out so links stay short. */
export function listSearch(params: ListParams): string {
  const search = new URLSearchParams();
  if (params.courseId) search.set("courseId", params.courseId);
  if (params.q) search.set("q", params.q);
  if (params.status) search.set("status", params.status);
  if (params.activity) search.set("activity", params.activity);
  if (params.attention) search.set("attention", params.attention);
  search.set("sort", params.sort);
  if (params.dir !== defaultMenteeListDir(params.sort)) search.set("dir", params.dir);
  if (params.page > 1) search.set("page", String(params.page));
  if (params.pageSize !== MENTEE_LIST_DEFAULT_PAGE_SIZE) search.set("pageSize", String(params.pageSize));
  return search.toString();
}

/** A link to the same list with some values changed. Any filter change goes back to page 1. */
export function listHref(basePath: string, current: ListParams, change: Partial<ListParams>): string {
  const resetsPage = Object.keys(change).some((key) => key !== "page");
  const next: ListParams = { ...current, ...change, ...(resetsPage ? { page: 1 } : {}) };
  if (change.sort && !change.dir) next.dir = defaultMenteeListDir(change.sort);
  for (const key of ["q", "status", "activity", "attention", "courseId"] as const) {
    if (!next[key]) delete next[key];
  }
  return `${basePath}?${listSearch(next)}`;
}
