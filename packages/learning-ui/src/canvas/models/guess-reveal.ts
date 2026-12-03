// Guess, then reveal, as a pure model: the learner moves a slider to guess a
// number, locks the guess, then sees the real answer on the same number line,
// the gap in words and why. One to six questions; with more than one, a tally
// closes the round. No React here.
//
// Data shape: always a `questions` list. A single question is a one-item list.
import { z } from "zod";

export const GUESS_LIMITS = {
  question: 200,
  context: 120,
  unit: 12,
  explanation: 320,
  source: 80,
} as const;

const L = GUESS_LIMITS;
const line = (max: number) => z.string().min(1).max(max);
const num = z.number().finite();

export const guessQuestionSchema = z
  .object({
    /** Optional one line of setup above the question. */
    context: line(L.context).optional(),
    question: line(L.question),
    min: num,
    max: num,
    step: num.positive(),
    /** Written right after the number: "%" gives "40%", " ms" gives "40 ms". */
    unit: z.string().max(L.unit).default(""),
    answer: num,
    /** A guess this close to the answer, or closer, counts as close. */
    tolerance: num.min(0),
    explanation: line(L.explanation),
    source: line(L.source).optional(),
  })
  .passthrough();

export const guessRevealDataSchema = z
  .object({
    title: z.string().min(1),
    purpose: z.string().default(""),
    limits: z.string().min(1),
    questions: z.array(guessQuestionSchema).min(1).max(6),
  })
  .passthrough();

export type GuessRevealData = z.infer<typeof guessRevealDataSchema>;
export type GuessQuestion = z.infer<typeof guessQuestionSchema>;

// ---------- numbers ----------

/** How many decimals the step needs (0.5 needs 1, 0.25 needs 2). */
export function stepDecimals(step: number): number {
  const s = String(step);
  if (s.includes("e-")) return Number(s.split("e-")[1]);
  return s.includes(".") ? s.split(".")[1].length : 0;
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/** Snap a value to the question's step grid, inside min and max. */
export function snapGuess(value: number, q: Pick<GuessQuestion, "min" | "max" | "step">): number {
  const clamped = Math.max(q.min, Math.min(q.max, value));
  const snapped = q.min + Math.round((clamped - q.min) / q.step) * q.step;
  const d = Math.max(stepDecimals(q.step), stepDecimals(q.min));
  return round(Math.max(q.min, Math.min(q.max, snapped)), d);
}

/** One step up (dir 1) or down (dir -1), kept inside the range. */
export function stepGuess(value: number, q: Pick<GuessQuestion, "min" | "max" | "step">, dir: 1 | -1): number {
  return snapGuess(value + dir * q.step, q);
}

/** A number with the unit as written: "40%", "40 ms", "7.5 h". */
export function formatValue(value: number, unit = "", decimals?: number): string {
  const d = decimals ?? (Number.isInteger(value) ? 0 : Math.min(4, stepDecimals(round(value, 4))));
  const n = round(value, d).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: d });
  return `${n}${unit}`;
}

/** Signed gap: positive when the guess is above the answer. */
export function guessGap(guess: number, answer: number): number {
  return guess - answer;
}

export function isClose(guess: number, q: Pick<GuessQuestion, "answer" | "tolerance">): boolean {
  return Math.abs(guess - q.answer) <= q.tolerance + 1e-9;
}

/** The size of a gap in words: "30 points" for a percent, else "30 ms", "2.5 h". */
export function gapAmount(gap: number, q: Pick<GuessQuestion, "unit" | "step">): string {
  const d = stepDecimals(q.step);
  const abs = Math.abs(gap);
  const unit = q.unit ?? "";
  if (unit.trim() === "%") return `${formatValue(abs, "", d)} ${round(abs, d) === 1 ? "point" : "points"}`;
  return formatValue(abs, unit, d);
}

/** "You said 40%. The real number is 70%. You were 30 points low." */
export function gapSentence(guess: number, q: GuessQuestion): string {
  const d = Math.max(stepDecimals(q.step), stepDecimals(q.answer));
  const said = `You said ${formatValue(guess, q.unit, d)}. The real number is ${formatValue(q.answer, q.unit, d)}.`;
  const gap = guessGap(guess, q.answer);
  if (Math.abs(gap) < 1e-9) return `${said} You got it exactly.`;
  const way = `You were ${gapAmount(gap, q)} ${gap < 0 ? "low" : "high"}.`;
  return isClose(guess, q) ? `${said} ${way} That counts as close.` : `${said} ${way}`;
}

// ---------- state ----------

export type GuessResult = { guess: number; close: boolean };

