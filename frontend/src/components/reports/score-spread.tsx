import { cn } from "@/lib/utils";

/** A small bar chart of how many learners gave each score, 1 to 10. Index 0 is the count of 1s. */
export function ScoreSpread({ bins }: { bins: number[] }) {
  const max = Math.max(1, ...bins);
  const label = bins.map((n, index) => `${index + 1}: ${n}`).join(", ");
  return (
    <div role="img" aria-label={`Scores 1 to 10, ${label}`} className="flex h-9 items-end gap-[3px]">
      {bins.map((n, index) => (
        <div key={index} className="flex h-full w-3 flex-col justify-end" title={`${index + 1}: ${n}`}>
          <div
            className={cn("w-full rounded-sm", n === 0 ? "bg-muted" : "bg-primary")}
            style={{ height: n === 0 ? "2px" : `${Math.max(12, Math.round((n / max) * 100))}%` }}
          />
        </div>
      ))}
    </div>
  );
}
