export const CHAPTER_PROGRESS_CHANGED_EVENT = "buildment:chapter-progress-changed";
export const LEGACY_REFLECTION_COMPLETE_EVENT = "buildment:reflection-complete";

/**
 * Ask the active chapter reader to reload its server progress (checkpoints,
 * reflection gate, completion strip, and syllabus checkmarks). Safe to call
 * multiple times in one tick: the reader coalesces refreshes into one reload.
 */
export function notifyChapterProgressChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CHAPTER_PROGRESS_CHANGED_EVENT));
}

export function subscribeChapterProgressChanged(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHAPTER_PROGRESS_CHANGED_EVENT, listener);
  window.addEventListener(LEGACY_REFLECTION_COMPLETE_EVENT, listener);
  return () => {
    window.removeEventListener(CHAPTER_PROGRESS_CHANGED_EVENT, listener);
    window.removeEventListener(LEGACY_REFLECTION_COMPLETE_EVENT, listener);
  };
}
