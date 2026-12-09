import "server-only";
import type { CatalogCourseSummary } from "@/shared/api/catalog";

const API_URL = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");

/** `failed` tells "the API did not answer" apart from "there are no published courses". */
export type HomeCatalogResult = { courses: CatalogCourseSummary[]; failed: boolean };

/**
 * The public course list for the home page. It is the same for every visitor, so it is
 * fetched without a session and kept for five minutes, which keeps the home page fast and lets a
 * newly published course show up quickly. If the
 * API is down the page still renders, just without the course cards.
 */
export async function getHomeCatalogResult(): Promise<HomeCatalogResult> {
  try {
    const response = await fetch(`${API_URL}/api/v1/catalog`, { next: { revalidate: 300 }, headers: { Accept: "application/json" } });
    if (!response.ok) return { courses: [], failed: true };
    const body = (await response.json()) as { data?: { courses?: CatalogCourseSummary[] }; courses?: CatalogCourseSummary[] };
    const courses = body.data?.courses ?? body.courses;
    return Array.isArray(courses) ? { courses, failed: false } : { courses: [], failed: true };
  } catch {
    return { courses: [], failed: true };
  }
}

export async function getHomeCatalog(): Promise<CatalogCourseSummary[]> {
  return (await getHomeCatalogResult()).courses;
}
