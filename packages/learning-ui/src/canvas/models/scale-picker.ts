// Scale picker as a pure model: one idea at 3 to 7 levels between two ends
// ("Easy" to "Max effort"). The learner taps a point to read an example at
// that level and its likely result, then, for each situation, chooses the
// point that fits. Feedback says if it fits and why. No React here.
import { z } from "zod";

export const SCALE_MOODS = ["good", "weak", "bad"] as const;
export type ScaleMood = (typeof SCALE_MOODS)[number];

/** Limits for the author's text, in characters. Also used by checkScalePicker. */
export const SCALE_LIMITS = {
  end: 24,
  frame: 40,
  key: 40,
  note: 200,
  pointLabel: 18,
  pointText: 320,
  result: 160,
  situationLabel: 40,
  prompt: 220,
  why: 260,
} as const;

const L = SCALE_LIMITS;
const line = (max: number) => z.string().min(1).max(max);

export const scalePointSchema = z
  .object({
    /** Short name under the dot ("Easy"). */
    label: line(L.pointLabel),
    /** The example at this level. May hold marks: [[good:words]], [[weak:words]], [[bad:words]]. */
    text: line(L.pointText),
    /** The likely result at this level, one or two short sentences. */
    result: line(L.result),
    /** How well this level works in general: sets the icon and word next to the result. */
    mood: z.enum(SCALE_MOODS),
  })
  .passthrough();

export const scaleSituationSchema = z
  .object({
    /** Optional short tag above the prompt ("Writing to a client"). */
    label: line(L.situationLabel).optional(),
    /** The question the learner answers by choosing a point. */
    prompt: line(L.prompt),
    /** Indexes (from 0) of the points that fit. */
    best: z.array(z.number().int().min(0)).min(1).max(7),
    /** Why those points fit, shown after the choice. */
    why: line(L.why),
  })
  .passthrough();

export const scalePickerDataSchema = z
  .object({
    title: z.string().min(1),
    purpose: z.string().default(""),
    limits: z.string().min(1),
    /** The two ends of the scale, left then right. */
    ends: z.tuple([line(L.end), line(L.end)]),
    /** Optional label over the example panel ("Your message"). */
    frame: line(L.frame).optional(),
    /** Show the example text in a monospace code panel. */
    code: z.boolean().default(false),
    /** Words for the legend of the marks. Only the kinds given are shown. */
    keys: z
      .object({ good: line(L.key).optional(), weak: line(L.key).optional(), bad: line(L.key).optional() })
      .passthrough()
      .optional(),
    /** One small line under the picture, for example a safety note. */
    note: line(L.note).optional(),
    points: z.array(scalePointSchema).min(3).max(7),
    situations: z.array(scaleSituationSchema).min(1).max(6),
  })
  .passthrough();

export type ScalePickerData = z.infer<typeof scalePickerDataSchema>;
export type ScalePoint = z.infer<typeof scalePointSchema>;
export type ScaleSituation = z.infer<typeof scaleSituationSchema>;

// ---------- marks in the example text ----------

export type MarkSegment = { text: string; mark: ScaleMood | null };

const MARK_RE = /\[\[(good|weak|bad):([\s\S]*?)\]\]/g;

/** Split example text into plain and marked pieces. Unknown or broken marks stay as plain text. */
export function parseMarks(text: string): MarkSegment[] {
  const out: MarkSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(MARK_RE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at), mark: null });
    out.push({ text: m[2], mark: m[1] as ScaleMood });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), mark: null });
  return out;
}

