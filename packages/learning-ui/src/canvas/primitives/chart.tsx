"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "../../lib/utils";
import { buttonVariants } from "../../components/ui/button";
import { BeatButton, BeatFrame } from "./beat-frame";
import { useReducedMotion } from "./beat-parts";
import { DotGrid, VerdictBanner } from "./svg-parts";
import { useSvgTouchDrag } from "./svg-touch-drag";
import { ACCENT_CONTROL, FOCUS_RING, LABEL_HALO, NEUTRAL, type Tone } from "./tones";
import { wrapWords } from "../models/sorter";
import {
  CHAR_W,
  canReveal,
  chartScale,
  formatValue,
  guessRange,
  guessSeriesIndex,
  guessTargets,
  guessTotal,
  legendLayout,
  missText,
  pieShares,
  revealGuess,
  scoreGuess,
  setGuess,
  startGuess,
  valueAtY,
  verdictText,
  xLabelEvery,
  type ChartData,
  type GuessState,
} from "../models/chart";

// A chart for research and finance lessons: pie, bar or line. In view mode it
// only shows the data. In guess mode the learner sets a guess first (sliders
// under the picture, or a drag on the plot), then Reveal draws the real data
// next to the guess and says how far off it was. A miss is amber, never red.

const W = 420;
const PLOT_H = 210;

/** Categorical colours in a fixed order, never cycled. The sixth is only for a six-slice pie. */
const SERIES = [
  { fill: "fill-blue-600 dark:fill-blue-400", stroke: "stroke-blue-600 dark:stroke-blue-400", bg: "bg-blue-600 dark:bg-blue-400" },
  { fill: "fill-amber-600 dark:fill-amber-400", stroke: "stroke-amber-600 dark:stroke-amber-400", bg: "bg-amber-600 dark:bg-amber-400" },
  { fill: "fill-teal-600 dark:fill-teal-400", stroke: "stroke-teal-600 dark:stroke-teal-400", bg: "bg-teal-600 dark:bg-teal-400" },
  { fill: "fill-pink-600 dark:fill-pink-400", stroke: "stroke-pink-600 dark:stroke-pink-400", bg: "bg-pink-600 dark:bg-pink-400" },
  { fill: "fill-violet-600 dark:fill-violet-400", stroke: "stroke-violet-600 dark:stroke-violet-400", bg: "bg-violet-600 dark:bg-violet-400" },
  { fill: "fill-slate-500 dark:fill-slate-400", stroke: "stroke-slate-500 dark:stroke-slate-400", bg: "bg-slate-500 dark:bg-slate-400" },
] as const;

const GUESS_STROKE = "stroke-foreground";
const ON_COLOUR_TEXT = "fill-white dark:fill-slate-950";

