"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type SetStateAction } from "react";
import { useBrowserStorage, useHydrated } from "./use-browser-storage";

const MOBILE_QUERY = "(max-width: 767px)";
const READY_KEY = "buildment:reader:ready";

function sidebarStorageKey(courseSlug: string) {
  return `buildment:reader:sidebar:${courseSlug}`;
}

function subscribeMobile(callback: () => void) {
  const mq = window.matchMedia(MOBILE_QUERY);
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getMobileSnapshot() {
  return window.matchMedia(MOBILE_QUERY).matches;
}

function getMobileServerSnapshot() {
  return false;
}

export function useIsMobile() {
  return useSyncExternalStore(subscribeMobile, getMobileSnapshot, getMobileServerSnapshot);
}

/** Below this width both side panels leave too little room for the text, so the outline starts closed. */
const ROOMY_QUERY = "(min-width: 1280px)";

function subscribeRoomy(callback: () => void) {
  const mq = window.matchMedia(ROOMY_QUERY);
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function useIsRoomy() {
  return useSyncExternalStore(
    subscribeRoomy,
    () => window.matchMedia(ROOMY_QUERY).matches,
    () => true
  );
}

/**
 * Whether the course outline starts closed. On a phone the outline is a sheet that covers the
 * lesson, so it opens only when tapped and is never restored from the saved preference: a saved
 * "open" (from the sheet itself, or from a wider window earlier in the same tab) used to open
 * every chapter behind the sheet.
 */
export function outlineCollapsed({
  isMobile,
  mobileOpen,
  savedLeft,
}: {
  isMobile: boolean;
  mobileOpen: boolean;
  savedLeft: boolean | undefined;
}) {
  if (isMobile) return !mobileOpen;
  return savedLeft ?? false;
}

/** Sidebar preferences are stored separately for each course. */
export function useReaderLayout(courseSlug: string) {
  const isMobile = useIsMobile();
  const isRoomy = useIsRoomy();
  const hydrated = useHydrated();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [raw, setRaw] = useBrowserStorage(sidebarStorageKey(courseSlug), "", "sessionStorage");
  let prefs: { left?: boolean; right?: boolean } = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object") {
      const stored = parsed as Record<string, unknown>;
      prefs = {
        left: typeof stored.left === "boolean" ? stored.left : undefined,
        right: typeof stored.right === "boolean" ? stored.right : undefined,
      };
    }
  } catch { /* Use device defaults. */ }
  const leftCollapsed = outlineCollapsed({ isMobile, mobileOpen, savedLeft: prefs.left });
  const rightCollapsed = prefs.right ?? (hydrated && (isMobile || !isRoomy));
  // Read through useBrowserStorage so hydration sees the server value; reading sessionStorage
  // in a useState initializer made reloads render a different tree than the server did.
  const [readyFlag] = useBrowserStorage(READY_KEY, "", "sessionStorage");
  const skipSkeleton = readyFlag === "1";
  useEffect(() => {
    try { sessionStorage.setItem(READY_KEY, "1"); } catch { /* Optional preference. */ }
  }, []);
  const savedLeft = prefs.left;
  const setLeftCollapsed = useCallback((next: SetStateAction<boolean>) => {
    const collapsed = typeof next === "function" ? next(leftCollapsed) : next;
    // The phone sheet's open state lives only in this page, so it is not saved.
    if (isMobile) {
      setMobileOpen(!collapsed);
      return;
    }
    setRaw(JSON.stringify({ left: collapsed, right: rightCollapsed }));
  }, [isMobile, leftCollapsed, rightCollapsed, setRaw]);
  const setRightCollapsed = useCallback((next: SetStateAction<boolean>) => {
    // Keep the saved outline preference as it was; on a phone leftCollapsed is the sheet, not a preference.
    setRaw(JSON.stringify({ left: isMobile ? savedLeft : leftCollapsed, right: typeof next === "function" ? next(rightCollapsed) : next }));
  }, [isMobile, savedLeft, leftCollapsed, rightCollapsed, setRaw]);
  return { isMobile, leftCollapsed, setLeftCollapsed, rightCollapsed, setRightCollapsed, visible: true, skipSkeleton };
}
