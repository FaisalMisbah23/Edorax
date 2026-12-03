---
artifact: canvas-spec
course: shared
chapter: shared primitive
slug: scale-picker
version: 1
owner: interactive-canvas-builder
---

# Canvas spec: Scale picker

## Teaching claim
The right amount of something (effort, detail, politeness) depends on the situation. Seeing each level side by side, with its likely result, makes the choice obvious.

## Why a canvas
Prose can list the levels, but the learner only feels the difference when they tap from one level to the next and see the example and its result change in place.

## Data (```canvas fence, `renderer: scale-picker`)
- `title`, `purpose` (optional), `limits`.
- `ends: [left, right]`, at most 24 characters each.
- `frame?`: label over the example panel ("Your message"). `code?`: true shows the example in a monospace panel.
- `keys?: { good?, weak?, bad? }`: legend words for the marks. Without keys, a default legend is shown for the mark kinds used.
- `note?`: one small line under the picture.
- `points` (3 to 7): `label` (18), `text` (320, may hold `[[good:words]]`, `[[weak:words]]`, `[[bad:words]]`), `result` (160), `mood: good | weak | bad`.
- `situations` (1 to 6): `label?` (40), `prompt` (220), `best: [point indexes from 0]`, `why` (260).

```canvas
renderer: scale-picker
title: Message tone
limits: Two situations only. Real readers vary.
ends: [More blunt, More polite]
frame: Your message
keys: { good: Clear ask, weak: Hedging, bad: Harsh }
points:
  - { label: Blunt, text: "[[bad:Release is late. Not my problem.]]", result: They feel blamed., mood: bad }
  - { label: Direct, text: "The release moves to Thursday. [[good:Can you tell the client?]]", result: Fast and clear., mood: good }
  - { label: Over-polite, text: "[[weak:So sorry to bother you,]] there might be a delay?", result: They are not sure what to do., mood: weak }
situations:
  - { label: To a teammate, prompt: Your teammate needs to know the release is late. How do you say it?, best: [1], why: A teammate wants the facts and the ask. }
```

## Model (`models/scale-picker.ts`)
- State: `point` (looked at), `situation`, `chosen`, `picks` (first choice per situation).
- `explorePoint` clamps to the scale. `choosePoint` records the looked-at point once per situation. `nextSituation` moves on only after a choice and resets the view to the first point. `scaleTally` counts first picks that fit.
- `towardEnd` names the end to move toward after a pick that does not fit. `parseMarks` splits marked text; unknown marks stay plain.
- `checkScalePicker` reports counts, best indexes out of range or repeated, a best list that covers every point, broken marks, duplicate labels and text over the limits.

## Rendering
HTML inside `BeatFrame`: situation prompt, the scale (a radiogroup of dots on a line, ends under it), the example panel with marked words, "What happens" with a mood icon and word, the legend, then feedback. After a choice the best zone gets a dashed green outline and "Best" / "Your pick" tags. The end view lists each situation with the pick.

## Visualisation
Accent blue for the looked-at point. Good fit is green; a pick that does not fit is amber with "Not quite. Move toward ...", never red. Marks have a background and a distinct underline style (solid, dashed, wavy) plus a legend, so colour is never the only signal. The red mark is only for example content marked `bad`, never for the learner's answer.

## Accessibility
Points are real buttons with `role="radio"`, roving tabindex, arrow keys, Home and End. All targets are at least 44 px. An `aria-live="polite"` line reads the example and result when a point changes, and the feedback after a choice. Focus moves to the next action after Choose, Next and Again. The dot scale transition is off under `prefers-reduced-motion`.

## Acceptance criteria
- [x] Model tested (`frontend/tests/unit/canvas/scale-picker.test.ts`).
- [x] Reads at 375 px; 7 short labels fit (labels wrap).
- [x] Light and dark through app tokens.
- [ ] Registration in `portable.ts` and `InteractiveCanvas.tsx` (done by the orchestrator).
