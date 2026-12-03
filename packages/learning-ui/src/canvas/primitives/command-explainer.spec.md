---
artifact: canvas-spec
course: shared
chapter: shared primitive
slug: command-explainer
version: 1
owner: interactive-canvas-builder
---

# Canvas spec: Command explainer

## Teaching claim
A long command is a list of small parts, and each part does one thing.

## Why a canvas
A table of flags is far from the command itself. Here the learner taps the part inside the real command line and reads what it does.

## Model
- Inputs: optional `prompt` (such as "$"), 1 to 16 `parts` (`text`, `explain`, optional `kind` of command, flag, argument, pipe, path or other, optional `tight`), optional `output`, optional `label`, optional `examples` (up to 5 more commands, each with `label`, `parts`, optional `prompt` and `output`).
- The command shown is the parts joined by single spaces. A part with `tight: true` joins the part before it with no space (for `-xzvf`).
- Pure functions in `models/command-explainer.ts`: `commandViews`, `commandLine`, `kindName`, `explainLine`, `movePart`, `checkCommandExplainer`.

## Rendering
- HTML in a monospace pane that uses the `--code-*` tokens, like the terminal block.
- Each part is a button. Its underline colour shows its kind. Pipes have a dotted underline; "other" and parts with no kind have a dashed one.
- Optional output shows under the command, in the same pane.
- The command scrolls sideways inside its own pane on a phone.

## Controls
- Tap a part to explain it. Left and Right arrows move between parts; Home and End jump to the ends.
- "Explain all" (a toggle) lists every part in order. Tapping an item in the list selects that part.
- With examples, a segmented control (a row of radio pills) switches the command.

## Visualisation
- The selected part has a blue ring and fill.
- The explanation shows the part, its kind as a word in brackets, then what it does: "`-r` (flag): copy folders and everything inside them."

## Edge cases
- 16 parts or a long path: the pane scrolls sideways.
- No kind: the explanation leaves out the bracket.

## Accessibility
- The parts are a `role="toolbar"` with a roving tabindex: one Tab stop, arrows inside.
- Each part button has `aria-pressed` and a label with its kind. Targets are 44px on touch.
- An `aria-live="polite"` line reads the selected part and its explanation.
- Colour changes are off under `prefers-reduced-motion`.

## Acceptance criteria
- [x] Model tested (`frontend/tests/unit/canvas/command-explainer.test.ts`).
- [x] Reads at 375px.
- [x] Light and dark themes through app tokens.
