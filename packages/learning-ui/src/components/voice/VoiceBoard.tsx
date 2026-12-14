"use client";

import type { VoiceBoard as VoiceBoardData } from "../../shared/voice/schema";
import { cn } from "../../lib/utils";

function DiagramView({
  nodes,
  highlightIndex,
  caption,
}: {
  nodes: string[];
  highlightIndex?: number;
  caption?: string;
}) {
  const stepX = 112;
  const width = Math.max(320, nodes.length * stepX + 24);
  return (
    <div className="flex h-full flex-col items-center justify-center bg-[radial-gradient(circle,rgb(10_15_44/0.12)_1px,transparent_1px)] bg-[size:16px_16px] p-4 dark:bg-[radial-gradient(circle,rgb(246_247_251/0.12)_1px,transparent_1px)]">
      <svg
        viewBox={`0 0 ${width} 140`}
        role="img"
        aria-label={caption ?? `Flow diagram: ${nodes.join(" to ")}`}
        className="h-auto max-h-48 w-full max-w-full"
      >
        {nodes.map((label, idx) => {
          const x = 16 + idx * stepX;
          const highlighted = highlightIndex === idx;
          return (
            <g key={`${label}-${idx}`}>
              {idx > 0 ? (
                <path
                  d={`M${x - 24} 70 H${x}`}
                  stroke="currentColor"
                  strokeWidth="2.2"
                  className="text-foreground"
                />
              ) : null}
              <rect
                x={x}
                y={46}
                width={88}
                height={48}
                fill={highlighted ? "#2434E0" : "var(--card)"}
                stroke={highlighted ? "#FFC933" : "currentColor"}
                strokeWidth={highlighted ? 3.5 : 2}
                className={highlighted ? undefined : "text-foreground"}
              />
              <text
                x={x + 44}
                y={74}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="700"
                fill={highlighted ? "#FFFFFF" : "currentColor"}
                className={highlighted ? undefined : "text-foreground"}
              >
                {label.length > 13 ? `${label.slice(0, 12)}...` : label}
              </text>
            </g>
          );
        })}
      </svg>
      {caption ? <p className="mt-2 text-center text-xs text-muted-foreground">{caption}</p> : null}
    </div>
  );
}

export function VoiceBoard({ board, className }: { board: VoiceBoardData; className?: string }) {
  return (
    <div
      role="region"
      aria-label={`Visual board: ${board.title}`}
      className={cn("flex h-full min-h-[12rem] flex-col border border-border bg-card", className)}
      data-testid="voice-board"
    >
      <div className="flex items-center justify-between border-b border-border px-3.5 py-2 text-xs">
        <span className="font-bold uppercase tracking-wider text-muted-foreground">Board</span>
        <span className="min-w-0 truncate pl-2 font-semibold text-foreground">{board.title}</span>
      </div>

      <div className="min-h-0 flex-1">
        {board.kind === "diagram" ? (
          <DiagramView nodes={board.nodes} highlightIndex={board.highlightIndex} caption={board.caption} />
        ) : null}

        {board.kind === "code" ? (
          <pre className="h-full overflow-x-auto bg-[#0A0F2C] p-4 font-mono text-[13px] leading-6 text-[#E8EBFF]">
            {board.lines.map((line, i) => (
              <div key={i}>{line || " "}</div>
            ))}
          </pre>
        ) : null}

        {board.kind === "terminal" ? (
          <pre className="h-full overflow-x-auto bg-[#0A0F2C] p-4 font-mono text-[13px] leading-6 text-[#E8EBFF]">
            {board.lines.map((line, i) => (
              <div key={i} className={line.prompt ? "text-[#F6F7FB]" : "text-[#AAB3DE]"}>
                {line.prompt ? <span className="text-[#FFC933]">$ </span> : "  "}
                {line.text}
              </div>
            ))}
          </pre>
        ) : null}

        {board.kind === "notes" ? (
          <ul className="space-y-2 p-4 text-sm leading-relaxed text-foreground">
            {board.items.map((item, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 bg-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