export type GuessState = {
  /** Index of the current question; equals questions.length when all are done. */
  index: number;
  /** The slider value. */
  guess: number;
  /** True once the learner has moved the slider for this question. */
  moved: boolean;
  locked: boolean;
  /** One result per locked question, in order. */
  results: GuessResult[];
};

/** Start on the first question with the slider at its lowest value, so the learner must move it. */
export function startGuess(questions: GuessQuestion[]): GuessState {
  return { index: 0, guess: questions[0] ? snapGuess(questions[0].min, questions[0]) : 0, moved: false, locked: false, results: [] };
}

/** Move the slider. Ignored once locked or when done. */
export function setGuess(state: GuessState, questions: GuessQuestion[], value: number): GuessState {
  const q = questions[state.index];
  if (!q || state.locked) return state;
  return { ...state, guess: snapGuess(value, q), moved: true };
}

/** Lock the guess. Ignored before the slider was moved, once locked, or when done. */
export function lockGuess(state: GuessState, questions: GuessQuestion[]): GuessState {
  const q = questions[state.index];
  if (!q || state.locked || !state.moved) return state;
  return { ...state, locked: true, results: [...state.results, { guess: state.guess, close: isClose(state.guess, q) }] };
}

/** Go to the next question after a lock. After the last one the state is done. */
export function nextQuestion(state: GuessState, questions: GuessQuestion[]): GuessState {
  if (!state.locked || state.index >= questions.length) return state;
  const index = state.index + 1;
  const q = questions[index];
  return { ...state, index, guess: q ? snapGuess(q.min, q) : state.guess, moved: false, locked: false };
}

export function isGuessDone(state: GuessState, questions: GuessQuestion[]): boolean {
  return state.index >= questions.length;
}

export function guessTally(state: GuessState): number {
  return state.results.filter((r) => r.close).length;
}

/** Where a value sits on the line, from 0 (min) to 1 (max). */
export function linePosition(value: number, q: Pick<GuessQuestion, "min" | "max">): number {
  if (q.max === q.min) return 0;
  return Math.max(0, Math.min(1, (value - q.min) / (q.max - q.min)));
}

// ---------- author check ----------

/** Problems with the data in plain English: ranges, steps, answer outside the line, text over the limits. Empty when fine. */
export function checkGuessReveal(data: GuessRevealData): string[] {
  const problems: string[] = [];
  const text = (value: string | undefined, what: string, max: number, required = true) => {
    if (value === undefined) {
      if (required) problems.push(`${what}: missing`);
      return;
    }
    if (!value.trim()) problems.push(`${what}: empty`);
    else if (value.length > max) problems.push(`${what}: ${value.length} characters, at most ${max}`);
  };
  if (!data.title?.trim()) problems.push("title: empty");
  if (!data.limits?.trim()) problems.push("limits: empty");
  const qs = data.questions ?? [];
  if (qs.length < 1 || qs.length > 6) problems.push(`${qs.length} questions, need 1 to 6`);
  qs.forEach((q, i) => {
    const name = `question ${i + 1}`;
    text(q.question, `${name} question`, L.question);
    text(q.context, `${name} context`, L.context, false);
    text(q.explanation, `${name} explanation`, L.explanation);
    text(q.source, `${name} source`, L.source, false);
    if ((q.unit ?? "").length > L.unit) problems.push(`${name} unit: ${q.unit.length} characters, at most ${L.unit}`);
    if (!(q.max > q.min)) {
      problems.push(`${name}: max (${q.max}) must be more than min (${q.min})`);
      return;
    }
    if (!(q.step > 0)) problems.push(`${name}: step must be more than 0`);
    else {
      const steps = (q.max - q.min) / q.step;
      if (Math.abs(steps - Math.round(steps)) > 1e-6) problems.push(`${name}: the range ${q.min} to ${q.max} is not a whole number of steps of ${q.step}`);
      if (steps < 4) problems.push(`${name}: only ${Math.round(steps)} steps between min and max, need at least 4`);
      if (steps > 1000) problems.push(`${name}: ${Math.round(steps)} steps between min and max, at most 1000; use a bigger step`);
    }
    if (q.answer < q.min || q.answer > q.max) problems.push(`${name}: answer ${q.answer} is outside min ${q.min} and max ${q.max}`);
    if (q.tolerance < 0) problems.push(`${name}: tolerance must be 0 or more`);
    else if (q.tolerance >= (q.max - q.min) / 2) problems.push(`${name}: tolerance ${q.tolerance} covers half the line or more, so almost any guess is close`);
    if (q.answer === q.min) problems.push(`${name}: answer equals min, where the slider starts; widen the range`);
  });
  return problems;
}
