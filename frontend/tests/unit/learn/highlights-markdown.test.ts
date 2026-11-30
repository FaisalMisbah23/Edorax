import { describe, expect, it } from "vitest";
import {
  highlightsToMarkdown,
  notebookToMarkdown,
  sortNotebookRows,
  type TimelineRow,
} from "@buildment/learning-ui/components/learn/highlights-library-view";
import type { NotebookSolvedItem, UserHighlightView } from "@buildment/learning-ui/components/learn/highlight-types";

const row = (over: Partial<UserHighlightView>): UserHighlightView => ({
  id: "1",
  color: "YELLOW",
  quote: "a quote",
  prefix: null,
  suffix: null,
  occurrence: 0,
  note: null,
  chapterId: "c1",
  chapterTitle: "Chapter one",
  chapterSlug: "chapter-one",
  courseSlug: "course",
  courseTitle: "Course",
  ...over,
});

describe("highlightsToMarkdown", () => {
  it("groups by course and chapter and puts each note under its quote", () => {
    const text = highlightsToMarkdown([
      row({ id: "1", quote: "first", note: "My note" }),
      row({ id: "2", quote: "second" }),
      row({ id: "3", quote: "other", chapterId: "c2", chapterTitle: "Chapter two" }),
    ]);
    expect(text).toBe(
      [
        "# My highlights and notes",
        "",
        "## Course",
        "",
        "### Chapter one",
        "",
        "> first",
        "",
        "**Note:** My note",
        "",
        "> second",
        "",
        "### Chapter two",
        "",
        "> other",
        "",
      ].join("\n"),
    );
  });

  it("keeps multi-line quotes and notes inside the quote block", () => {
    const text = highlightsToMarkdown([row({ quote: "line one\nline two", note: "note one\nnote two" })]);
    expect(text).toContain("> line one\n> line two");
    expect(text).toContain("**Note:** note one\n> note two");
  });
});

describe("notebookToMarkdown", () => {
  it("exports highlights alongside code fences, written answers with feedback, and shell labs", () => {
    const solved: NotebookSolvedItem[] = [
      {
        id: "resp:c1",
        kind: "code",
        title: "Code exercise",
        prompt: "Double the input",
        answer: "module.exports = (x) => x * 2;",
        url: null,
        language: "javascript",
        filename: "double.js",
        statusLabel: "Passed",
        statusTone: "ok",
        feedback: null,
        chapterId: "c1",
        chapterTitle: "Chapter one",
        chapterSlug: "chapter-one",
        courseSlug: "course",
        courseTitle: "Course",
        updatedAt: "2026-11-30T10:00:00.000Z",
      },
      {
        id: "resp:o1",
        kind: "open_question",
        title: "Open question",
        prompt: "Why use an index?",
        answer: "To speed up lookups.",
        url: null,
        statusLabel: "Approved",
        statusTone: "ok",
        feedback: "Well explained.",
        chapterId: "c1",
        chapterTitle: "Chapter one",
        chapterSlug: "chapter-one",
        courseSlug: "course",
        courseTitle: "Course",
        updatedAt: "2026-11-30T10:05:00.000Z",
      },
      {
        id: "lab:perm",
        kind: "shell_lab",
        title: "Fix permissions",
        prompt: "Repair script mode.",
        answer: "Make run.sh executable",
        steps: ["Make run.sh executable"],
        url: null,
        statusLabel: "1/2 steps",
        statusTone: "neutral",
        feedback: null,
        chapterId: null,
        chapterTitle: null,
        chapterSlug: null,
        courseSlug: "__shell-labs__",
        courseTitle: "Shell Labs",
        labSlug: "perm",
        updatedAt: "2026-11-30T11:00:00.000Z",
      },
    ];

    const md = notebookToMarkdown([row({ quote: "Indexes trade write speed for read speed." })], solved);
    expect(md).toContain("> Indexes trade write speed for read speed.");
    expect(md).toContain("#### Code exercise (Passed)\n\nDouble the input\n\n```javascript\nmodule.exports = (x) => x * 2;\n```");
    expect(md).toContain("#### Open question (Approved)\n\nWhy use an index?\n\nTo speed up lookups.\n\n**Feedback:** Well explained.");
    expect(md).toContain("### Fix permissions (1/2 steps)\n\nRepair script mode.\n\n- Make run.sh executable");
  });
});

