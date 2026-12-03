import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  canReveal,
  chartDataSchema,
  checkChart,
  formatValue,
  guessRange,
  guessTargets,
  legendLayout,
  niceScale,
  niceStep,
  pieShares,
  revealGuess,
  roundTo,
  scoreGuess,
  setGuess,
  startGuess,
  valueAtY,
  verdictText,
  xLabelEvery,
  type ChartData,
} from "@buildment/learning-ui/canvas/models/chart";
import { Chart } from "@buildment/learning-ui/canvas/primitives/chart";

const base = { title: "A chart", limits: "Made-up numbers." };

const pie = (extra: Record<string, unknown> = {}): ChartData =>
  chartDataSchema.parse({
    ...base,
    chart: "pie",
    slices: [
      { id: "needs", label: "Needs", value: 50 },
      { id: "wants", label: "Wants", value: 30 },
      { id: "save", label: "Savings", value: 20 },
    ],
    ...extra,
  });

const bar = (extra: Record<string, unknown> = {}): ChartData =>
  chartDataSchema.parse({
    ...base,
    chart: "bar",
    unit: "%",
    categories: ["Labs", "Videos", "Reading", "Quizzes"],
    series: [{ id: "share", label: "Share", values: [41, 24, 15, 13] }],
    ...extra,
  });

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"];
const line = (extra: Record<string, unknown> = {}): ChartData =>
  chartDataSchema.parse({
    ...base,
    chart: "line",
    prefix: "$",
    unit: "k",
    categories: months,
    series: [
      { id: "online", label: "Online", values: [42, 45, 51, 48, 56, 61, 64, 70] },
      { id: "store", label: "In store", values: [58, 55, 57, 60, 59, 62, 60, 58] },
    ],
    ...extra,
  });

describe("chart schema", () => {
  it("parses good data and fills defaults", () => {
    const d = pie();
    expect(d.mode).toBe("view");
    expect(d.purpose).toBe("");
    expect(d.prefix).toBe("");
    expect(bar().chart).toBe("bar");
    expect(line({ mode: "guess", guess: { series: "online", from: 5 } }).guess?.from).toBe(5);
  });

  it("keeps unknown keys (passthrough)", () => {
    expect((pie({ layout: "wide" }) as Record<string, unknown>).layout).toBe("wide");
  });

  it("rejects bad shapes and bad cross-field data", () => {
    expect(chartDataSchema.safeParse({ ...base, chart: "donut" }).success).toBe(false);
    expect(chartDataSchema.safeParse({ ...base, chart: "pie", slices: [{ id: "a", label: "A", value: 1 }] }).success).toBe(false);
    expect(chartDataSchema.safeParse({ ...base, limits: "", chart: "pie" }).success).toBe(false);
    const mismatch = chartDataSchema.safeParse({ ...base, chart: "bar", categories: ["A", "B"], series: [{ id: "s", label: "S", values: [1] }] });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) expect(mismatch.error.issues.map((i) => i.message).join("\n")).toContain("series s: 1 values, need one per category (2)");
  });
});

describe("checkChart", () => {
  it("is empty for good data", () => {
    expect(checkChart(pie())).toEqual([]);
    expect(checkChart(bar({ mode: "guess", guess: { from: 2 } }))).toEqual([]);
    expect(checkChart(line({ mode: "guess", guess: { series: "store", from: 4 } }))).toEqual([]);
  });

  it("flags duplicate ids, unknown series, missing guess and bad ranges", () => {
    const d = line();
    const problems = checkChart({
      ...d,
      mode: "guess",
      series: [d.series![0], { ...d.series![1], id: "online" }],
      guess: { series: "nope", from: 0 },
      yMax: 50,
    }).join("\n");
    expect(problems).toContain("series online: duplicate id");
    expect(problems).toContain("guess.series nope: unknown series");
    expect(problems).toContain("guess.from 0: need 1 to 7");
    expect(problems).toContain("yMax 50 is below the largest value 70");
    expect(checkChart({ ...d, mode: "guess", guess: undefined })).toContain("guess mode needs guess: { series, from }");
  });

  it("flags counts and mixed shapes", () => {
    const p = pie();
    expect(checkChart({ ...p, slices: [...p.slices!, { id: "needs", label: "Again", value: 1 }] })).toContain("slice needs: duplicate id");
    expect(checkChart({ ...p, categories: ["A", "B"] })).toContain("a pie uses slices, not series or categories");
    const b = bar();
    const nine = Array.from({ length: 9 }, (_, i) => `C${i}`);
    expect(checkChart({ ...b, categories: nine, series: [{ id: "s", label: "S", values: nine.map(() => 1) }] })).toContain("9 categories, need 2 to 8 for a bar chart");
    const many = Array.from({ length: 20 }, (_, i) => `M${i}`);
    expect(checkChart({ ...line(), categories: many, series: [{ id: "s", label: "S", values: many.map(() => 1) }], mode: "guess", guess: { from: 2 } })).toContain(
      "guess.from leaves 18 points to guess, at most 12",
    );
  });
});

