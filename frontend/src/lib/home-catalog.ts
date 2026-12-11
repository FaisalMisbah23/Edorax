import "server-only";
import type { CatalogCourseSummary } from "@/shared/api/catalog";

const API_URL = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");

/** `failed` tells "the API did not answer" apart from "there are no published courses". */
export type HomeCatalogResult = { courses: CatalogCourseSummary[]; failed: boolean };

const CATALOG_SUCCESS_TTL_MS = 300_000;
const CATALOG_FAILURE_BACKOFF_MS = 15_000;
const CATALOG_FETCH_TIMEOUT_MS = 5_000;

let cachedSuccess: { courses: CatalogCourseSummary[]; expiresAt: number } | null = null;
let failureBackoffUntil = 0;
let inFlight: Promise<HomeCatalogResult> | null = null;

/** Clears the in-isolate catalog cache and backoff state (for unit tests). */
export function resetHomeCatalogCacheForTests(): void {
  cachedSuccess = null;
  failureBackoffUntil = 0;
  inFlight = null;
}

/**
 * The public course list for the home page and discovery routes. It is the same for every
 * visitor, so it is fetched without a session and kept for five minutes with in-flight request
 * coalescing and failure backoff to avoid amplifying traffic to the API.
 */
export async function getHomeCatalogResult(): Promise<HomeCatalogResult> {
  const now = Date.now();
  if (cachedSuccess && now < cachedSuccess.expiresAt) {
    return { courses: cachedSuccess.courses, failed: false };
  }
  if (now < failureBackoffUntil) {
    return { courses: cachedSuccess?.courses ?? [], failed: true };
  }
  if (inFlight) {
    return inFlight;
  }

  inFlight = (async (): Promise<HomeCatalogResult> => {
    try {
      const response = await fetch(`${API_URL}/api/v1/catalog`, {
        next: { revalidate: 300 },
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(CATALOG_FETCH_TIMEOUT_MS),
      });
      if (!response.ok) {
        failureBackoffUntil = Date.now() + CATALOG_FAILURE_BACKOFF_MS;
        return { courses: cachedSuccess?.courses ?? [], failed: true };
      }
      const body = (await response.json()) as { data?: { courses?: CatalogCourseSummary[] }; courses?: CatalogCourseSummary[] };
      const courses = body.data?.courses ?? body.courses;
      if (!Array.isArray(courses)) {
        failureBackoffUntil = Date.now() + CATALOG_FAILURE_BACKOFF_MS;
        return { courses: cachedSuccess?.courses ?? [], failed: true };
      }
      cachedSuccess = { courses, expiresAt: Date.now() + CATALOG_SUCCESS_TTL_MS };
      failureBackoffUntil = 0;
      return { courses, failed: false };
    } catch {
      failureBackoffUntil = Date.now() + CATALOG_FAILURE_BACKOFF_MS;
      return { courses: cachedSuccess?.courses ?? [], failed: true };
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

export async function getHomeCatalog(): Promise<CatalogCourseSummary[]> {
  return (await getHomeCatalogResult()).courses;
}
