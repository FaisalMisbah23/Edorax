"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { cn } from "../../lib/utils";
import { BeatButton, BeatFrame } from "./beat-frame";
import { BeatSegmented } from "./beat-segmented";
import { commandLine, commandViews, explainLine, movePart, type CommandExplainerData, type PartKind } from "../models/command-explainer";

// A command split into parts in a terminal-style pane. Each part is a button
// with an underline coloured by its kind; the kind is also written as a word
// in the explanation, so colour is never the only signal. Tap a part (or use
// the left and right arrows) to read what it does, or "Explain all" to list
// every part in order. A long command scrolls sideways inside its own pane.

/** Underline colour and style per kind. Pipes and "other" also change the line style. */
const KIND_UNDERLINE: Record<PartKind | "none", string> = {
  command: "decoration-blue-600 dark:decoration-blue-400",
  flag: "decoration-violet-600 dark:decoration-violet-400",
  argument: "decoration-teal-600 dark:decoration-teal-400",
  path: "decoration-fuchsia-600 dark:decoration-fuchsia-400",
  pipe: "decoration-dotted decoration-slate-500 dark:decoration-slate-400",
  other: "decoration-dashed decoration-[var(--code-lang-fg)]",
  none: "decoration-dashed decoration-[var(--code-lang-fg)]",
};

const KIND_TEXT: Record<PartKind | "none", string> = {
  command: "text-blue-700 dark:text-blue-300",
  flag: "text-violet-700 dark:text-violet-300",
  argument: "text-teal-700 dark:text-teal-300",
  path: "text-fuchsia-700 dark:text-fuchsia-300",
  pipe: "text-slate-600 dark:text-slate-300",
  other: "text-muted-foreground",
  none: "text-muted-foreground",
};