export function Chart(props: ChartData) {
  const data = props;
  const guessing = data.mode === "guess";
  const targets = guessTargets(data);
  const range = guessRange(data);
  const [state, setState] = useState<GuessState>(() => startGuess(data));
  const [focus, setFocus] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [live, setLive] = useState("");
  const reduced = useReducedMotion();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drag = useRef<number | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const touchRef = useSvgTouchDrag<SVGSVGElement>();
  const dragOn = guessing && !state.revealed && data.chart !== "pie";

  const setSvg = useCallback(
    (node: SVGSVGElement | null) => {
      svgRef.current = node;
      touchRef(dragOn ? node : null);
    },
    [dragOn, touchRef],
  );

  // Reveal and Again swap the button; keep keyboard focus on the next action.
  useEffect(() => {
    if (touched.current) controls.current?.querySelector("button")?.focus();
  }, [state.revealed]);

  const fmt = (v: number) => formatValue(v, data.prefix, data.unit);
  const fmtGuess = (v: number) => (data.chart === "pie" ? `${v}%` : fmt(v));

  const change = (k: number, value: number) => {
    const next = setGuess(state, data, k, value);
    if (next === state) return;
    setState(next);
    const t = targets[k];
    const total = data.chart === "pie" ? ` Total ${guessTotal(next)}%.` : "";
    setLive(`${t.label} guess: ${fmtGuess(next.values[k])}.${total}`);
  };

  const score = state.revealed ? scoreGuess(data, state.values) : null;
  const doReveal = () => {
    touched.current = true;
    if (!canReveal(data, state)) {
      setLive(`Your shares add up to ${guessTotal(state)}%. Make them 100% first.`);
      return;
    }
    const next = revealGuess(data, state);
    setState(next);
    const s = scoreGuess(data, next.values);
    setLive(`${verdictText(data, s)}.${data.answerNote ? ` ${data.answerNote}` : ""}`);
  };
  const again = () => {
    touched.current = true;
    setState(startGuess(data));
    setLive("Guesses reset. Set them again, then reveal.");
  };

  let banner: { text: string; tone: Tone } | null = null;
  if (guessing) {
    if (score) banner = { text: verdictText(data, score), tone: score.close ? "good" : "warn" };
    else banner = { text: data.chart === "pie" ? "Guess the split, then reveal" : "Guess the hidden values, then reveal", tone: "accent" };
  }
  const top = banner ? 50 : 10;
  const fade = reduced ? "" : "transition-opacity duration-300 motion-reduce:transition-none";

  const picture =
    data.chart === "pie" ? (
      <PiePicture data={data} state={state} top={top} focus={focus} setFocus={setFocus} />
    ) : (
      <AxisPicture
        data={data}
        state={state}
        top={top}
        focus={focus ?? (active !== null ? targets[active]?.index ?? null : null)}
        active={active}
        fade={fade}
        fmt={fmt}
      />
    );

  const onPointer = (e: ReactPointerEvent<SVGSVGElement>, kind: "down" | "move") => {
    if (data.chart === "pie") return;
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const g = axisGeometry(data, top);
    const index = g.indexAt(p.x);
    const from = data.guess?.from ?? Infinity;
    if (kind === "down" && dragOn && index !== null && index >= from) {
      drag.current = index - from;
      svg.setPointerCapture?.(e.pointerId);
    }
    if (drag.current !== null) {
      change(drag.current, valueAtY(p.y, g.T, g.B, range.max, range.step));
      setFocus(from + drag.current);
      return;
    }
    if (kind === "move") setFocus(index);
  };
  const endDrag = () => {
    drag.current = null;
  };

  const height = data.chart === "pie" ? pieHeight(data, state, top) : axisGeometry(data, top).H;
  const series = data.series ?? [];
  const gi = guessSeriesIndex(data);

  return (
    <BeatFrame
      label={data.title}
      limits={data.limits}
      hint={guessing ? (state.revealed ? "Again resets your guesses." : data.hint ?? (data.chart === "pie" ? "Set each share so they add to 100%, then press Reveal." : "Drag on the chart or use the sliders, then press Reveal.")) : data.hint}
      controls={
        guessing ? (
          <div ref={controls} className="contents">
            {state.revealed ? <BeatButton onClick={again}>Again</BeatButton> : <BeatButton onClick={doReveal}>Reveal</BeatButton>}
          </div>
        ) : undefined
      }
    >
      <svg
        ref={setSvg}
        viewBox={`0 0 ${W} ${height}`}
        role="img"
        aria-label={chartSummary(data, state.revealed)}
        className={cn("block h-auto w-full select-none", dragOn && "touch-none")}
        onPointerDown={(e) => onPointer(e, "down")}
        onPointerMove={(e) => onPointer(e, "move")}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => {
          if (drag.current === null) setFocus(null);
        }}
      >
        <DotGrid width={W} height={height} />
        {banner ? <VerdictBanner width={W} text={banner.text} tone={banner.tone} /> : null}
        {picture}
      </svg>

      {guessing && !state.revealed ? (
        <div className="mt-2 space-y-1 px-1">
          {targets.map((t, k) => (
            <GuessRow
              key={t.index}
              label={t.label}
              value={state.values[k]}
              text={fmtGuess(state.values[k])}
              min={range.min}
              max={range.max}
              step={range.step}
              onChange={(v) => change(k, v)}
              onFocus={() => setActive(k)}
              onBlur={() => setActive(null)}
            />
          ))}
          {data.chart === "pie" ? (
            <p className="text-sm text-foreground">
              <span className="font-semibold">Total: {guessTotal(state)}%.</span>{" "}
              {guessTotal(state) === 100
                ? "Ready to reveal."
                : guessTotal(state) < 100
                  ? `Add ${100 - guessTotal(state)}% more.`
                  : `Take away ${guessTotal(state) - 100}%.`}
            </p>
          ) : null}
        </div>
      ) : null}

      {score ? (
        <div className="mt-2 space-y-2 px-1">
          <ul className="space-y-1 text-sm text-foreground">
            {targets.map((t, k) => {
              const off = score.offs[k];
              return (
                <li key={t.index} className="flex flex-wrap gap-x-2">
                  <span className="font-semibold">{t.label}:</span>
                  <span>
                    you {fmtGuess(state.values[k])}, real {fmtGuess(t.real)},{" "}
                    {off === 0 ? "exact" : `${missText(data, off)} too ${off > 0 ? "high" : "low"}`}
                  </span>
                </li>
              );
            })}
          </ul>
          {data.answerNote ? <p className="text-sm leading-relaxed text-foreground">{data.answerNote}</p> : null}
        </div>
      ) : null}

      {data.source ? <p className="mt-2 px-1 text-xs text-muted-foreground">Source: {data.source}</p> : null}

      <table className="sr-only">
        <caption>{data.title}: the data</caption>
        <tbody>
          {data.chart === "pie" ? (
            <>
              <tr>
                <th scope="col">Slice</th>
                <th scope="col">Share</th>
              </tr>
              {(data.slices ?? []).map((s, i) => (
                <tr key={s.id}>
                  <th scope="row">{s.label}</th>
                  <td>{guessing && !state.revealed ? "hidden until you reveal" : `${pieShares((data.slices ?? []).map((x) => x.value))[i]}% (${fmt(s.value)})`}</td>
                </tr>
              ))}
            </>
          ) : (
            <>
              <tr>
                <th scope="col">Category</th>
                {series.map((s) => (
                  <th key={s.id} scope="col">{s.label}</th>
                ))}
              </tr>
              {(data.categories ?? []).map((c, i) => (
                <tr key={`${c}-${i}`}>
                  <th scope="row">{c}</th>
                  {series.map((s, si) => (
                    <td key={s.id}>{isHidden(data, state, si, i, gi) ? "hidden until you reveal" : fmt(s.values[i])}</td>
                  ))}
                </tr>
              ))}
            </>
          )}
        </tbody>
      </table>
      <p className="sr-only" aria-live="polite">{live}</p>
    </BeatFrame>
  );
}

