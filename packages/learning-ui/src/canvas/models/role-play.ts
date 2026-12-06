// Role-play as a pure model: a scripted, branching conversation. The learner
// talks with one character (a customer, a manager, an interviewer). Each node
// is one line the character says, then either 2 to 4 replies to pick from or
// an ending. No AI calls and no React here, so the script can be checked and
// tested on its own.
import { z } from "zod";

const text = z.string().min(1);

export const ROLE_PLAY_TONES = ["good", "okay", "weak"] as const;
export type RolePlayTone = (typeof ROLE_PLAY_TONES)[number];

/** Short label shown next to each reply tone, so colour is never the only signal. */
export const TONE_LABEL: Record<RolePlayTone, string> = { good: "Strong reply", okay: "Okay", weak: "Weak reply" };

const choiceSchema = z
  .object({
    text: text.max(160),
    next: text.max(40),
    tone: z.enum(ROLE_PLAY_TONES),
    feedback: text.max(220),
  })
  .passthrough();

const endingSchema = z
  .object({
    verdict: text.max(60),
    tone: z.enum(["good", "warn"]),
    summary: text.max(320),
  })
  .passthrough();

const nodeSchema = z
  .object({
    says: text.max(320),
    choices: z.array(choiceSchema).min(2).max(4).optional(),
    ending: endingSchema.optional(),
  })
  .passthrough();

export const rolePlayDataSchema = z
  .object({
    title: text.max(90),
    purpose: z.string().default(""),
    limits: text.max(400),
    character: z.object({ name: text.max(40), role: text.max(60) }).passthrough(),
    learnerRole: text.max(60),
    goal: z.string().max(200).optional(),
    start: text.max(40),
    nodes: z
      .record(z.string().min(1).max(40), nodeSchema)
      .refine((nodes) => Object.keys(nodes).length >= 2 && Object.keys(nodes).length <= 30, {
        message: "nodes: need 2 to 30 nodes",
      }),
  })
  .passthrough();

export type RolePlayData = z.infer<typeof rolePlayDataSchema>;
export type RolePlayNode = RolePlayData["nodes"][string];
export type RolePlayChoice = NonNullable<RolePlayNode["choices"]>[number];

/** One picked reply: the node it was picked at, and which reply. */
export type RolePlayStep = { node: string; choice: number };

/** The whole conversation so far is the list of picks; everything else is derived. */
export type RolePlayState = { steps: RolePlayStep[] };

export type RolePlayMessage =
  | { who: "character"; node: string; text: string }
  | { who: "learner"; node: string; text: string; tone: RolePlayTone; feedback: string };

export function startRolePlay(): RolePlayState {
  return { steps: [] };
}

/** The node the conversation is on now. */
export function currentNodeId(data: Pick<RolePlayData, "start" | "nodes">, state: RolePlayState): string {
  const last = state.steps[state.steps.length - 1];
  if (!last) return data.start;
  return data.nodes[last.node]?.choices?.[last.choice]?.next ?? data.start;
}

export function currentNode(data: Pick<RolePlayData, "start" | "nodes">, state: RolePlayState): RolePlayNode | undefined {
  return data.nodes[currentNodeId(data, state)];
}

/** True when the current node is an ending (or a broken node with nothing to pick). */
export function isRolePlayOver(data: Pick<RolePlayData, "start" | "nodes">, state: RolePlayState): boolean {
  const node = currentNode(data, state);
  return !node || !!node.ending || !node.choices?.length;
}

/** Pick reply `index` at the current node. Ignored at an ending, for an index out of range, or when the reply points nowhere. */
export function pickChoice(data: Pick<RolePlayData, "start" | "nodes">, state: RolePlayState, index: number): RolePlayState {
  const id = currentNodeId(data, state);
  const node = data.nodes[id];
  if (!node || node.ending) return state;
  const choice = node.choices?.[index];
  if (!choice || !data.nodes[choice.next]) return state;
  return { steps: [...state.steps, { node: id, choice: index }] };
}

/** Undo the last pick, so the learner can try that reply again. */
export function backOneStep(state: RolePlayState): RolePlayState {
  if (state.steps.length === 0) return state;
  return { steps: state.steps.slice(0, -1) };
}

/** The chat so far: the character's lines and the learner's picked replies, in order. */
export function transcript(data: Pick<RolePlayData, "start" | "nodes">, state: RolePlayState): RolePlayMessage[] {
  const out: RolePlayMessage[] = [];
  const first = data.nodes[data.start];
  if (first) out.push({ who: "character", node: data.start, text: first.says });
  for (const step of state.steps) {
    const choice = data.nodes[step.node]?.choices?.[step.choice];
    if (!choice) continue;
    out.push({ who: "learner", node: step.node, text: choice.text, tone: choice.tone, feedback: choice.feedback });
    const next = data.nodes[choice.next];
    if (next) out.push({ who: "character", node: choice.next, text: next.says });
  }
  return out;
}