describe("chart numbers", () => {
  it("splits pie values into whole percents that add to 100", () => {
    expect(pieShares([50, 30, 20])).toEqual([50, 30, 20]);
    expect(pieShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(pieShares([3, 1]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(pieShares([0, 0])).toEqual([0, 0]);
  });

  it("picks round steps and scales", () => {
    expect(niceStep(17)).toBe(20);
    expect(niceStep(0.03)).toBe(0.05);
    expect(niceScale(70)).toEqual({ max: 80, step: 20, ticks: [0, 20, 40, 60, 80] });
    expect(niceScale(70, 120).ticks).toEqual([0, 50, 100]);
    expect(roundTo(0.1 + 0.2, 0.01)).toBe(0.3);
    expect(valueAtY(50, 0, 100, 80, 1)).toBe(40);
    expect(valueAtY(-20, 0, 100, 80, 1)).toBe(80);
  });

  it("formats values and lays out legends and labels", () => {
    expect(formatValue(1200, "$", "k")).toBe("$1,200k");
    expect(formatValue(3.456, "", " kg")).toBe("3.46 kg");
    const rows = legendLayout(
      [
        { label: "A long series name", key: "a" },
        { label: "Another long name here", key: "b" },
        { label: "Third", key: "c" },
      ],
      0,
      260,
    );
    expect(rows.map((r) => r.row)).toEqual([0, 1, 1]);
    expect(xLabelEvery(months, 360)).toBe(1);
    expect(xLabelEvery(Array.from({ length: 24 }, (_, i) => `Week ${i}`), 360)).toBeGreaterThan(1);
  });
});

describe("chart guessing", () => {
  it("has no targets in view mode", () => {
    expect(guessTargets(bar())).toEqual([]);
  });

  it("pie: starts even, reveals only at 100, scores in points", () => {
    const d = pie({ mode: "guess" });
    let s = startGuess(d);
    expect(s.values).toEqual([34, 33, 33]);
    expect(canReveal(d, s)).toBe(true);
    s = setGuess(s, d, 0, 40);
    expect(canReveal(d, s)).toBe(false);
    expect(revealGuess(d, s)).toBe(s);
    s = setGuess(setGuess(s, d, 1, 30), d, 2, 30);
    s = revealGuess(d, s);
    expect(s.revealed).toBe(true);
    expect(setGuess(s, d, 0, 10)).toBe(s);
    const score = scoreGuess(d, s.values);
    expect(score.offs).toEqual([-10, 0, 10]);
    expect(score.mean).toBe(6.7);
    expect(score.close).toBe(false);
    expect(verdictText(d, score)).toBe("Not quite: off by 6.7 points on average");
    expect(verdictText(d, scoreGuess(d, [50, 30, 20]))).toBe("Exact: your guess matches the data");
  });

  it("bar: hides from the index on, seeds from the last known value, clamps and rounds", () => {
    const d = bar({ mode: "guess", guess: { from: 2 }, tolerance: 3 });
    expect(guessTargets(d).map((t) => [t.label, t.real])).toEqual([
      ["Reading", 15],
      ["Quizzes", 13],
    ]);
    expect(guessRange(d)).toEqual({ min: 0, max: 60, step: 1 });
    let s = startGuess(d);
    expect(s.values).toEqual([24, 24]);
    s = setGuess(s, d, 0, 999);
    expect(s.values[0]).toBe(60);
    s = setGuess(s, d, 0, 16.4);
    expect(s.values[0]).toBe(16);
    s = setGuess(s, d, 1, 12);
    const score = scoreGuess(d, s.values);
    expect(score.close).toBe(true);
    expect(verdictText(d, score)).toBe("Close: off by 1% on average");
  });

  it("line: guesses the chosen series", () => {
    const d = line({ mode: "guess", guess: { series: "online", from: 6 } });
    expect(guessTargets(d).map((t) => t.real)).toEqual([64, 70]);
    expect(startGuess(d).values).toEqual([61, 61]);
    expect(verdictText(d, scoreGuess(d, [60, 60]))).toBe("Close: off by $7k on average");
  });
});

describe("chart canvas", () => {
  const html = (d: ChartData) => renderToString(createElement(Chart, d)).replaceAll("<!-- -->", "");

  it("renders a view pie with its legend and no buttons", () => {
    const out = html(pie());
    expect(out).toContain("<svg");
    expect(out).toContain("Needs");
    expect(out).toContain("50%");
    expect(out).toContain("What this picture leaves out");
    expect(out).not.toContain("Reveal");
  });

  it("renders a guess bar chart with sliders, steppers and Reveal", () => {
    const out = html(bar({ mode: "guess", guess: { from: 2 }, source: "Survey of 1,000 learners" }));
    expect(out).toContain("Guess the hidden values, then reveal");
    expect(out.match(/type="range"/g)?.length).toBe(2);
    expect(out).toContain("Reveal");
    expect(out).toContain("Source: Survey of 1,000 learners");
    expect(out).toContain("hidden until you reveal");
    expect(out).toContain('aria-live="polite"');
  });

  it("renders a line chart with a legend for two series", () => {
    const out = html(line({ valueLabel: "Sales per month" }));
    expect(out).toContain("Online");
    expect(out).toContain("In store");
    expect(out).toContain("Sales per month");
    expect(out).toContain("$70k");
  });
});
