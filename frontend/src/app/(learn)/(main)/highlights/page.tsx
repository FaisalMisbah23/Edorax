import { serverApiFetch } from "@/lib/api-server";
import { HighlightsLibrary } from "@/components/learn/highlights-library";
import type { UserHighlightView } from "@/server/actions/highlights";
import type { NotebookSolvedItem } from "@buildment/learning-ui/components/learn/highlight-types";

export const dynamic = "force-dynamic";

export default async function HighlightsPage() {
  let highlights: UserHighlightView[];
  let solvedWork: NotebookSolvedItem[] = [];
  try {
    [highlights, solvedWork] = await Promise.all([
      serverApiFetch<UserHighlightView[]>("/api/v1/learner/highlights"),
      serverApiFetch<NotebookSolvedItem[]>("/api/v1/learner/notebook").catch(() => []),
    ]);
  } catch {
    return (
      <div className="p-6" role="alert">
        <h1 className="text-xl font-semibold">My highlights and notes</h1>
        <p className="mt-4 text-sm text-muted-foreground">
          Your highlights could not be loaded. This is not the same as having none. Reload the page to try again.
        </p>
      </div>
    );
  }
  return <HighlightsLibrary initial={highlights} solvedWork={solvedWork} />;
}