/** How many strong, okay and weak replies the learner picked. */
export function tallyReplies(data: Pick<RolePlayData, "nodes">, state: RolePlayState): Record<RolePlayTone, number> {
  const tally: Record<RolePlayTone, number> = { good: 0, okay: 0, weak: 0 };
  for (const step of state.steps) {
    const tone = data.nodes[step.node]?.choices?.[step.choice]?.tone;
    if (tone) tally[tone] += 1;
  }
  return tally;
}

// ---- Voice answers: match a spoken transcript to the closest reply ----

const STOP_WORDS = new Set(
  "a an the i you to and of is it its that this we me my your be will can so for in on at with do are was just um uh er like oh well ok okay yeah please would could".split(" ")
);

/** Lower-case content words, without punctuation, filler or a plural "s". */
export function speechWords(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

/** Least overlap score a reply needs to count as a match. */
export const MATCH_THRESHOLD = 0.34;
/** How far the best reply must lead the next one; closer than this is too unsure to pick. */
export const MATCH_MARGIN = 0.1;

export type ChoiceMatch = { index: number | null; scores: number[] };

/**
 * Pick the reply whose words overlap most with what the learner said
 * (Dice score: twice the shared words over both word counts). Returns
 * index null when nothing reaches MATCH_THRESHOLD or two replies are too close.
 */
export function matchChoice(said: string, choices: { text: string }[]): ChoiceMatch {
  const heard = new Set(speechWords(said));
  const scores = choices.map((c) => {
    const words = new Set(speechWords(c.text));
    if (heard.size === 0 || words.size === 0) return 0;
    let shared = 0;
    for (const w of words) if (heard.has(w)) shared += 1;
    return (2 * shared) / (heard.size + words.size);
  });
  let best = -1;
  for (let i = 0; i < scores.length; i++) if (best < 0 || scores[i] > scores[best]) best = i;
  if (best < 0 || scores[best] < MATCH_THRESHOLD) return { index: null, scores };
  const runnerUp = Math.max(0, ...scores.filter((_, i) => i !== best));
  if (scores[best] - runnerUp < MATCH_MARGIN) return { index: null, scores };
  return { index: best, scores };
}

// ---- Script check ----

/**
 * Problems with a script, in plain English: unknown start or next ids,
 * nodes with both or neither of choices and ending, wrong reply counts,
 * repeated replies, nodes nobody can reach, and nodes with no way to an ending.
 * Empty when fine.
 */
export function checkRolePlay(data: Pick<RolePlayData, "start" | "nodes">): string[] {
  const problems: string[] = [];
  const ids = Object.keys(data.nodes);
  if (ids.length < 2 || ids.length > 30) problems.push(`${ids.length} nodes, need 2 to 30`);
  if (!data.nodes[data.start]) problems.push(`start: unknown node ${data.start}`);

  for (const id of ids) {
    const node = data.nodes[id];
    const choices = node.choices ?? [];
    if (!node.says.trim()) problems.push(`node ${id}: says nothing`);
    if (node.ending && choices.length) problems.push(`node ${id}: has both choices and an ending, keep one`);
    if (!node.ending && !choices.length) problems.push(`node ${id}: dead end, add choices or an ending`);
    if (choices.length && (choices.length < 2 || choices.length > 4)) problems.push(`node ${id}: ${choices.length} choices, need 2 to 4`);
    const seen = new Set<string>();
    choices.forEach((c, i) => {
      if (!data.nodes[c.next]) problems.push(`node ${id} choice ${i + 1}: unknown next node ${c.next}`);
      const key = c.text.trim().toLowerCase();
      if (seen.has(key)) problems.push(`node ${id} choice ${i + 1}: same text as another choice`);
      seen.add(key);
    });
  }

  if (!data.nodes[data.start]) return problems;

  // Reachable from start.
  const reach = new Set<string>([data.start]);
  const queue = [data.start];
  while (queue.length) {
    const id = queue.shift() as string;
    for (const c of data.nodes[id]?.choices ?? []) {
      if (data.nodes[c.next] && !reach.has(c.next)) {
        reach.add(c.next);
        queue.push(c.next);
      }
    }
  }
  for (const id of ids) if (!reach.has(id)) problems.push(`node ${id}: unreachable from start`);

  // Can reach an ending: walk backwards from every ending.
  const toEnd = new Set(ids.filter((id) => data.nodes[id].ending));
  if (toEnd.size === 0) problems.push("no ending: add at least one node with an ending");
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of ids) {
      if (toEnd.has(id)) continue;
      if ((data.nodes[id].choices ?? []).some((c) => toEnd.has(c.next))) {
        toEnd.add(id);
        grew = true;
      }
    }
  }
  for (const id of ids) {
    if (reach.has(id) && !toEnd.has(id) && (data.nodes[id].choices ?? []).length) problems.push(`node ${id}: no path from here to an ending`);
  }
  return problems;
}
