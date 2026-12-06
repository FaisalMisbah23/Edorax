import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  checkLogExplorer,
  filterLines,
  gradePicks,
  highlightPieces,
  levelCounts,
  logExplorerDataSchema,
  logSources,
  openFilter,
  presentLevels,
  toggleLevel,
  togglePick,
  type LogExplorerData,
} from "@buildment/learning-ui/canvas/models/log-explorer";
import { LogExplorer } from "@buildment/learning-ui/canvas/primitives/log-explorer";

const raw = {
  title: "Find the first failure",
  limits: "A real log has thousands of lines and many services.",
  lines: [
    { id: "l1", time: "14:09:30", level: "info", source: "web", text: "GET /products 200 38ms" },
    { id: "l2", time: "14:09:41", level: "info", source: "deploy", text: "checkout v2.3 rolled out" },
    { id: "l3", time: "14:09:50", level: "warn", source: "checkout", text: "db pool: 18 of 20 connections in use" },
    { id: "l4", time: "14:09:58", level: "error", source: "checkout", text: "db pool exhausted: 20 of 20 connections in use" },
    { id: "l5", time: "14:10:02", level: "error", source: "web", text: "POST /checkout 500 5012ms" },
    { id: "l6", time: "14:10:03", level: "debug", source: "web", text: "retry POST /Checkout" },
  ],
  question: { prompt: "Which line shows the real cause?", answer: ["l4"], why: "The pool ran out first. Every 500 after it is a symptom." },
};
const data: LogExplorerData = logExplorerDataSchema.parse(raw);

describe("log explorer schema", () => {
  it("parses good data, keeps extra keys and fills purpose", () => {
    const parsed = logExplorerDataSchema.parse({ ...raw, extra: 1 });
    expect(parsed.purpose).toBe("");
    expect((parsed as Record<string, unknown>).extra).toBe(1);
  });

  it("rejects bad data", () => {
    expect(logExplorerDataSchema.safeParse({ ...raw, lines: raw.lines.slice(0, 2) }).success).toBe(false);
    expect(logExplorerDataSchema.safeParse({ ...raw, lines: [{ ...raw.lines[0], level: "fatal" }, ...raw.lines.slice(1)] }).success).toBe(false);
    expect(logExplorerDataSchema.safeParse({ ...raw, question: { ...raw.question, answer: [] } }).success).toBe(false);
    expect(logExplorerDataSchema.safeParse({ ...raw, question: { ...raw.question, answer: ["l1", "l2", "l3", "l4"] } }).success).toBe(false);
    expect(logExplorerDataSchema.safeParse({ ...raw, limits: "" }).success).toBe(false);
  });
});

describe("checkLogExplorer", () => {
  it("accepts good data", () => {
    expect(checkLogExplorer(data)).toEqual([]);
  });

  it("flags duplicate ids, unknown and repeated answers", () => {
    const bad: LogExplorerData = {
      ...data,
      lines: [...data.lines, { ...data.lines[0] }],
      question: { ...data.question, answer: ["l9", "l4", "l4"] },
    };
    const problems = checkLogExplorer(bad).join("\n");
    expect(problems).toContain("line l1: duplicate id");
    expect(problems).toContain("answer l9: no line has this id");
    expect(problems).toContain("answer l4: listed twice");
  });
});

describe("log explorer filters", () => {
  it("counts levels and lists sources in order", () => {
    expect(levelCounts(data.lines)).toEqual({ error: 2, warn: 1, info: 2, debug: 1 });
    expect(presentLevels(data.lines.filter((l) => l.level !== "debug"))).toEqual(["error", "warn", "info"]);
    expect(logSources(data.lines)).toEqual(["web", "deploy", "checkout"]);
  });

  it("shows everything with the open filter", () => {
    expect(filterLines(data.lines, openFilter())).toHaveLength(6);
  });

  it("filters by level, source and case-insensitive search", () => {
    const errorsOnly = { ...openFilter(), levels: ["error" as const] };
    expect(filterLines(data.lines, errorsOnly).map((l) => l.id)).toEqual(["l4", "l5"]);
    expect(filterLines(data.lines, { ...openFilter(), source: "checkout" }).map((l) => l.id)).toEqual(["l3", "l4"]);
    expect(filterLines(data.lines, { ...openFilter(), query: "  CHECKOUT " }).map((l) => l.id)).toEqual(["l2", "l3", "l4", "l5", "l6"]);
    expect(filterLines(data.lines, { ...errorsOnly, source: "web", query: "500" }).map((l) => l.id)).toEqual(["l5"]);
    expect(filterLines(data.lines, { ...openFilter(), query: "nothing like this" })).toEqual([]);
  });

  it("toggles a level off and back on, keeping the fixed order", () => {
    const off = toggleLevel(openFilter(), "warn");
    expect(off.levels).toEqual(["error", "info", "debug"]);
    expect(toggleLevel(off, "warn").levels).toEqual(["error", "warn", "info", "debug"]);
  });

  it("highlights every match without losing text", () => {
    const pieces = highlightPieces("POST /checkout then checkout", "Checkout");
    expect(pieces.filter((p) => p.match).map((p) => p.text)).toEqual(["checkout", "checkout"]);
    expect(pieces.map((p) => p.text).join("")).toBe("POST /checkout then checkout");
    expect(highlightPieces("abc", " ")).toEqual([{ text: "abc", match: false }]);
  });
});

describe("log explorer picks", () => {
  it("toggles picks and drops the oldest when full", () => {
    expect(togglePick([], "a", 1)).toEqual(["a"]);
    expect(togglePick(["a"], "b", 1)).toEqual(["b"]);
    expect(togglePick(["a"], "a", 1)).toEqual([]);
    expect(togglePick(["a", "b"], "c", 2)).toEqual(["b", "c"]);
  });

  it("grades right, wrong and missed lines", () => {
    expect(gradePicks(["l4"], ["l4"])).toEqual({ right: ["l4"], wrong: [], missed: [], allRight: true });
    expect(gradePicks(["l5", "l3"], ["l3", "l4"])).toEqual({ right: ["l3"], wrong: ["l5"], missed: ["l4"], allRight: false });
  });
});

describe("log explorer canvas", () => {
  it("server-renders the question, chips with counts, lines and controls", () => {
    const html = renderToString(createElement(LogExplorer, data)).replaceAll("<!-- -->", "");
    expect(html).toContain("Which line shows the real cause?");
    expect(html).toContain("db pool exhausted");
    expect(html).toContain("ERROR");
    expect(html).toContain("Showing 6 of 6 lines");
    expect(html).toContain("All sources");
    expect(html).toContain("Check");
    expect(html).toContain("Show answer");
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("What this picture leaves out");
    expect(html).not.toContain(data.question.why);
  });
});