function isHidden(data: ChartData, state: GuessState, si: number, i: number, gi: number): boolean {
  return data.mode === "guess" && !state.revealed && data.chart !== "pie" && si === gi && i >= (data.guess?.from ?? Infinity);
}

function chartSummary(data: ChartData, revealed: boolean): string {
  const kind = data.chart === "pie" ? "Pie chart" : data.chart === "bar" ? "Bar chart" : "Line chart";
  const what =
    data.chart === "pie"
      ? `${(data.slices ?? []).length} slices: ${(data.slices ?? []).map((s) => s.label).join(", ")}`
      : `${(data.categories ?? []).length} categories, series: ${(data.series ?? []).map((s) => s.label).join(", ")}`;
  const g = data.mode === "guess" ? (revealed ? " Real data shown next to your guess." : " Some values are hidden for you to guess.") : "";
  return `${kind}: ${data.title}. ${what}.${g} The values are in the table below.`;
}

// ---------- guess row ----------

function GuessRow({
  label,
  value,
  text,
  min,
  max,
  step,
  onChange,
  onFocus,
  onBlur,
}: {
  label: string;
  value: number;
  text: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  onFocus: () => void;
  onBlur: () => void;
}) {
  const stepper = cn(buttonVariants({ variant: "outline" }), "h-11 w-11 shrink-0 rounded-full p-0 text-lg font-semibold", FOCUS_RING);
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 truncate text-sm font-medium text-foreground" title={label}>{label}</span>
      <button type="button" className={stepper} aria-label={`Lower ${label}`} onClick={() => onChange(value - step)} onFocus={onFocus} onBlur={onBlur}>
        <span aria-hidden>-</span>
      </button>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={`${label} guess`}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
        onFocus={onFocus}
        onBlur={onBlur}
        className={cn("h-11 w-0 min-w-0 flex-1 cursor-pointer", ACCENT_CONTROL, FOCUS_RING)}
      />
      <button type="button" className={stepper} aria-label={`Raise ${label}`} onClick={() => onChange(value + step)} onFocus={onFocus} onBlur={onBlur}>
        <span aria-hidden>+</span>
      </button>
      <output className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums text-foreground">{text}</output>
    </div>
  );
}

