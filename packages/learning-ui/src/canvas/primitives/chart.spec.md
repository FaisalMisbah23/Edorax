---
artifact: canvas-spec
course: shared (research and finance lessons)
chapter: shared primitive
slug: chart
version: 1
owner: interactive-canvas-builder
---

# Canvas spec: Chart

## Teaching claim
A number you guessed first sticks better than a number you only read. Seeing your guess next to the real data shows how far your belief was from it.

## Why a canvas
A static chart is read and forgotten. Guess mode makes the learner commit to a split, a bar or the rest of a trend before the data appears.

## Model
- Inputs: `chart` (pie, bar, line), `mode` (view, guess), the data (`slices`, or `categories` plus `series`), `guess: { series, from }` for bar and line, optional `yMax`, `tolerance`, `prefix`, `unit`, `valueLabel`, `hint`, `answerNote`, `source`.
- Outputs: the picture, and after a reveal the miss per item and the average miss.
- Rule: `pieShares` turns slice values into whole percents that add to 100. `startGuess` seeds a pie with an even split and bar or line guesses with the last known value. `setGuess` clamps to the axis and rounds to its step. A pie guess must total 100 before `revealGuess`. `scoreGuess` takes the mean absolute miss; it is "Close" when that is at most `tolerance` (default 5 points for a pie, a tenth of the axis otherwise).
- `checkChart` (also run by `chartDataSchema`) rejects duplicate ids, unknown `guess.series`, a value count that does not match the categories, counts out of range, `yMax` below the data, a line guess with no known point, and more than 12 points to guess.
- Limitations: one y axis from 0; no negative values; one series is guessed at a time.

## Rendering
- Inline SVG, `viewBox` 420 wide. Pie: one pie with a legend on the right; after the reveal, "Your guess" and "Real split" side by side. Bar: grouped bars, 2 to 8 categories, 1 to 3 series. Line: 3 to 24 points, 2px lines, 9px markers, the guess area shaded.
- The guess is a dashed outline (bars) or a dashed line with hollow markers (line). Colour is never the only signal: the legend says "Your guess".
- Categorical colours in a fixed order: blue, amber, teal, pink, violet (and slate for a sixth pie slice), `-600` in light and `-400` in dark.
- Under the picture: one slider row per guess (label, minus, slider, plus, value), the pie total, the misses after the reveal, the answer note, the source.

## Controls
Reveal before, Again after. Sliders and 44px steppers for every guess; on bar and line a drag on the plot sets the nearest hidden value too.

## Visualisation
Banner: accent before the reveal, good when close, warn when not. Never red.

## Accessibility
Real buttons and range inputs, all keyboard reachable. An `aria-live="polite"` line says what changed ("Jul guess: $64k.", the verdict). A visually hidden table holds the data, with hidden values marked until the reveal. The reveal fade is off under `prefers-reduced-motion`.

## Acceptance criteria
- [x] The model is tested (`frontend/tests/unit/canvas/chart.test.ts`).
- [ ] Checked by eye at 375px in light and dark (not done yet).

## Build plan
Model `models/chart.ts` (`chartDataSchema`, `ChartData`, `checkChart`), component `primitives/chart.tsx` (`Chart`). Registration in `portable.ts` and `InteractiveCanvas.tsx` is done by the orchestrator.