export function CommandExplainer(props: CommandExplainerData) {
  const { title, limits } = props;
  const views = commandViews(props);
  const [viewIndex, setViewIndex] = useState(0);
  const [selected, setSelected] = useState(0);
  const [all, setAll] = useState(false);
  const [live, setLive] = useState("");
  const toolbar = useRef<HTMLDivElement>(null);

  const view = views[Math.min(viewIndex, views.length - 1)];
  const parts = view.parts;
  const index = Math.min(selected, parts.length - 1);
  const part = parts[index];

  const announce = (i: number) => {
    const p = parts[i];
    setLive(`Part ${i + 1} of ${parts.length}: ${explainLine(p)}`);
  };

  const select = (i: number, focus = false) => {
    setSelected(i);
    announce(i);
    if (focus) toolbar.current?.querySelectorAll<HTMLButtonElement>("button[data-part]")[i]?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (step) {
      e.preventDefault();
      select(movePart(index, step, parts.length), true);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      select(e.key === "Home" ? 0 : parts.length - 1, true);
    }
  };

  const switchView = (id: string) => {
    const i = Number(id);
    setViewIndex(i);
    setSelected(0);
    const v = views[i];
    setLive(`Showing ${v.label}: ${commandLine(v.parts)}. Part 1 of ${v.parts.length}: ${explainLine(v.parts[0])}`);
  };

  const toggleAll = () => {
    const next = !all;
    setAll(next);
    setLive(next ? `Explaining all ${parts.length} parts, in order.` : "Explaining one part at a time.");
  };

  const kindKey = (k: PartKind | undefined) => k ?? "none";

  return (
    <BeatFrame
      label={title}
      limits={limits}
      hint="Tap a part of the command. Left and right arrows move between parts."
      controls={
        <BeatButton pressed={all} onClick={toggleAll}>
          Explain all
        </BeatButton>
      }
    >
      <div className="min-w-0 space-y-3 p-1">
        {views.length > 1 ? (
          <BeatSegmented label="Show" options={views.map((v, i) => ({ id: String(i), label: v.label }))} value={String(viewIndex)} onChange={switchView} />
        ) : null}

        <div className="overflow-hidden rounded-xl border border-[var(--code-border)] bg-[var(--code-surface)]">
          <div className="overflow-x-auto overscroll-x-contain px-2 py-2 font-mono text-[13px] leading-none text-[var(--code-fg)] sm:px-3 sm:text-sm">
            <div
              ref={toolbar}
              role="toolbar"
              aria-label={`Parts of the command: ${commandLine(parts)}`}
              aria-orientation="horizontal"
              onKeyDown={onKey}
              className="flex w-max items-center whitespace-pre"
            >
              {view.prompt ? (
                <span aria-hidden className="mr-2 select-none text-[var(--code-lang-fg)]">
                  {view.prompt}
                </span>
              ) : null}
              {parts.map((p, i) => {
                const on = i === index;
                return (
                  <span key={`${viewIndex}-${i}`} className="inline-flex items-center">
                    {i > 0 && !p.tight ? <span aria-hidden> </span> : null}
                    <button
                      type="button"
                      data-part={i}
                      tabIndex={on ? 0 : -1}
                      aria-pressed={on}
                      aria-label={p.kind ? `${p.text}, ${p.kind}` : p.text}
                      onClick={() => select(i)}
                      className={cn(
                        "inline-flex min-h-11 items-center rounded-md px-1 underline decoration-2 underline-offset-[6px] transition-colors motion-reduce:transition-none sm:min-h-9",
                        KIND_UNDERLINE[kindKey(p.kind)],
                        on ? "bg-blue-600/15 font-semibold ring-2 ring-inset ring-blue-600 dark:bg-blue-400/20 dark:ring-blue-400" : "hover:bg-foreground/[0.06]",
                        "outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-blue-600 focus-visible:ring-offset-[var(--code-surface)] dark:focus-visible:ring-blue-400"
                      )}
                    >
                      {p.text}
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
          {view.output ? (
            <div className="border-t border-[var(--code-border)]">
              <p className="px-3 pt-2 font-sans text-[11px] font-semibold uppercase tracking-wide text-[var(--code-lang-fg)]">Output</p>
              <pre className="m-0 overflow-x-auto overscroll-x-contain px-3 pb-3 pt-1 font-mono text-[12px] leading-[1.6] text-[var(--code-lang-fg)] sm:text-[13px]">{view.output}</pre>
            </div>
          ) : null}
        </div>

        {all ? (
          <ol className="m-0 list-none space-y-1.5 p-0" aria-label="Every part, in order">
            {parts.map((p, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => select(i)}
                  aria-current={i === index ? "true" : undefined}
                  className={cn(
                    "flex min-h-11 w-full min-w-0 items-start gap-2 rounded-lg px-2 py-2 text-left text-sm leading-relaxed text-foreground sm:min-h-0",
                    i === index ? "bg-blue-500/10 shadow-[inset_3px_0_0] shadow-blue-600 dark:shadow-blue-400" : "hover:bg-muted",
                    "outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-blue-400"
                  )}
                >
                  <span className="shrink-0 pt-px text-xs font-semibold tabular-nums text-muted-foreground">{i + 1}.</span>
                  <span className="min-w-0 break-words">
                    <code className="rounded bg-[var(--code-surface)] px-1 py-0.5 font-mono text-[13px] text-[var(--code-fg)] [overflow-wrap:anywhere]">{p.text}</code>{" "}
                    {p.kind ? <span className={cn("font-semibold", KIND_TEXT[p.kind])}>({p.kind})</span> : null}: {p.explain}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <div className="min-h-[4.5rem] rounded-xl border-l-4 border-l-blue-600 bg-muted/60 px-3 py-2 text-sm leading-relaxed text-foreground dark:border-l-blue-400">
            <p className="text-xs font-semibold text-muted-foreground tabular-nums">
              Part {index + 1} of {parts.length}
            </p>
            <p className="min-w-0 break-words">
              <code className="rounded bg-[var(--code-surface)] px-1 py-0.5 font-mono text-[13px] text-[var(--code-fg)] [overflow-wrap:anywhere]">{part.text}</code>{" "}
              {part.kind ? <span className={cn("font-semibold", KIND_TEXT[part.kind])}>({part.kind})</span> : null}: {part.explain}
            </p>
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
    </BeatFrame>
  );
}
