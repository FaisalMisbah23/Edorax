"use client";

import { useMemo } from "react";
import { HighlightsLibraryView } from "@buildment/learning-ui/components/learn/highlights-library-view";
import type { HighlightStore, NotebookSolvedItem } from "@buildment/learning-ui/components/learn/highlight-types";
import { updateHighlight, deleteHighlight } from "@/server/actions/highlights";
import type { UserHighlightView } from "@/server/actions/highlights";
import { toast } from "@/components/ui/app-toast";

/** The notebook page: highlights, margin notes, and solved work across courses. */
export function HighlightsLibrary({
  initial,
  solvedWork = [],
}: {
  initial: UserHighlightView[];
  solvedWork?: NotebookSolvedItem[];
}) {
  const store = useMemo<Pick<HighlightStore, "update" | "remove">>(
    () => ({
      update: (id, patch) => updateHighlight({ highlightId: id, ...patch }),
      remove: async (id) => {
        const res = await deleteHighlight({ highlightId: id });
        return res.ok ? { ok: true, data: null } : res;
      },
    }),
    [],
  );
  return (
    <HighlightsLibraryView
      initial={initial}
      solvedWork={solvedWork}
      store={store}
      notify={toast}
      chapterHref={(h) => `/courses/${encodeURIComponent(h.courseSlug)}/${encodeURIComponent(h.chapterSlug)}?highlight=${encodeURIComponent(h.id)}`}
      solvedChapterHref={(item) => {
        const base = `/courses/${encodeURIComponent(item.courseSlug ?? "")}/${encodeURIComponent(item.chapterSlug ?? "")}`;
        return item.headingId ? `${base}#${encodeURIComponent(item.headingId)}` : base;
      }}
      labHref={(slug) => `/labs/shell/${encodeURIComponent(slug)}`}
    />
  );
}
