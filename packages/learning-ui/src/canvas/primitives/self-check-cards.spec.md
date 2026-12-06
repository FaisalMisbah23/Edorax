---
artifact: canvas-spec
course: shared
chapter: shared primitive
slug: self-check-cards
version: 1
owner: interactive-canvas-builder
---

# Canvas spec: Self-check cards

## Teaching claim
Trying to recall an answer before you see it makes it stick. Honest self-grading shows what to review.

## Why a canvas
A list of questions and answers lets the eye skip to the answer. A card that hides the answer until you flip makes the learner try first, and the "Not yet" pile gives a short review round.

## Model
- Inputs: `cards` (2 to 20, each `id`, `front`, `back`, optional `hint`), optional `deckLabel`.
- State: `queue` (card ids this round), `index`, `revealed`, `known`, `notYet`, `round`.
- Rules: `revealCard` flips the current card. `gradeCard(state, knew)` works only after the flip, records the card and moves on. `reviewNotYet` starts a new round with only the "not yet" cards, once the round is done. `startSelfCheck` starts over with every card.
- `checkSelfCheckCards` reports the card count, duplicate ids, empty text, and a front that equals its back.
- Limitations: self-grading trusts the learner. No spacing over days.

## Rendering
- HTML card, so any text length wraps. Header: deck label (or "Review round n") and "Card n of N", with a thin progress bar.
- Front: the question, the hint when opened. Back: the question small, then the answer.
- End: "You knew X of N" and how many are not yet there.
- Controls: "Show answer" (and "Show hint" when there is one), then "I knew it" and "Not yet", then "Review the N not yet cards" and "Start over".

## Motion
The card squashes to an edge (180 ms), swaps face, and opens. Under `prefers-reduced-motion` the face swaps at once.

## Accessibility
Real 44 px buttons. Focus moves to the next action after each press. An `aria-live="polite"` line reads the card, the answer, or the round result. The border colour change on the back is backed by the "Answer" label.

## Acceptance criteria
- [x] Model tested (`frontend/tests/unit/canvas/self-check-cards.test.ts`).
- [x] Reads at 375 px, light and dark.
- [x] Reduced motion handled.

## Build plan
Model `models/self-check-cards.ts`, component `primitives/self-check-cards.tsx`. Registration is done by the orchestrator.
