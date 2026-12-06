// Chart as a pure model: a pie, bar or line chart for research and finance
// lessons. In "view" mode it only shows the data. In "guess" mode the learner
// first sets their own guess (the pie's split, the hidden bars, or the hidden
// end of one line), then Reveal shows the real data next to the guess and how
// far off it was. No React here.
import { z } from "zod";

const id = z.string().min(1).max(32);
const label = z.string().min(1).max(28);

const chartBaseSchema = z
  .object({
    title: z.string().min(1),
    purpose: z.string().default(""),
    limits: z.string().min(1),
    chart: z.enum(["pie", "bar", "line"]),
    mode: z.enum(["view", "guess"]).default("view"),
    /** Put before a number, for example "$". */
    prefix: z.string().max(3).default(""),
    /** Put after a number, for example "%", "k" or " kg". */
    unit: z.string().max(6).default(""),
    /** What the y axis measures, shown above it ("Sales per month"). */
    valueLabel: z.string().max(40).optional(),
    /** Pie only: 2 to 6 slices. Values need not add to 100; the pie uses each one's share. */
    slices: z
      .array(z.object({ id, label, value: z.number().min(0) }).passthrough())
      .min(2)
      .max(6)
      .optional(),
    /** Bar and line: the x labels. Bar 2 to 8, line 3 to 24. */
    categories: z.array(z.string().min(1).max(16)).min(2).max(24).optional(),
    /** Bar and line: 1 to 3 series, one value per category. */
    series: z
      .array(z.object({ id, label, values: z.array(z.number().min(0)).max(24) }).passthrough())
      .min(1)
      .max(3)
      .optional(),
    /** Bar and line in guess mode: which series to hide, and from which category index on. */
    guess: z
      .object({ series: id.optional(), from: z.number().int().min(0).max(23) })
      .passthrough()
      .optional(),
    yMax: z.number().positive().optional(),
    /** Average miss that still counts as close. Pie: points. Bar and line: the data's unit. */
    tolerance: z.number().min(0).optional(),
    /** One line under the picture before the reveal. */
    hint: z.string().max(140).optional(),
    /** Shown after the reveal. */
    answerNote: z.string().max(240).optional(),
    /** Shown as small text under the picture. */
    source: z.string().max(90).optional(),
  })
  .passthrough();

type ChartBase = z.infer<typeof chartBaseSchema>;

/** Problems with the data in plain English. Empty when fine. */
export function checkChart(data: ChartBase): string[] {
  const problems: string[] = [];
  const unique = (ids: string[], what: string) => {
    const seen = new Set<string>();
    for (const x of ids) {
      if (seen.has(x)) problems.push(`${what} ${x}: duplicate id`);
      seen.add(x);
    }
  };
  if (data.chart === "pie") {
    const slices = data.slices ?? [];
    if (slices.length < 2 || slices.length > 6) problems.push(`${slices.length} slices, need 2 to 6`);
    unique(slices.map((s) => s.id), "slice");
    if (slices.length && slices.every((s) => s.value === 0)) problems.push("slices: all values are 0");
    if (data.series || data.categories) problems.push("a pie uses slices, not series or categories");
    if (data.guess) problems.push("a pie does not use guess: in guess mode the learner sets every slice");
    return problems;
  }
  const cats = data.categories ?? [];
  const series = data.series ?? [];
  const [lo, hi] = data.chart === "bar" ? [2, 8] : [3, 24];
  if (cats.length < lo || cats.length > hi) problems.push(`${cats.length} categories, need ${lo} to ${hi} for a ${data.chart} chart`);
  if (series.length < 1 || series.length > 3) problems.push(`${series.length} series, need 1 to 3`);
  if (data.slices) problems.push(`a ${data.chart} chart uses series and categories, not slices`);
  unique(series.map((s) => s.id), "series");
  for (const s of series) {
    if (s.values.length !== cats.length) problems.push(`series ${s.id}: ${s.values.length} values, need one per category (${cats.length})`);
  }
  const top = Math.max(0, ...series.flatMap((s) => s.values));
  if (data.yMax !== undefined && top > data.yMax) problems.push(`yMax ${data.yMax} is below the largest value ${top}`);
  if (data.mode === "guess") {
    if (!data.guess) problems.push(`guess mode needs guess: { series, from }`);
    else {
      const sid = data.guess.series ?? series[0]?.id;
      if (data.guess.series && !series.some((s) => s.id === data.guess!.series)) problems.push(`guess.series ${data.guess.series}: unknown series`);
      const minFrom = data.chart === "line" ? 1 : 0;
      if (data.guess.from < minFrom || data.guess.from > cats.length - 1)
        problems.push(`guess.from ${data.guess.from}: need ${minFrom} to ${Math.max(minFrom, cats.length - 1)}${data.chart === "line" ? " (a line needs one known point to start from)" : ""}`);
      const hidden = cats.length - data.guess.from;
      if (hidden > 12) problems.push(`guess.from leaves ${hidden} points to guess, at most 12`);
      if (!sid) problems.push("guess: no series to hide");
    }
  }
  return problems;
}

