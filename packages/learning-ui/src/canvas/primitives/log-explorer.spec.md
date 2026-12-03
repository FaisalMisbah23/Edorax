---
artifact: canvas-spec
course: shared
chapter: shared primitive
slug: log-explorer
version: 1
owner: interactive-canvas-builder
---

# Canvas spec: Log explorer

## Teaching claim
The cause of an incident is usually the first unusual line, not the loudest one. Filters and search help you find it.

## Why a canvas
Reading a pasted log does not train the habit of narrowing it. Here the learner filters, searches and picks the line, then sees if it was right.

## Model
- Inputs: 3 to 80 log lines (`id`, `time`, `level` of error, warn, info or debug, `source`, `text`), a question with 1 to 3 answer line ids and a `why`, an optional `hint`.
- Pure functions in `models/log-explorer.ts`: `levelCounts`, `presentLevels`, `logSources`, `lineMatches`, `filterLines`, `toggleLevel`, `highlightPieces`, `togglePick`, `gradePicks`, `checkLogExplorer`.
- Search is case-insensitive and matches the line text and the source.
- Picks: at most as many as there are answer lines. When full, a new pick replaces the oldest one.

## Rendering
- HTML, not SVG: the log is text. The lines sit in a monospace pane that uses the `--code-*` tokens, like the terminal block.
- Long lines scroll sideways inside the pane. The pane also scrolls down after about 26rem.
- Above the pane: the question, level chips with counts, a search box, and a source filter (only when there are 2 or more sources).

## Controls
- Before Check: "Check" and "Show answer".
- After a wrong check: "Try again" (keeps the right picks) and "Show answer".
- After a right check or Show answer: "Again" (clears picks and filters).
- Show answer clears the filters, so the answer lines can be seen.

## Visualisation
- Your pick: blue, with the label "Your pick".
- Right line: green, label "Right line". Wrong pick: amber, label "Not this one". Shown answer: green, label "Answer".
- Level names always show as text. Red is used only for the ERROR level name.
- Search matches have a yellow mark.

## Edge cases
- No lines match: the pane says "No lines match. Clear the search or turn a level back on."
- Check with no picks: nothing is graded. The live line says to pick a line first.

## Accessibility
- Every line is a real button with `aria-pressed` and a full text label. Up and Down arrows move between lines; Home and End jump to the ends.
- Level chips are toggle buttons. The search box and source filter have visible labels.
- Targets are 44px on touch. An `aria-live="polite"` line says what changed (filter count, pick, result).
- Colour changes are off under `prefers-reduced-motion`.

## Acceptance criteria
- [x] Model tested (`frontend/tests/unit/canvas/log-explorer.test.ts`).
- [x] Reads at 375px: long lines scroll inside the pane, not the page.
- [x] Light and dark themes through app tokens.