// ---------- pie ----------

const PIE = { cx: 112, r: 96, legendX: 228 };
const PIE_TWO = { left: 108, right: 312, r: 76 };

function pieLegendRows(labels: string[]) {
  return labels.map((l) => wrapWords(l, 18));
}

function pieHeight(data: ChartData, state: GuessState, top: number): number {
  const labels = (data.slices ?? []).map((s) => s.label);
  if (state.revealed) {
    const rows = legendLayout(labels.map((l, i) => ({ label: l, key: String(i) })), 16, W - 32);
    const n = rows.length ? rows[rows.length - 1].row + 1 : 0;
    return top + 22 + PIE_TWO.r * 2 + 18 + n * 20 + 8;
  }
  const legendH = pieLegendRows(labels).reduce((a, lines) => a + 10 + lines.length * 15, 0);
  return top + Math.max(PIE.r * 2 + 16, legendH + 8) + 6;
}

function pt(cx: number, cy: number, r: number, f: number): [number, number] {
  return [cx + r * Math.sin(f * 2 * Math.PI), cy - r * Math.cos(f * 2 * Math.PI)];
}

function Pie({ shares, cx, cy, r, focus, setFocus }: { shares: number[]; cx: number; cy: number; r: number; focus: number | null; setFocus?: (i: number | null) => void }) {
  let acc = 0;
  return (
    <g>
      {shares.map((share, i) => {
        const a = acc / 100;
        acc += share;
        const b = acc / 100;
        if (share <= 0) return null;
        const dim = focus !== null && focus !== i;
        const [x1, y1] = pt(cx, cy, r, a);
        const [x2, y2] = pt(cx, cy, r, b);
        const d = share >= 100 ? undefined : `M${cx},${cy} L${x1},${y1} A${r},${r} 0 ${b - a > 0.5 ? 1 : 0} 1 ${x2},${y2} Z`;
        const [lx, ly] = pt(cx, cy, r * 0.64, (a + b) / 2);
        return (
          <g key={i} onPointerEnter={setFocus ? () => setFocus(i) : undefined} opacity={dim ? 0.45 : 1}>
            {d ? (
              <path d={d} strokeWidth={2} className={cn(SERIES[i].fill, "stroke-card")} />
            ) : (
              <circle cx={cx} cy={cy} r={r} strokeWidth={2} className={cn(SERIES[i].fill, "stroke-card")} />
            )}
            {share >= 7 ? (
              <text x={lx} y={ly + 4.5} textAnchor="middle" className={cn(ON_COLOUR_TEXT, "pointer-events-none text-[13px] font-bold tabular-nums")}>{`${share}%`}</text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

function PiePicture({ data, state, top, focus, setFocus }: { data: ChartData; state: GuessState; top: number; focus: number | null; setFocus: (i: number | null) => void }) {
  const slices = data.slices ?? [];
  const real = pieShares(slices.map((s) => s.value));
  const guessing = data.mode === "guess";
  if (state.revealed) {
    const cy = top + 22 + PIE_TWO.r;
    const rows = legendLayout(slices.map((s, i) => ({ label: s.label, key: String(i) })), 16, W - 32);
    const ly = cy + PIE_TWO.r + 24;
    return (
      <g>
        <text x={PIE_TWO.left} y={top + 10} textAnchor="middle" className={cn(NEUTRAL.text, "text-[13px] font-semibold")}>Your guess</text>
        <text x={PIE_TWO.right} y={top + 10} textAnchor="middle" className={cn(NEUTRAL.text, "text-[13px] font-semibold")}>Real split</text>
        <Pie shares={state.values} cx={PIE_TWO.left} cy={cy} r={PIE_TWO.r} focus={focus} setFocus={setFocus} />
        <Pie shares={real} cx={PIE_TWO.right} cy={cy} r={PIE_TWO.r} focus={focus} setFocus={setFocus} />
        {rows.map((item) => {
          const i = Number(item.key);
          return (
            <g key={item.key}>
              <rect x={item.x} y={ly + item.row * 20 - 10} width={14} height={14} rx={3} className={SERIES[i].fill} />
              <text x={item.x + 20} y={ly + item.row * 20 + 1} className={cn(NEUTRAL.text, "text-[12px] font-medium")}>{item.label}</text>
            </g>
          );
        })}
      </g>
    );
  }
  const shares = guessing ? state.values : real;
  const cy = top + 8 + PIE.r;
  let y = top + 14;
  const legend = pieLegendRows(slices.map((s) => s.label)).map((lines, i) => {
    const rowY = y;
    y += 10 + lines.length * 15;
    const s = slices[i];
    return (
      <g key={s.id} onPointerEnter={() => setFocus(i)} opacity={focus !== null && focus !== i ? 0.55 : 1}>
        <rect x={PIE.legendX} y={rowY - 10} width={14} height={14} rx={3} className={SERIES[i].fill} />
        {lines.map((line, k) => (
          <text key={k} x={PIE.legendX + 20} y={rowY + 1 + k * 15} className={cn(NEUTRAL.text, "text-[12.5px] font-medium")}>{line}</text>
        ))}
        <text x={W - 12} y={rowY + 1} textAnchor="end" className={cn(NEUTRAL.text, "text-[12.5px] font-bold tabular-nums")}>{`${shares[i]}%`}</text>
        {!guessing && data.unit !== "%" ? (
          <text x={W - 12} y={rowY + 16} textAnchor="end" className={cn(NEUTRAL.mutedText, "text-[11px] tabular-nums")}>{formatValue(s.value, data.prefix, data.unit)}</text>
        ) : null}
      </g>
    );
  });
  return (
    <g>
      <Pie shares={shares} cx={PIE.cx} cy={cy} r={PIE.r} focus={focus} setFocus={setFocus} />
      {guessing ? (
        <text x={PIE.cx} y={cy + PIE.r + 14} textAnchor="middle" className={cn(NEUTRAL.mutedText, "text-[11px] font-semibold uppercase tracking-wide")}>Your guess</text>
      ) : null}
      {legend}
    </g>
  );
}

// ---------- bar and line ----------

function axisGeometry(data: ChartData, top: number) {
  const cats = data.categories ?? [];
  const series = data.series ?? [];
  const guessing = data.mode === "guess";
  const scale = chartScale(data);
  const tickLabel = (v: number) => formatValue(v, data.prefix, data.unit);
  const L = Math.max(30, Math.max(...scale.ticks.map((t) => tickLabel(t).length)) * 6.2 + 12);
  const R = W - 14;
  const plotW = R - L;
  const legendItems = [
    ...(series.length >= 2 ? series.map((s, i) => ({ label: s.label, key: `s${i}` })) : []),
    ...(guessing ? [{ label: "Your guess", key: "guess" }] : []),
  ];
  const legend = legendLayout(legendItems, 14, W - 28);
  const legendRows = legend.length ? legend[legend.length - 1].row + 1 : 0;
  const legendY = top + 8;
  const labelY = legendY + legendRows * 20 + (legendRows ? 4 : 0);
  const T = labelY + (data.valueLabel ? 20 : 4) + 14;
  const B = T + PLOT_H;
  const n = cats.length;
  const groupW = plotW / Math.max(1, n);
  const pad = 12;
  const dx = n > 1 ? (plotW - 2 * pad) / (n - 1) : 0;
  const every = data.chart === "line" ? xLabelEvery(cats, plotW) : 1;
  const barLines = data.chart === "bar" ? cats.map((c) => wrapWords(c, Math.max(4, Math.floor((groupW - 4) / 6)))).map((l) => l.slice(0, 2)) : [];
  const xLines = data.chart === "bar" ? Math.max(1, ...barLines.map((l) => l.length)) : 1;
  const H = B + 18 + xLines * 13 + 6;
  const xAt = (i: number) => (data.chart === "bar" ? L + (i + 0.5) * groupW : L + pad + i * dx);
  const y = (v: number) => B - (Math.min(v, scale.max) / scale.max) * PLOT_H;
  const indexAt = (px: number): number | null => {
    if (px < L - 6 || px > R + 6 || n === 0) return null;
    const i = data.chart === "bar" ? Math.floor((px - L) / groupW) : Math.round((px - L - pad) / Math.max(1e-9, dx));
    return Math.min(n - 1, Math.max(0, i));
  };
  return { cats, series, scale, L, R, plotW, legend, legendY, labelY, T, B, H, groupW, xAt, y, indexAt, every, barLines, tickLabel };
}

function AxisPicture({
  data,
  state,
  top,
  focus,
  active,
  fade,
  fmt,
}: {
  data: ChartData;
  state: GuessState;
  top: number;
  focus: number | null;
  active: number | null;
  fade: string;
  fmt: (v: number) => string;
}) {
  const g = axisGeometry(data, top);
  const { cats, series, scale, L, R, T, B, y, xAt } = g;
  const guessing = data.mode === "guess";
  const gi = guessSeriesIndex(data);
  const from = guessing ? (data.guess?.from ?? cats.length) : cats.length;
  const hidden = (si: number, i: number) => guessing && !state.revealed && si === gi && i >= from;
  const guessAt = (i: number) => state.values[i - from];
  const activeIndex = active !== null ? from + active : null;

  const grid = scale.ticks.map((t) => (
    <g key={t}>
      <line x1={L} x2={R} y1={y(t)} y2={y(t)} strokeWidth={1} className={t === 0 ? "stroke-muted-foreground/60" : "stroke-border/70"} />
      <text x={L - 6} y={y(t) + 4} textAnchor="end" className={cn(NEUTRAL.mutedText, "text-[11px] tabular-nums")}>{g.tickLabel(t)}</text>
    </g>
  ));

  const legend = g.legend.map((item) => {
    const ly = g.legendY + item.row * 20 + 8;
    const si = item.key === "guess" ? -1 : Number(item.key.slice(1));
    return (
      <g key={item.key}>
        {si < 0 ? (
          <rect x={item.x + 1} y={ly - 9} width={14} height={14} rx={3} strokeWidth={1.5} strokeDasharray="3 2" className={cn("fill-none", GUESS_STROKE)} />
        ) : data.chart === "line" ? (
          <>
            <line x1={item.x} x2={item.x + 16} y1={ly - 2} y2={ly - 2} strokeWidth={2} className={SERIES[si].stroke} />
            <circle cx={item.x + 8} cy={ly - 2} r={4} className={SERIES[si].fill} />
          </>
        ) : (
          <rect x={item.x + 1} y={ly - 9} width={14} height={14} rx={3} className={SERIES[si].fill} />
        )}
        <text x={item.x + 22} y={ly + 2} className={cn(NEUTRAL.text, "text-[12px] font-medium")}>{item.label}</text>
      </g>
    );
  });

  const xLabels = cats.map((c, i) => {
    if (data.chart === "line" && i % g.every !== 0) return null;
    const lines = data.chart === "bar" ? g.barLines[i] : [c];
    return lines.map((line, k) => (
      <text key={`${i}-${k}`} x={xAt(i)} y={B + 16 + k * 13} textAnchor="middle" className={cn(focus === i ? NEUTRAL.text : NEUTRAL.mutedText, "text-[11px] font-medium")}>{line}</text>
    ));
  });

  let marks;
  if (data.chart === "bar") {
    const inner = g.groupW * 0.74;
    const bw = inner / Math.max(1, series.length);
    const labelFits = bw >= 26;
    marks = cats.map((_, i) => {
      const x0 = L + i * g.groupW + (g.groupW - inner) / 2;
      return (
        <g key={i}>
          {focus === i ? <rect x={L + i * g.groupW} y={T - 6} width={g.groupW} height={B - T + 6} className="fill-foreground/[0.05]" /> : null}
          {series.map((s, si) => {
            const x = x0 + si * bw + 1;
            const w = Math.max(3, bw - 2);
            const real = s.values[i];
            const isGuess = guessing && si === gi && i >= from;
            const gv = isGuess ? guessAt(i) : 0;
            return (
              <g key={s.id}>
                {!hidden(si, i) ? (
                  <rect x={x} y={y(real)} width={w} height={Math.max(0, B - y(real))} rx={Math.min(3, w / 3)} className={cn(SERIES[si].fill, isGuess && fade)} />
                ) : null}
                {isGuess ? (
                  <rect
                    x={x}
                    y={y(gv)}
                    width={w}
                    height={Math.max(0, B - y(gv))}
                    rx={Math.min(3, w / 3)}
                    strokeWidth={activeIndex === i ? 2.5 : 1.75}
                    strokeDasharray="4 3"
                    className={cn(state.revealed ? "fill-none" : "fill-foreground/[0.07]", GUESS_STROKE)}
                  />
                ) : null}
                {isGuess && !state.revealed ? (
                  <line x1={x + w / 2 - Math.min(10, w / 2 - 1)} x2={x + w / 2 + Math.min(10, w / 2 - 1)} y1={y(gv)} y2={y(gv)} strokeWidth={4} strokeLinecap="round" className={GUESS_STROKE} />
                ) : null}
                {labelFits || focus === i ? (
                  <text
                    x={x + w / 2}
                    y={Math.min(y(hidden(si, i) ? gv : state.revealed && isGuess ? Math.max(real, gv) : real), B) - 7}
                    textAnchor="middle"
                    className={cn(NEUTRAL.text, LABEL_HALO, "text-[11px] font-semibold tabular-nums")}
                  >
                    {hidden(si, i) ? fmt(gv) : fmt(real)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
      );
    });
  } else {
    const path = (pts: [number, number][]) => pts.map(([px, py], k) => `${k ? "L" : "M"}${px},${py}`).join(" ");
    const lastKnown = Math.max(0, from - 1);
    marks = (
      <g>
        {guessing ? (
          <>
            <rect x={(xAt(lastKnown) + xAt(from)) / 2} y={T} width={R - (xAt(lastKnown) + xAt(from)) / 2} height={B - T} className="fill-muted-foreground/[0.08]" />
            <text x={(xAt(lastKnown) + xAt(from)) / 2 + 6} y={T + 13} className={cn(NEUTRAL.mutedText, "text-[11px] font-semibold uppercase tracking-wide")}>Your guess</text>
          </>
        ) : null}
        {focus !== null ? <line x1={xAt(focus)} x2={xAt(focus)} y1={T} y2={B} strokeWidth={1} className="stroke-muted-foreground/60" /> : null}
        {series.map((s, si) => {
          const shownIdx = s.values.map((_, i) => i).filter((i) => !hidden(si, i));
          const isG = guessing && si === gi;
          return (
            <g key={s.id}>
              <path
                d={path(shownIdx.map((i) => [xAt(i), y(s.values[i])]))}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                className={cn(SERIES[si].stroke, isG && state.revealed && fade)}
              />
              {shownIdx.map((i) => (
                <circle key={i} cx={xAt(i)} cy={y(s.values[i])} r={focus === i ? 6 : 4.5} strokeWidth={1.5} className={cn(SERIES[si].fill, "stroke-card")} />
              ))}
            </g>
          );
        })}
        {guessing ? (
          <g>
            {state.revealed
              ? state.values.map((v, k) => {
                  const i = from + k;
                  const real = series[gi]?.values[i] ?? 0;
                  return <line key={`gap${i}`} x1={xAt(i)} x2={xAt(i)} y1={y(v)} y2={y(real)} strokeWidth={1.5} strokeDasharray="2 3" className="stroke-muted-foreground" />;
                })
              : null}
            <path
              d={path([[xAt(lastKnown), y(series[gi]?.values[lastKnown] ?? 0)], ...state.values.map((v, k): [number, number] => [xAt(from + k), y(v)])])}
              fill="none"
              strokeWidth={2}
              strokeDasharray="6 4"
              className={GUESS_STROKE}
            />
            {state.values.map((v, k) => {
              const i = from + k;
              const big = activeIndex === i || focus === i;
              return (
                <g key={`g${i}`}>
                  <circle cx={xAt(i)} cy={y(v)} r={big ? 7 : 5} strokeWidth={2} className={cn("fill-card", GUESS_STROKE)} />
                  {big ? (
                    <text x={xAt(i)} y={y(v) - 11} textAnchor="middle" className={cn(NEUTRAL.text, LABEL_HALO, "text-[11px] font-semibold tabular-nums")}>{fmt(v)}</text>
                  ) : null}
                </g>
              );
            })}
          </g>
        ) : null}
      </g>
    );
  }

  // A readout for the hovered or focused category, at the top of the plot.
  let readout = null;
  if (focus !== null && data.chart === "line") {
    const parts = series.map((s, si) => `${series.length > 1 ? `${s.label} ` : ""}${hidden(si, focus) ? `guess ${fmt(guessAt(focus))}` : fmt(s.values[focus])}`);
    const text = `${cats[focus]}: ${parts.join(", ")}`;
    const w = text.length * CHAR_W + 16;
    const x = Math.min(R - w, Math.max(L, xAt(focus) - w / 2));
    readout = (
      <g className="pointer-events-none">
        <rect x={x} y={T - 26} width={w} height={20} rx={10} strokeWidth={1} className={cn(NEUTRAL.surface, NEUTRAL.line)} />
        <text x={x + w / 2} y={T - 12} textAnchor="middle" className={cn(NEUTRAL.text, "text-[12px] font-semibold tabular-nums")}>{text}</text>
      </g>
    );
  }

  return (
    <g>
      {legend}
      {data.valueLabel ? (
        <text x={14} y={g.labelY + 12} className={cn(NEUTRAL.mutedText, "text-[12px] font-medium")}>{data.valueLabel}</text>
      ) : null}
      {grid}
      {marks}
      {xLabels}
      {readout}
    </g>
  );
}
