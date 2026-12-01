"use client";

import { Children, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shows the first few children and a button that reveals the next few each time. */
export function LoadMoreList({ children, pageSize = 3, label = "Load more courses" }: { children: ReactNode; pageSize?: number; label?: string }) {
  const items = Children.toArray(children);
  const [shown, setShown] = useState(pageSize);
  const remaining = items.length - shown;

  return (
    <>
      {items.slice(0, shown)}
      {remaining > 0 ? (
        <div className="flex justify-center">
          <button type="button" onClick={() => setShown((count) => count + pageSize)} className={cn(buttonVariants({ variant: "outline" }))}>
            {label} ({remaining} left) <ChevronDown data-icon="inline-end" aria-hidden />
          </button>
        </div>
      ) : null}
    </>
  );
}
