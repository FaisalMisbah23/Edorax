/**
 * Returns true when an incoming GET request was triggered speculatively by Next.js
 * Link prefetching, browser prerendering / speculation rules, or link previewers
 * rather than an explicit user navigation.
 *
 * State-changing GET routes (such as the post-signup `/enroll/[courseSlug]` bounce)
 * must bail out before performing any side effects when this returns true.
 */
export function isPrefetchRequest(request: Pick<Request, "headers">): boolean {
  const { headers } = request;
  if (
    headers.get("next-router-prefetch") ||
    headers.get("next-router-segment-prefetch") ||
    headers.get("x-middleware-prefetch")
  ) {
    return true;
  }

  const purpose = [
    headers.get("sec-purpose"),
    headers.get("purpose"),
    headers.get("x-purpose"),
    headers.get("x-moz"),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return /\b(prefetch|prerender|preview)\b/.test(purpose);
}