/** The schema for a ```canvas fence with `renderer: chart`. It also runs checkChart, so bad data never reaches the picture. */
export const chartDataSchema = chartBaseSchema.superRefine((data, ctx) => {
  for (const message of checkChart(data)) ctx.addIssue({ code: "custom", message });
});

export type ChartData = z.infer<typeof chartDataSchema>;

// ---------- numbers ----------

/** Split values into whole percents that add to exactly 100 (largest remainder). */
export function pieShares(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rest: r - Math.floor(r) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}

/** A round step near `rough`: 1, 2 or 5 times a power of ten. */
export function niceStep(rough: number): number {
  if (!(rough > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(rough));
  const f = rough / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/** The y axis: top value, grid step and tick values from 0. Uses yMax when given. */
export function niceScale(maxValue: number, yMax?: number): { max: number; step: number; ticks: number[] } {
  let max: number;
  let step: number;
  if (yMax !== undefined && yMax > 0) {
    max = yMax;
    step = niceStep(yMax / 4);
  } else {
    step = niceStep(Math.max(maxValue, 1e-9) / 4);
    max = Math.max(step, Math.ceil((maxValue * 1.05) / step) * step);
  }
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 1e-6; v += step) ticks.push(roundTo(v, step));
  return { max, step, ticks };
}

/** The slider step for a guess on an axis this tall: about a hundredth of it, rounded. */
export function guessStep(max: number): number {
  return niceStep(max / 100);
}

function decimalsOf(step: number): number {
  return step >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(step) - 1e-9));
}

/** Round to a multiple of step, without float noise. */
export function roundTo(value: number, step: number): number {
  return Number((Math.round(value / step) * step).toFixed(decimalsOf(step)));
}

/** "$1,200k", "45%", "3.5 kg". */
export function formatValue(value: number, prefix = "", unit = ""): string {
  const n = Number(value.toFixed(2)).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return `${prefix}${n}${unit}`;
}

// ---------- guess state ----------

export type GuessTarget = {
  /** Category or slice label. */
  label: string;
  /** Category index (bar and line) or slice index (pie). */
  index: number;
  /** The true value: a share in percent for a pie, the data value otherwise. */
  real: number;
};

/** The series the learner guesses, for bar and line. */
export function guessSeriesIndex(data: ChartData): number {
  const series = data.series ?? [];
  const i = series.findIndex((s) => s.id === data.guess?.series);
  return i < 0 ? 0 : i;
}

/** The things the learner sets in guess mode, in order. Empty in view mode. */
export function guessTargets(data: ChartData): GuessTarget[] {
  if (data.mode !== "guess") return [];
  if (data.chart === "pie") {
    const slices = data.slices ?? [];
    const shares = pieShares(slices.map((s) => s.value));
    return slices.map((s, i) => ({ label: s.label, index: i, real: shares[i] }));
  }
  const cats = data.categories ?? [];
  const s = (data.series ?? [])[guessSeriesIndex(data)];
  const from = data.guess?.from ?? cats.length;
  if (!s) return [];
  return cats.slice(from).map((c, k) => ({ label: c, index: from + k, real: s.values[from + k] }));
}

/** The range a guess can take: 0 to the axis top for bar and line, 0 to 100 for a pie. */
export function guessRange(data: ChartData): { min: number; max: number; step: number } {
  if (data.chart === "pie") return { min: 0, max: 100, step: 1 };
  const scale = chartScale(data);
  return { min: 0, max: scale.max, step: guessStep(scale.max) };
}

/** The y axis for a bar or line chart. */
export function chartScale(data: ChartData) {
  const top = Math.max(0, ...(data.series ?? []).flatMap((s) => s.values));
  return niceScale(top, data.yMax);
}

export type GuessState = { values: number[]; revealed: boolean };

