import { AsyncLocalStorage } from "node:async_hooks";

type ProgressSyncStore = { updated: boolean };

const storage = new AsyncLocalStorage<ProgressSyncStore>();

/**
 * Tracks whether the current HTTP request recomputed or completed chapter progress,
 * so the response helper can attach the sync header automatically for every endpoint
 * (existing and future) without per-controller boilerplate.
 */
export function runWithProgressSync<T>(fn: () => T): T {
  return storage.run({ updated: false }, fn);
}

export function markChapterProgressUpdated(): void {
  const store = storage.getStore();
  if (store) store.updated = true;
}

export function wasChapterProgressUpdated(): boolean {
  return Boolean(storage.getStore()?.updated);
}