describe("sortNotebookRows", () => {
  const solvedRow = (over: Partial<NotebookSolvedItem>): TimelineRow => {
    const item: NotebookSolvedItem = {
      id: "s-default",
      kind: "code",
      title: "Solved",
      prompt: null,
      answer: "ans",
      url: null,
      statusLabel: "Passed",
      statusTone: "ok",
      feedback: null,
      chapterId: "c1",
      chapterTitle: "Chapter one",
      chapterSlug: "chapter-one",
      courseSlug: "course",
      courseTitle: "Course",
      moduleOrder: 1,
      chapterOrder: 1,
      blockOrder: 1,
      updatedAt: "2026-11-30T10:00:00.000Z",
      ...over,
    };
    return { rowType: "solved", sortAt: item.updatedAt, item };
  };

  const highlightRow = (id: string, sortAt: string, over: Partial<UserHighlightView> = {}): TimelineRow => ({
    rowType: "highlight",
    sortAt,
    highlight: row({ id, createdAt: sortAt, moduleOrder: 1, chapterOrder: 1, ...over }),
  });

  const ids = (rows: TimelineRow[]) => rows.map((r) => (r.rowType === "highlight" ? r.highlight.id : r.item.id));

  const sample: TimelineRow[] = [
    solvedRow({ id: "lab-2", kind: "shell_lab", title: "Lab 2", chapterId: null, chapterTitle: null, chapterSlug: null, courseSlug: "__shell-labs__", courseTitle: "Shell Labs", labSlug: "l2", moduleOrder: null, chapterOrder: null, blockOrder: null, labPosition: 20, updatedAt: "2026-11-30T18:00:00.000Z" }),
    solvedRow({ id: "llog-c1", kind: "learning_log", title: "Learning log", chapterOrder: 1, blockOrder: null, updatedAt: "2026-11-30T09:00:00.000Z" }),
    solvedRow({ id: "code-c1-b20", kind: "code", chapterOrder: 1, blockOrder: 20, updatedAt: "2026-11-30T15:00:00.000Z" }),
    solvedRow({ id: "open-c1-b10", kind: "open_question", chapterOrder: 1, blockOrder: 10, updatedAt: "2026-11-30T16:00:00.000Z" }),
    solvedRow({ id: "hnote-c1", kind: "heading_note", title: "Section note", chapterOrder: 1, blockOrder: null, updatedAt: "2026-11-30T08:00:00.000Z" }),
    highlightRow("hl-c1", "2026-11-30T17:00:00.000Z", { chapterId: "c1", chapterOrder: 1 }),
    highlightRow("hl-c2", "2026-11-30T07:00:00.000Z", { chapterId: "c2", chapterTitle: "Chapter two", moduleOrder: 2, chapterOrder: 1 }),
    solvedRow({ id: "lab-1", kind: "shell_lab", title: "Lab 1", chapterId: null, chapterTitle: null, chapterSlug: null, courseSlug: "__shell-labs__", courseTitle: "Shell Labs", labSlug: "l1", moduleOrder: null, chapterOrder: null, blockOrder: null, labPosition: 5, updatedAt: "2026-11-30T11:00:00.000Z" }),
  ];

  it("sorts newest and oldest first without mutating input", () => {
    const before = ids(sample);
    expect(ids(sortNotebookRows(sample, "newest"))).toEqual([
      "lab-2", "hl-c1", "open-c1-b10", "code-c1-b20", "lab-1", "llog-c1", "hnote-c1", "hl-c2",
    ]);
    expect(ids(sortNotebookRows(sample, "oldest"))).toEqual([
      "hl-c2", "hnote-c1", "llog-c1", "lab-1", "code-c1-b20", "open-c1-b10", "hl-c1", "lab-2",
    ]);
    expect(ids(sample)).toEqual(before);
  });

  it("sorts in course, module, chapter, and intra-chapter curriculum order with labs at the end", () => {
    expect(ids(sortNotebookRows(sample, "course"))).toEqual([
      "hl-c1",
      "hnote-c1",
      "open-c1-b10",
      "code-c1-b20",
      "llog-c1",
      "hl-c2",
      "lab-1",
      "lab-2",
    ]);
  });

  it("groups by item kind with newest-first tie breaking in type mode", () => {
    expect(ids(sortNotebookRows(sample, "type"))).toEqual([
      "hl-c1",
      "hl-c2",
      "hnote-c1",
      "llog-c1",
      "code-c1-b20",
      "open-c1-b10",
      "lab-2",
      "lab-1",
    ]);
  });
});