/** Starting guesses. Pie: an even split that adds to 100. Bar and line: the last known value, or half the axis. */
export function startGuess(data: ChartData): GuessState {
  const targets = guessTargets(data);
  if (data.chart === "pie") {
    const n = targets.length;
    const base = Math.floor(100 / Math.max(1, n));
    return { values: targets.map((_, i) => base + (i < 100 - base * n ? 1 : 0)), revealed: false };
  }
  const range = guessRange(data);
  const from = data.guess?.from ?? 0;
  const s = (data.series ?? [])[guessSeriesIndex(data)];
  const seed = from > 0 && s ? s.values[from - 1] : range.max / 2;
  return { values: targets.map(() => roundTo(seed, range.step)), revealed: false };
}

/** Set guess k, clamped to the range and rounded to its step. Ignored after the reveal. */
export function setGuess(state: GuessState, data: ChartData, k: number, value: number): GuessState {
  if (state.revealed || k < 0 || k >= state.values.length || !Number.isFinite(value)) return state;
  const r = guessRange(data);
  const v = roundTo(Math.min(r.max, Math.max(r.min, value)), r.step);
  if (v === state.values[k]) return state;
  const values = state.values.slice();
  values[k] = v;
  return { ...state, values };
}

export function guessTotal(state: GuessState): number {
  return Number(state.values.reduce((a, b) => a + b, 0).toFixed(6));
}

/** A pie guess must add to 100 before the reveal; bar and line guesses can always be revealed. */
export function canReveal(data: ChartData, state: GuessState): boolean {
  if (state.revealed) return false;
  return data.chart !== "pie" || guessTotal(state) === 100;
}

export function revealGuess(data: ChartData, state: GuessState): GuessState {
  return canReveal(data, state) ? { ...state, revealed: true } : state;
}

/** The default tolerance: 5 points for a pie, a tenth of the axis otherwise. */
export function chartTolerance(data: ChartData): number {
  if (data.tolerance !== undefined) return data.tolerance;
  return data.chart === "pie" ? 5 : chartScale(data).max / 10;
}

export type GuessScore = {
  /** Guess minus real, per target. */
  offs: number[];
  /** Mean of the absolute misses. */
  mean: number;
  close: boolean;
};

export function scoreGuess(data: ChartData, values: number[]): GuessScore {
  const targets = guessTargets(data);
  const offs = targets.map((t, i) => Number(((values[i] ?? 0) - t.real).toFixed(6)));
  const mean = offs.length ? offs.reduce((a, b) => a + Math.abs(b), 0) / offs.length : 0;
  const rounded = Number(mean.toFixed(decimalsOf(guessRange(data).step) + 1));
  return { offs, mean: rounded, close: rounded <= chartTolerance(data) };
}

/** How big a miss is, in words: "6 points" for a pie, "$8k" otherwise. */
export function missText(data: ChartData, amount: number): string {
  const a = Math.abs(amount);
  if (data.chart === "pie") return `${formatValue(a)} ${a === 1 ? "point" : "points"}`;
  return formatValue(a, data.prefix, data.unit);
}

/** The banner after the reveal: "Close: off by 6 points on average". */
export function verdictText(data: ChartData, score: GuessScore): string {
  if (score.mean === 0) return "Exact: your guess matches the data";
  const avg = score.offs.length > 1 ? " on average" : "";
  return `${score.close ? "Close" : "Not quite"}: off by ${missText(data, score.mean)}${avg}`;
}

// ---------- layout ----------

/** Rough advance of one character of 12px text. */
export const CHAR_W = 6.6;

export type LegendItem = { label: string; key: string };

/** Lay out legend items in rows that fit `width`, starting at `x`. Each item is a 16px swatch, a gap and its label. */
export function legendLayout(items: LegendItem[], x: number, width: number): { key: string; label: string; x: number; row: number }[] {
  const out: { key: string; label: string; x: number; row: number }[] = [];
  let cx = x;
  let row = 0;
  for (const item of items) {
    const w = 22 + item.label.length * CHAR_W + 14;
    if (cx > x && cx + w > x + width) {
      row += 1;
      cx = x;
    }
    out.push({ ...item, x: cx, row });
    cx += w;
  }
  return out;
}

/** Show every n-th x label so labels do not overlap on a plot this wide. */
export function xLabelEvery(categories: string[], plotW: number): number {
  if (categories.length <= 1) return 1;
  const longest = Math.max(...categories.map((c) => c.length));
  const need = longest * 6.2 + 8;
  const room = plotW / categories.length;
  return Math.max(1, Math.ceil(need / room));
}

/** The value at a y position on the plot, clamped and rounded to the step. */
export function valueAtY(y: number, top: number, bottom: number, max: number, step: number): number {
  const f = (bottom - y) / (bottom - top);
  return roundTo(Math.min(max, Math.max(0, f * max)), step);
}
