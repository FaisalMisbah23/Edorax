---
artifact: canvas-spec
course: shared
chapter: shared primitive
slug: guess-reveal
version: 1
owner: interactive-canvas-builder
---

# Canvas spec: Guess, then reveal

## Teaching claim
Guessing a number before you see it makes the real number stick, and shows how far your own sense of scale is off.

## Why a canvas
A number read in prose is forgotten. A number you guessed, then saw next to your guess on the same line, is remembered.

## Data (```canvas fence, `renderer: guess-reveal`)
Always a `questions` list of 1 to 6. A single question is a one-item list; then no "Question 1 of 1" line and no tally.
- `title`, `purpose` (optional), `limits`.
- Each question: `context?` (120), `question` (200), `min`, `max`, `step`, `unit?` (written right after the number: `"%"` gives 40%, `" ms"` gives 40 ms), `answer`, `tolerance` (a guess this close or closer counts as close), `explanation` (320), `source?` (80).

```canvas
renderer: guess-reveal
title: Guess the number
limits: Rounded numbers from one source each.
questions:
  - question: You download a 1 GB file on a 100 Mbit/s line. How many seconds, at best?
    min: 0
    max: 300
    step: 5
    unit: " s"
    answer: 80
    tolerance: 10
    explanation: 1 GB is 8,000 megabits. 8,000 divided by 100 is 80 seconds.
```

## Model (`models/guess-reveal.ts`)
- State: `index`, `guess`, `moved`, `locked`, `results` (guess and close per question).
- The slider starts at `min`. `lockGuess` is ignored until the slider was moved, so the learner must move it. `setGuess` is ignored after the lock. `snapGuess` keeps values on the step grid and avoids float noise.
- `gapSentence`: "You said 40%. The real number is 70%. You were 30 points low." A percent gap is in points; other gaps use the unit. Within the tolerance it adds "That counts as close."
- `checkGuessReveal` reports max not above min, a range that is not a whole number of steps, fewer than 4 or more than 1000 steps, an answer outside the line or equal to `min`, a tolerance of half the line or more, and text over the limits.

## Rendering
HTML question above an SVG number line (`viewBox` 420 by 196). Before the lock: banner, the big guess value, a blue marker. After the lock: the guess marker above the line, the real answer marker below, a dashed band for the tolerance, and the gap drawn between them. Under the picture: a range slider with - and + buttons (44 px), then the result panel with the gap sentence, explanation and source. Controls: Lock my guess, then Next question or See the tally, or Again.

## Visualisation
Close is green, far is amber, never red. The banner says "Close" or "Not quite", and the gap is always in words, so colour is never the only signal.

## Accessibility
Native range input with `aria-valuetext`. - and + buttons with labels. Pressing Lock before moving announces "Move the slider first." An `aria-live="polite"` line reads the guess, then the gap sentence, explanation and source. Focus moves to the next action after each button. The marker slide is off under `prefers-reduced-motion`.

## Acceptance criteria
- [x] Model tested (`frontend/tests/unit/canvas/guess-reveal.test.ts`).
- [x] Reads at 375 px; labels near the ends are kept inside the picture.
- [x] Light and dark through app tokens.
- [ ] Registration in `portable.ts` and `InteractiveCanvas.tsx` (done by the orchestrator).
