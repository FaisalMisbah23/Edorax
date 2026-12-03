import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  checkCommandExplainer,
  commandExplainerDataSchema,
  commandLine,
  commandViews,
  explainLine,
  movePart,
  type CommandExplainerData,
} from "@buildment/learning-ui/canvas/models/command-explainer";
import { CommandExplainer } from "@buildment/learning-ui/canvas/primitives/command-explainer";

const raw = {
  title: "Read a copy command",
  limits: "Only the common flags. Run man cp for the rest.",
  prompt: "$",
  parts: [
    { text: "cp", kind: "command", explain: "Copy files." },
    { text: "-r", kind: "flag", explain: "Copy folders and everything inside them." },
    { text: "notes/", kind: "path", explain: "The folder to copy." },
    { text: "backup/", explain: "Where the copy goes." },
  ],
  output: "",
  examples: [
    {
      label: "tar",
      parts: [
        { text: "tar", kind: "command", explain: "The archive tool." },
        { text: "-x", kind: "flag", explain: "Extract files." },
        { text: "zvf", kind: "flag", explain: "Gzip, verbose, file.", tight: true },
        { text: "backup.tar.gz", kind: "argument", explain: "The archive." },
      ],
      output: "notes/a.md\nnotes/b.md",
    },
  ],
};
const data: CommandExplainerData = commandExplainerDataSchema.parse(raw);

describe("command explainer schema", () => {
  it("parses good data and keeps extra keys", () => {
    const parsed = commandExplainerDataSchema.parse({ ...raw, extra: true });
    expect(parsed.purpose).toBe("");
    expect((parsed as Record<string, unknown>).extra).toBe(true);
  });

  it("rejects bad data", () => {
    expect(commandExplainerDataSchema.safeParse({ ...raw, parts: [] }).success).toBe(false);
    expect(commandExplainerDataSchema.safeParse({ ...raw, parts: Array.from({ length: 17 }, () => raw.parts[0]) }).success).toBe(false);
    expect(commandExplainerDataSchema.safeParse({ ...raw, parts: [{ text: "cp", kind: "verb", explain: "x" }] }).success).toBe(false);
    expect(commandExplainerDataSchema.safeParse({ ...raw, parts: [{ text: "cp", explain: "" }] }).success).toBe(false);
    expect(commandExplainerDataSchema.safeParse({ ...raw, title: "" }).success).toBe(false);
  });
});

describe("checkCommandExplainer", () => {
  it("accepts good data", () => {
    expect(checkCommandExplainer(data)).toEqual([]);
  });

  it("flags padded text, a tight first part and duplicate labels", () => {
    const problems = checkCommandExplainer({
      ...data,
      parts: [{ text: " cp", explain: "Copy.", tight: true }],
      examples: [{ ...data.examples![0], label: "tar" }, { ...data.examples![0], label: "TAR" }],
    }).join("\n");
    expect(problems).toContain('command part 1: text " cp" starts or ends with a space');
    expect(problems).toContain("command part 1: the first part cannot be tight");
    expect(problems).toContain('example 2: label "TAR" is used twice');
  });
});

describe("command explainer model", () => {
  it("joins parts with spaces, tight parts with none", () => {
    expect(commandLine(data.parts)).toBe("cp -r notes/ backup/");
    expect(commandLine(data.examples![0].parts)).toBe("tar -xzvf backup.tar.gz");
  });

  it("lists the main command first, labelled by its first part", () => {
    const views = commandViews(data);
    expect(views.map((v) => v.label)).toEqual(["cp", "tar"]);
    expect(views[1].prompt).toBe("$");
    expect(commandViews({ ...data, label: "Copy" })[0].label).toBe("Copy");
  });

  it("writes one explanation line with the kind as a word", () => {
    expect(explainLine(data.parts[1])).toBe("-r (flag): Copy folders and everything inside them.");
    expect(explainLine(data.parts[3])).toBe("backup/: Where the copy goes.");
  });

  it("moves between parts without wrapping", () => {
    expect(movePart(0, -1, 4)).toBe(0);
    expect(movePart(0, 1, 4)).toBe(1);
    expect(movePart(3, 1, 4)).toBe(3);
  });
});

describe("command explainer canvas", () => {
  it("server-renders the parts, the first explanation and the switcher", () => {
    const html = renderToString(createElement(CommandExplainer, data)).replaceAll("<!-- -->", "");
    expect(html).toContain('role="toolbar"');
    expect(html).toContain("notes/");
    expect(html).toContain("Part 1 of 4");
    expect(html).toContain("Copy files.");
    expect(html).toContain("(command)");
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain("Explain all");
    expect(html).toContain('aria-live="polite"');
    expect(html.match(/tabindex="0"/g)?.length).toBe(1);
  });
});
