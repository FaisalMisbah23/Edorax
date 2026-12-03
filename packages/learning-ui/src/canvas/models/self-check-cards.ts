// Self-check cards as a pure model: flash cards the learner grades on their
// own. Show the front, flip to the answer, then say "I knew it" or "Not yet".
// At the end of a round the "not yet" cards can run again on their own.
// No React here.
import { z } from "zod";

const text = z.string().min(1);

export const selfCheckCardsDataSchema = z
  .object({
    title: text.max(90),
    purpose: z.string().default(""),
    limits: text.max(400),
    deckLabel: z.string().max(40).optional(),
    cards: z
      .array(
        z
          .object({
            id: text.max(40),
            front: text.max(200),
            back: text.max(400),
            hint: z.string().max(160).optional(),
          })
          .passthrough()
      )
      .min(2)
      .max(20),
  })
  .passthrough();

export type SelfCheckCardsData = z.infer<typeof selfCheckCardsDataSchema>;
export type SelfCheckCard = SelfCheckCardsData["cards"][number];

export type SelfCheckState = {
  /** Card ids in this round, in order. */
  queue: string[];
  /** Index into queue; equals queue.length when the round is done. */
  index: number;
  /** True once the current card shows its answer. */
  revealed: boolean;
  /** Ids graded "I knew it" in this round. */
  known: string[];
  /** Ids graded "Not yet" in this round. */
  notYet: string[];
  /** 1 for the first pass through the deck, 2 and up for review rounds. */
  round: number;
};

function round(queue: string[], n: number): SelfCheckState {
  return { queue, index: 0, revealed: false, known: [], notYet: [], round: n };
}

/** A fresh first round over every card, in deck order. */
export function startSelfCheck(cards: { id: string }[]): SelfCheckState {
  return round(cards.map((c) => c.id), 1);
}

export function isRoundDone(state: SelfCheckState): boolean {
  return state.index >= state.queue.length;
}

/** The id of the card on show, or null when the round is done. */
export function currentCardId(state: SelfCheckState): string | null {
  return state.queue[state.index] ?? null;
}

/** Flip the current card to its answer. Ignored when already shown or the round is done. */
export function revealCard(state: SelfCheckState): SelfCheckState {
  if (isRoundDone(state) || state.revealed) return state;
  return { ...state, revealed: true };
}

/** Grade the current card and move on. Only after the answer is shown. */
export function gradeCard(state: SelfCheckState, knew: boolean): SelfCheckState {
  const id = currentCardId(state);
  if (id === null || !state.revealed) return state;
  return {
    ...state,
    index: state.index + 1,
    revealed: false,
    known: knew ? [...state.known, id] : state.known,
    notYet: knew ? state.notYet : [...state.notYet, id],
  };
}

/** A new round with only this round's "not yet" cards. Ignored before the round ends or when there are none. */
export function reviewNotYet(state: SelfCheckState): SelfCheckState {
  if (!isRoundDone(state) || state.notYet.length === 0) return state;
  return round([...state.notYet], state.round + 1);
}

/** Problems with the deck: card count, duplicate ids, empty text. Empty when fine. */
export function checkSelfCheckCards(data: Pick<SelfCheckCardsData, "cards">): string[] {
  const problems: string[] = [];
  const { cards } = data;
  if (cards.length < 2 || cards.length > 20) problems.push(`${cards.length} cards, need 2 to 20`);
  const seen = new Set<string>();
  for (const c of cards) {
    if (seen.has(c.id)) problems.push(`card ${c.id}: duplicate id`);
    seen.add(c.id);
    if (!c.front.trim()) problems.push(`card ${c.id} front: empty`);
    if (!c.back.trim()) problems.push(`card ${c.id} back: empty`);
    if (c.front.trim() && c.front.trim().toLowerCase() === c.back.trim().toLowerCase()) problems.push(`card ${c.id}: front and back are the same`);
  }
  return problems;
}
