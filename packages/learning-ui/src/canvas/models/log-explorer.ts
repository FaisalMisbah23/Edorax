// Log explorer as a pure model: a short log file and one question about it.
// The learner narrows the log with level chips, a search box and a source
// filter, taps the line or lines that answer the question, then checks.
// Filtering, highlighting and grading live here so they can be tested. No React.

import { z } from "zod";

export const LOG_LEVELS = ["error", "warn", "info", "debug"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** The level name as it shows in the log pane. */
export const LEVEL_TEXT: Record<LogLevel, string> = { error: "ERROR", warn: "WARN", info: "INFO", debug: "DEBUG" };

const text = z.string().min(1);

export const logLineSchema = z
  .object({
    id: text.max(32),
    time: text.max(32),
    level: z.enum(LOG_LEVELS),
    source: text.max(32),
    text: text.max(300),
  })
  .passthrough();

export const logExplorerDataSchema = z
  .object({
    title: text.max(120),
    purpose: z.string().default(""),
    limits: text.max(600),
    lines: z.array(logLineSchema).min(3).max(80),
    question: z
      .object({
        prompt: text.max(240),
        answer: z.array(text.max(32)).min(1).max(3),
        why: text.max(600),
      })
      .passthrough(),
    hint: z.string().max(200).optional(),
  })
  .passthrough();

export type LogExplorerData = z.infer<typeof logExplorerDataSchema>;
export type LogLine = z.infer<typeof logLineSchema>;

export type LogFilter = {
  /** Levels that are shown. */
  levels: LogLevel[];
  /** Search text, matched case-insensitively against the line text and source. Blank means no search. */
  query: string;
  /** One source to show, or null for every source. */
  source: string | null;
};

/** The filter that shows every line. */
export function openFilter(): LogFilter {
  return { levels: [...LOG_LEVELS], query: "", source: null };
}

/** How many lines have each level. */
export function levelCounts(lines: readonly LogLine[]): Record<LogLevel, number> {
  const counts: Record<LogLevel, number> = { error: 0, warn: 0, info: 0, debug: 0 };
  for (const line of lines) counts[line.level] += 1;
  return counts;
}

/** The levels that appear in the log, in the fixed order error, warn, info, debug. */
export function presentLevels(lines: readonly LogLine[]): LogLevel[] {
  const counts = levelCounts(lines);
  return LOG_LEVELS.filter((level) => counts[level] > 0);
}

/** Every source, in the order it first appears. */
export function logSources(lines: readonly LogLine[]): string[] {
  return [...new Set(lines.map((line) => line.source))];
}

/** True when the line passes the filter. */
export function lineMatches(line: LogLine, filter: LogFilter): boolean {
  if (!filter.levels.includes(line.level)) return false;
  if (filter.source !== null && line.source !== filter.source) return false;
  const q = filter.query.trim().toLowerCase();
  if (!q) return true;
  return line.text.toLowerCase().includes(q) || line.source.toLowerCase().includes(q);
}

/** The lines that pass the filter, in log order. */
export function filterLines(lines: readonly LogLine[], filter: LogFilter): LogLine[] {
  return lines.filter((line) => lineMatches(line, filter));
}

/** Turn one level on or off. */
export function toggleLevel(filter: LogFilter, level: LogLevel): LogFilter {
  const levels = filter.levels.includes(level) ? filter.levels.filter((l) => l !== level) : LOG_LEVELS.filter((l) => l === level || filter.levels.includes(l));
  return { ...filter, levels };
}

export type TextPiece = { text: string; match: boolean };

/** Split text into pieces, marking every case-insensitive match of the query. Joined, the pieces equal the text. */
export function highlightPieces(value: string, query: string): TextPiece[] {
  const q = query.trim().toLowerCase();
  if (!q) return [{ text: value, match: false }];
  const lower = value.toLowerCase();
  const pieces: TextPiece[] = [];
  let from = 0;
  for (let at = lower.indexOf(q); at >= 0; at = lower.indexOf(q, from)) {
    if (at > from) pieces.push({ text: value.slice(from, at), match: false });
    pieces.push({ text: value.slice(at, at + q.length), match: true });
    from = at + q.length;
  }
  if (from < value.length) pieces.push({ text: value.slice(from), match: false });
  return pieces;
}

/**
 * Tap a line. A picked line is unpicked. With room left the line is added;
 * when the picks are full, the oldest pick makes room (so with one answer a
 * tap simply moves the pick).
 */
export function togglePick(picks: readonly string[], id: string, max: number): string[] {
  if (picks.includes(id)) return picks.filter((p) => p !== id);
  const next = [...picks, id];
  return next.length > max ? next.slice(next.length - max) : next;
}

export type LogGrade = {
  /** Picked lines that are in the answer. */
  right: string[];
  /** Picked lines that are not in the answer. */
  wrong: string[];
  /** Answer lines that were not picked. */
  missed: string[];
  /** Every answer line picked and nothing else. */
  allRight: boolean;
};

export function gradePicks(picks: readonly string[], answer: readonly string[]): LogGrade {
  const right = picks.filter((p) => answer.includes(p));
  const wrong = picks.filter((p) => !answer.includes(p));
  const missed = answer.filter((a) => !picks.includes(a));
  return { right, wrong, missed, allRight: wrong.length === 0 && missed.length === 0 };
}

/** Problems with the data in plain English: duplicate ids, unknown answer ids, empty text, counts out of range. Empty when fine. */
export function checkLogExplorer(data: LogExplorerData): string[] {
  const problems: string[] = [];
  const lines = data.lines ?? [];
  if (lines.length < 3 || lines.length > 80) problems.push(`${lines.length} lines, need 3 to 80`);
  const ids = new Set<string>();
  for (const line of lines) {
    if (ids.has(line.id)) problems.push(`line ${line.id}: duplicate id`);
    ids.add(line.id);
    if (!(LOG_LEVELS as readonly string[]).includes(line.level)) problems.push(`line ${line.id}: unknown level ${line.level}, use error, warn, info or debug`);
    if (!line.text?.trim()) problems.push(`line ${line.id}: empty text`);
    if (!line.time?.trim()) problems.push(`line ${line.id}: empty time`);
    if (!line.source?.trim()) problems.push(`line ${line.id}: empty source`);
  }
  const answer = data.question?.answer ?? [];
  if (answer.length < 1 || answer.length > 3) problems.push(`${answer.length} answer lines, need 1 to 3`);
  const seen = new Set<string>();
  for (const id of answer) {
    if (seen.has(id)) problems.push(`answer ${id}: listed twice`);
    seen.add(id);
    if (!ids.has(id)) problems.push(`answer ${id}: no line has this id`);
  }
  if (!data.question?.prompt?.trim()) problems.push("question prompt: empty");
  if (!data.question?.why?.trim()) problems.push("question why: empty");
  if (!data.title?.trim()) problems.push("title: empty");
  if (!data.limits?.trim()) problems.push("limits: empty");
  return problems;
}
