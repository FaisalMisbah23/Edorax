// Command explainer as a pure model: a command split into parts, each with a
// short plain-English explanation and an optional kind (command, flag,
// argument, pipe, path, other). The learner taps a part to read what it does,
// or opens every explanation at once. Optional examples switch between
// several commands. No React here.

import { z } from "zod";

export const PART_KINDS = ["command", "flag", "argument", "pipe", "path", "other"] as const;
export type PartKind = (typeof PART_KINDS)[number];

const text = z.string().min(1);

export const commandPartSchema = z
  .object({
    text: text.max(80),
    explain: text.max(300),
    kind: z.enum(PART_KINDS).optional(),
    /** Join to the part before it with no space, as in `-xzvf` split into `-x` and `zvf`. */
    tight: z.boolean().optional(),
  })
  .passthrough();

export const commandExampleSchema = z
  .object({
    label: text.max(28),
    prompt: z.string().max(12).optional(),
    parts: z.array(commandPartSchema).min(1).max(16),
    output: z.string().max(2000).optional(),
  })
  .passthrough();

export const commandExplainerDataSchema = z
  .object({
    title: text.max(120),
    purpose: z.string().default(""),
    limits: text.max(600),
    /** Shown before the command, such as "$" or "PS>". Leave out for none. */
    prompt: z.string().max(12).optional(),
    /** Name of the first command on the switcher when `examples` is given. Defaults to the first part's text. */
    label: z.string().max(28).optional(),
    parts: z.array(commandPartSchema).min(1).max(16),
    output: z.string().max(2000).optional(),
    /** More commands to switch to. The first command (from `parts`) always comes first. */
    examples: z.array(commandExampleSchema).max(5).optional(),
  })
  .passthrough();

export type CommandExplainerData = z.infer<typeof commandExplainerDataSchema>;
export type CommandPart = z.infer<typeof commandPartSchema>;

export type CommandView = {
  label: string;
  prompt?: string;
  parts: CommandPart[];
  output?: string;
};

/** Every command the learner can switch between: the main one first, then the examples. */
export function commandViews(data: Pick<CommandExplainerData, "label" | "prompt" | "parts" | "output" | "examples">): CommandView[] {
  const first: CommandView = {
    label: data.label?.trim() || shortLabel(data.parts[0]?.text ?? "Command"),
    prompt: data.prompt,
    parts: data.parts,
    output: data.output,
  };
  const rest = (data.examples ?? []).map((ex) => ({ label: ex.label, prompt: ex.prompt ?? data.prompt, parts: ex.parts, output: ex.output }));
  return [first, ...rest];
}

function shortLabel(value: string): string {
  return value.length > 24 ? `${value.slice(0, 23)}…` : value;
}

/** The command as one line: parts joined by single spaces, except `tight` parts, which join with none. */
export function commandLine(parts: readonly CommandPart[]): string {
  return parts.map((p, i) => (i > 0 && !p.tight ? ` ${p.text}` : p.text)).join("");
}

/** The kind as a word, "part" when the author gave none. */
export function kindName(kind: PartKind | undefined): string {
  return kind ?? "part";
}

/** One explanation line: "-r (flag): copy folders and everything inside them." */
export function explainLine(part: CommandPart): string {
  return part.kind ? `${part.text} (${part.kind}): ${part.explain}` : `${part.text}: ${part.explain}`;
}

/** Move the selected part by a step, staying inside the command (no wrap). */
export function movePart(index: number, step: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, index + step));
}

/** Problems with the data in plain English: empty text, spaces at the ends of a part, counts out of range, duplicate example labels. Empty when fine. */
export function checkCommandExplainer(data: CommandExplainerData): string[] {
  const problems: string[] = [];
  const checkParts = (parts: readonly CommandPart[] | undefined, where: string) => {
    const list = parts ?? [];
    if (list.length < 1 || list.length > 16) problems.push(`${where}: ${list.length} parts, need 1 to 16`);
    list.forEach((p, i) => {
      const name = `${where} part ${i + 1}`;
      if (!p.text?.trim()) problems.push(`${name}: empty text`);
      else if (p.text !== p.text.trim()) problems.push(`${name}: text "${p.text}" starts or ends with a space; parts are joined with spaces already`);
      if (!p.explain?.trim()) problems.push(`${name} (${p.text}): empty explanation`);
      if (p.kind !== undefined && !(PART_KINDS as readonly string[]).includes(p.kind)) problems.push(`${name}: unknown kind ${p.kind}, use ${PART_KINDS.join(", ")}`);
      if (i === 0 && p.tight) problems.push(`${name}: the first part cannot be tight`);
    });
  };
  checkParts(data.parts, "command");
  const examples = data.examples ?? [];
  if (examples.length > 5) problems.push(`${examples.length} examples, at most 5`);
  const labels = new Set<string>();
  if (examples.length) labels.add((data.label?.trim() || data.parts?.[0]?.text || "").toLowerCase());
  examples.forEach((ex, i) => {
    const where = `example ${i + 1}`;
    if (!ex.label?.trim()) problems.push(`${where}: empty label`);
    else if (labels.has(ex.label.trim().toLowerCase())) problems.push(`${where}: label "${ex.label}" is used twice`);
    labels.add(ex.label?.trim().toLowerCase() ?? "");
    checkParts(ex.parts, where);
  });
  if (!data.title?.trim()) problems.push("title: empty");
  if (!data.limits?.trim()) problems.push("limits: empty");
  return problems;
}
