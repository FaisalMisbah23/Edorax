"use client";

import { useState } from "react";
import type { DiagnosticsDailyPoint } from "@/shared/api/teach-diagnostics";

function formatShortDate(isoDate: string): string {
  const [, month, day] = isoDate.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const m = months[Number(month) - 1] ?? month;
  return `${m} ${Number(day)}`;
}

export function ActivityTrendChart({
  points,
  totalStudyLabel,
}: {
  points: DiagnosticsDailyPoint[];
  totalStudyLabel: string;
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const width = 760;
  const height = 210;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxMinutes = Math.max(10, ...points.map((p) => p.studyMinutes));
  const yTicks = [0, Math.round(maxMinutes / 2), maxMinutes];

  const coords = points.map((p, idx) => {
    const x = points.length <= 1 ? padLeft : padLeft + (idx / (points.length - 1)) * chartW;
    const y = padTop + chartH - (p.studyMinutes / maxMinutes) * chartH;
    return { x, y, point: p };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1]!.x} ${padTop + chartH} L ${coords[0]!.x} ${padTop + chartH} Z`
      : "";

  const active = hoveredIndex !== null ? coords[hoveredIndex] : null;
  const totalSubmissions = points.reduce((s, p) => s + p.submissions, 0);
  const totalFailed = points.reduce((s, p) => s + p.failedSubmissions, 0);

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            14-day study time &amp; submission trend
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Daily cohort study minutes with submission volume ({totalStudyLabel} total recorded).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 bg-primary" /> Study minutes
          </span>
          <span className="tabular-nums">
            <strong className="font-medium text-foreground">{totalSubmissions}</strong> submissions (
            <strong className="font-medium text-foreground">{totalFailed}</strong> failed)
          </span>
        </div>
      </div>

      <div className="relative mt-4">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-52 w-full overflow-visible"
          role="img"
          aria-label="14-day study time trend"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          {yTicks.map((tick) => {
            const y = padTop + chartH - (tick / maxMinutes) * chartH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeDasharray="3 3"
                  className="text-border"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-muted-foreground text-[10px] tabular-nums"
                >
                  {tick}m
                </text>
              </g>
            );
          })}

          {areaPath ? <path d={areaPath} fill="var(--primary)" fillOpacity={0.08} /> : null}
          {linePath ? (
            <path d={linePath} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" />
          ) : null}

          {active ? (
            <line
              x1={active.x}
              y1={padTop}
              x2={active.x}
              y2={padTop + chartH}
              stroke="currentColor"
              className="text-muted-foreground/40"
            />
          ) : null}

          {coords.map((c, idx) => {
            const isHovered = hoveredIndex === idx;
            const showLabel = idx === 0 || idx === coords.length - 1 || idx % 3 === 0;
            const colWidth = coords.length > 1 ? chartW / (coords.length - 1) : chartW;
            return (
              <g key={c.point.date}>
                {showLabel ? (
                  <text
                    x={c.x}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-muted-foreground text-[10px] tabular-nums"
                  >
                    {formatShortDate(c.point.date)}
                  </text>
                ) : null}

                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isHovered ? 4.5 : 2.5}
                  fill={isHovered ? "var(--primary)" : "var(--card)"}
                  stroke="var(--primary)"
                  strokeWidth={2}
                />

                <rect
                  x={c.x - colWidth / 2}
                  y={padTop}
                  width={colWidth}
                  height={chartH}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIndex(idx)}
                />
              </g>
            );
          })}
        </svg>

        {active ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs">
            <span className="font-medium text-foreground">{formatShortDate(active.point.date)}</span>
            <div className="flex flex-wrap items-center gap-4 tabular-nums text-muted-foreground">
              <span>
                Study: <strong className="text-foreground">{active.point.studyMinutes}m</strong>
              </span>
              <span>
                Active learners: <strong className="text-foreground">{active.point.activeLearners}</strong>
              </span>
              <span>
                Submissions: <strong className="text-foreground">{active.point.submissions}</strong>
              </span>
              <span>
                Failed: <strong className="text-foreground">{active.point.failedSubmissions}</strong>
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