/** The example as plain words, marks removed, for the live line. */
export function plainText(text: string): string {
  return parseMarks(text)
    .map((s) => s.text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- state ----------

export type ScaleState = {
  /** The point the learner is looking at. */
  point: number;
  /** Index of the current situation; equals situations.length when all are done. */
  situation: number;
  /** The point chosen for the current situation, or null before choosing. */
  chosen: number | null;
  /** The first choice for each situation answered so far, in order. */
  picks: number[];
};

export function startScale(): ScaleState {
  return { point: 0, situation: 0, chosen: null, picks: [] };
}

/** Look at a point. Allowed any time before the end, also after a choice, to compare. */
export function explorePoint(state: ScaleState, index: number, count: number): ScaleState {
  const point = Math.max(0, Math.min(count - 1, Math.round(index)));
  return point === state.point ? state : { ...state, point };
}

export function fitsSituation(situation: ScaleSituation, index: number): boolean {
  return situation.best.includes(index);
}

/** Choose the point being looked at for the current situation. Ignored once chosen or when done. */
export function choosePoint(state: ScaleState, situations: ScaleSituation[]): ScaleState {
  if (state.chosen !== null || state.situation >= situations.length) return state;
  return { ...state, chosen: state.point, picks: [...state.picks, state.point] };
}

/** Move to the next situation after a choice. The view goes back to the first point. */
export function nextSituation(state: ScaleState, situations: ScaleSituation[]): ScaleState {
  if (state.chosen === null || state.situation >= situations.length) return state;
  return { ...state, situation: state.situation + 1, chosen: null, point: 0 };
}

export function isScaleDone(state: ScaleState, situations: ScaleSituation[]): boolean {
  return state.situation >= situations.length;
}

/** How many first choices fit their situation. */
export function scaleTally(state: ScaleState, situations: ScaleSituation[]): number {
  return state.picks.filter((p, i) => situations[i] && fitsSituation(situations[i], p)).length;
}

/** The first and last best point, for the shaded zone on the scale. */
export function bestZone(situation: ScaleSituation): { lo: number; hi: number } {
  return { lo: Math.min(...situation.best), hi: Math.max(...situation.best) };
}

/**
 * Which end to move toward after a pick that does not fit: the right end when
 * the pick is left of every best point, the left end when right of them, null
 * when it fits or sits between two best points.
 */
export function towardEnd(situation: ScaleSituation, index: number, ends: readonly [string, string]): string | null {
  if (fitsSituation(situation, index)) return null;
  const { lo, hi } = bestZone(situation);
  if (index < lo) return ends[1];
  if (index > hi) return ends[0];
  return null;
}

/** "Easy", "Easy or Hard", "Easy, Moderate or Hard". */
export function bestLabels(situation: ScaleSituation, points: ScalePoint[]): string {
  const names = [...situation.best].sort((a, b) => a - b).map((i) => points[i]?.label ?? `point ${i}`);
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

// ---------- author check ----------

/** Problems with the data in plain English: counts, best indexes, broken marks, text over the limits. Empty when fine. */
export function checkScalePicker(data: ScalePickerData): string[] {
  const problems: string[] = [];
  const text = (value: string | undefined, what: string, max: number, required = true) => {
    if (value === undefined) {
      if (required) problems.push(`${what}: missing`);
      return;
    }
    if (!value.trim()) problems.push(`${what}: empty`);
    else if (value.length > max) problems.push(`${what}: ${value.length} characters, at most ${max}`);
  };
  const { points, situations } = data;
  if (!data.title?.trim()) problems.push("title: empty");
  if (!data.limits?.trim()) problems.push("limits: empty");
  if (!Array.isArray(data.ends) || data.ends.length !== 2) problems.push("ends: need exactly 2, left then right");
  else {
    text(data.ends[0], "left end", L.end);
    text(data.ends[1], "right end", L.end);
  }
  text(data.frame, "frame", L.frame, false);
  text(data.note, "note", L.note, false);
  if (data.keys) for (const k of SCALE_MOODS) text(data.keys[k], `key ${k}`, L.key, false);
  if (points.length < 3 || points.length > 7) problems.push(`${points.length} points, need 3 to 7`);
  if (situations.length < 1 || situations.length > 6) problems.push(`${situations.length} situations, need 1 to 6`);
  const labels = new Set<string>();
  points.forEach((p, i) => {
    const name = `point ${i + 1}`;
    text(p.label, `${name} label`, L.pointLabel);
    text(p.text, `${name} text`, L.pointText);
    text(p.result, `${name} result`, L.result);
    if (!SCALE_MOODS.includes(p.mood)) problems.push(`${name}: mood must be good, weak or bad`);
    if (labels.has(p.label)) problems.push(`${name}: label "${p.label}" is used twice`);
    labels.add(p.label);
    const leftover = p.text.replace(MARK_RE, "");
    if (leftover.includes("[[") || leftover.includes("]]")) problems.push(`${name} text: a mark is broken or uses an unknown kind; use [[good:...]], [[weak:...]] or [[bad:...]]`);
  });
  situations.forEach((s, i) => {
    const name = `situation ${i + 1}`;
    text(s.label, `${name} label`, L.situationLabel, false);
    text(s.prompt, `${name} prompt`, L.prompt);
    text(s.why, `${name} why`, L.why);
    if (s.best.length === 0) problems.push(`${name}: best needs at least one point`);
    for (const b of s.best) if (!Number.isInteger(b) || b < 0 || b >= points.length) problems.push(`${name}: best point ${b} does not exist (points are 0 to ${points.length - 1})`);
    if (new Set(s.best).size !== s.best.length) problems.push(`${name}: best lists a point twice`);
    if (points.length > 0 && s.best.length >= points.length) problems.push(`${name}: every point is best, so there is nothing to choose`);
  });
  return problems;
}
