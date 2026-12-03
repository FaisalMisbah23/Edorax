import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  bestLabels,
  bestZone,
  checkScalePicker,
  choosePoint,
  explorePoint,
  fitsSituation,
  isScaleDone,
  nextSituation,
  parseMarks,
  plainText,
  scalePickerDataSchema,
  scaleTally,
  startScale,
  towardEnd,
  type ScalePickerData,
} from "@buildment/learning-ui/canvas/models/scale-picker";
import { ScalePicker } from "@buildment/learning-ui/canvas/primitives/scale-picker";

const raw = {
  title: "Workout intensity",
  limits: "General guidance for healthy adults, not medical advice.",
  ends: ["Easier", "Harder"],
  frame: "Today's workout",
  keys: { good: "Right for today", weak: "Too little", bad: "Risk of injury" },
  points: [
    { label: "Very light", text: "[[weak:20 minute walk.]] You could sing.", result: "Good for recovery only.", mood: "weak" },
    { label: "Easy", text: "[[good:30 minute easy jog.]]\nYou can talk.", result: "Builds a base without strain.", mood: "good" },
    { label: "Hard", text: "[[good:6 x 3 minutes fast.]]", result: "Big gains when rested.", mood: "good" },
    { label: "All-out", text: "[[bad:Go as hard as you can.]]", result: "Easy to get hurt.", mood: "bad" },
  ],
  situations: [
    { label: "Coming back", prompt: "First week back after 3 months. How hard?", best: [1], why: "Joints come back slower than lungs." },
    { prompt: "Planned hard day, slept well. How hard?", best: [2], why: "Rested hard days give the most benefit." },
    { prompt: "Slept 4 hours, legs sore. How hard?", best: [0, 1], why: "Your body is still recovering." },
  ],
};
const data: ScalePickerData = scalePickerDataSchema.parse(raw);
const { points, situations, ends } = data;

describe("scale picker schema", () => {
  it("parses good data and fills defaults", () => {
    expect(data.purpose).toBe("");
    expect(data.code).toBe(false);
    expect(data.points).toHaveLength(4);
  });

  it("keeps unknown fields (passthrough)", () => {
    const parsed = scalePickerDataSchema.parse({ ...raw, layout: "wide" }) as Record<string, unknown>;
    expect(parsed.layout).toBe("wide");
  });

  it("rejects bad data", () => {
    expect(scalePickerDataSchema.safeParse({ ...raw, points: raw.points.slice(0, 2) }).success).toBe(false);
    expect(scalePickerDataSchema.safeParse({ ...raw, ends: ["One"] }).success).toBe(false);
    expect(scalePickerDataSchema.safeParse({ ...raw, situations: [] }).success).toBe(false);
    expect(scalePickerDataSchema.safeParse({ ...raw, points: [{ ...raw.points[0], mood: "ok" }, ...raw.points.slice(1)] }).success).toBe(false);
    expect(scalePickerDataSchema.safeParse({ ...raw, limits: "" }).success).toBe(false);
  });
});

describe("marks", () => {
  it("splits text into plain and marked pieces", () => {
    expect(parseMarks("A [[good:clear ask]] and [[bad:blame]].")).toEqual([
      { text: "A ", mark: null },
      { text: "clear ask", mark: "good" },
      { text: " and ", mark: null },
      { text: "blame", mark: "bad" },
      { text: ".", mark: null },
    ]);
    expect(parseMarks("[[great:x]]")).toEqual([{ text: "[[great:x]]", mark: null }]);
    expect(plainText("[[weak:20 minute walk.]]\nYou could sing.")).toBe("20 minute walk. You could sing.");
  });
});

describe("scale picker model", () => {
  it("explores points inside the range", () => {
    const s = startScale();
    expect(explorePoint(s, 2, 4).point).toBe(2);
    expect(explorePoint(s, 9, 4).point).toBe(3);
    expect(explorePoint(s, -1, 4)).toBe(s);
  });

  it("chooses once per situation and counts first picks that fit", () => {
    let s = choosePoint(explorePoint(startScale(), 1, 4), situations);
    expect(s.chosen).toBe(1);
    expect(choosePoint(explorePoint(s, 3, 4), situations).picks).toEqual([1]);
    s = nextSituation(s, situations);
    expect(s).toMatchObject({ situation: 1, chosen: null, point: 0 });
    s = nextSituation(choosePoint(explorePoint(s, 3, 4), situations), situations);
    s = nextSituation(choosePoint(s, situations), situations);
    expect(isScaleDone(s, situations)).toBe(true);
    expect(s.picks).toEqual([1, 3, 0]);
    expect(scaleTally(s, situations)).toBe(2);
    expect(choosePoint(s, situations)).toBe(s);
  });

  it("does not move on before a choice", () => {
    const s = startScale();
    expect(nextSituation(s, situations)).toBe(s);
  });

  it("finds the best zone, the end to move toward and the best labels", () => {
    expect(fitsSituation(situations[2], 0)).toBe(true);
    expect(bestZone(situations[2])).toEqual({ lo: 0, hi: 1 });
    expect(towardEnd(situations[1], 0, ends)).toBe("Harder");
    expect(towardEnd(situations[0], 3, ends)).toBe("Easier");
    expect(towardEnd(situations[0], 1, ends)).toBeNull();
    expect(towardEnd({ prompt: "p", why: "w", best: [0, 3] }, 1, ends)).toBeNull();
    expect(bestLabels(situations[2], points)).toBe("Very light or Easy");
    expect(bestLabels({ prompt: "p", why: "w", best: [2, 0, 1] }, points)).toBe("Very light, Easy or Hard");
  });
});

describe("checkScalePicker", () => {
  it("accepts good data", () => {
    expect(checkScalePicker(data)).toEqual([]);
  });

  it("flags bad best indexes, broken marks, duplicate labels and long text", () => {
    const problems = checkScalePicker({
      ...data,
      points: [{ ...points[0], text: "[[great:wow]]" }, { ...points[1], label: "Very light" }, points[2], { ...points[3], result: "x".repeat(200) }],
      situations: [{ ...situations[0], best: [4, 1, 1] }, { ...situations[1], best: [0, 1, 2, 3] }],
    }).join("\n");
    expect(problems).toContain("situation 1: best point 4 does not exist (points are 0 to 3)");
    expect(problems).toContain("situation 1: best lists a point twice");
    expect(problems).toContain("situation 2: every point is best");
    expect(problems).toContain("point 1 text: a mark is broken");
    expect(problems).toContain('point 2: label "Very light" is used twice');
    expect(problems).toContain("point 4 result: 200 characters, at most 160");
  });

  it("flags counts out of range", () => {
    const problems = checkScalePicker({ ...data, points: points.slice(0, 2), situations: [] }).join("\n");
    expect(problems).toContain("2 points, need 3 to 7");
    expect(problems).toContain("0 situations, need 1 to 6");
  });
});

describe("scale picker canvas", () => {
  it("server-renders the first situation, the scale, the example and the choose button", () => {
    const html = renderToString(createElement(ScalePicker, data)).replaceAll("<!-- -->", "");
    expect(html).toContain("Situation 1 of 3");
    expect(html).toContain("First week back after 3 months");
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/role="radio"/g)?.length).toBe(4);
    expect(html).toContain("20 minute walk.");
    expect(html).toContain("<mark");
    expect(html).toContain("Choose &quot;Very light&quot;");
    expect(html).toContain("Right for today");
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("What this picture leaves out");
    expect(html).not.toContain("Good fit");
  });
});
