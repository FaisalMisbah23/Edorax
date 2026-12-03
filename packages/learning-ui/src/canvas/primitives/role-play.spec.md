---
artifact: canvas-spec
course: shared
chapter: shared primitive
slug: role-play
version: 1
owner: interactive-canvas-builder
---

# Canvas spec: Role-play

## Teaching claim
How you reply changes where a conversation goes. Practise the reply before the real talk.

## Why a canvas
Reading good and bad replies does not make the learner choose one. A scripted talk with a character makes them commit to a reply, see why it was strong or weak, and hear what the other person says next.

## Model
- Inputs: `character {name, role}`, `learnerRole`, optional `goal`, `start`, and `nodes` (2 to 30). A node has `says` and either 2 to 4 `choices` (`text`, `next`, `tone` good, okay or weak, `feedback`) or an `ending` (`verdict`, `tone` good or warn, `summary`).
- State: the list of picks (`steps`). The current node, the transcript and the tally are derived from it.
- Rules: `pickChoice` adds a pick (ignored at an ending or for a bad index). `backOneStep` removes the last pick. `tallyReplies` counts strong, okay and weak replies. `matchChoice(said, choices)` scores each reply by word overlap (Dice score on content words, filler and plural s dropped) and returns null below 0.34 or when the top two are within 0.1.
- `checkRolePlay` reports: unknown start, unknown `next`, dead ends, nodes with both choices and an ending, wrong choice counts, repeated choice text, unreachable nodes, nodes with no path to an ending, and a script with no ending. (Node ids are map keys, so YAML itself rejects a repeated id.)
- Limitations: a fixed script. Real people do not answer from three lines. Voice matching is word overlap, not meaning.

## Rendering
- HTML, not SVG: chat bubbles must wrap long text on a 375 px phone.
- Header: initials, name, role, the learner's role. Optional goal line.
- Transcript (`role="log"`, scrolls, keyboard focusable): character bubbles left, learner bubbles right in the accent colour, each learner bubble followed by a tone chip ("Strong reply", "Okay", "Weak reply") and the feedback.
- Choices: full-width buttons under the transcript.
- Ending: a card with the verdict, summary, and a count of each reply tone.
- Controls row: "Back one step", "Try again" at the end, "Read aloud" toggle.

## Voice
- "Read aloud" speaks each new character line with `speechSynthesis`. Hidden when not supported. Speech is cancelled when turned off and on unmount.
- "Answer by voice" uses `SpeechRecognition` or `webkitSpeechRecognition`. Hidden when not supported. It shows what it heard, then picks the closest reply or says that nothing matched well enough and asks the learner to tap.
- All speech APIs are detected in an effect after mount, so `renderToString` and the first client render show the plain chat.

## Visualisation
Strong is green, okay is blue, weak is amber. Never red. Every tone has a text label. A losing ending is amber ("warn").

## Accessibility
Real buttons, at least 44 px. One `aria-live="polite"` line reads the tone, the feedback and the character's next line. Focus moves to the first reply after each pick. New bubbles fade in only under `motion-safe`; the log scroll is instant under reduced motion.

## Acceptance criteria
- [x] Model tested (`frontend/tests/unit/canvas/role-play.test.ts`).
- [x] Reads at 375 px, light and dark (theme tokens only, no hex).
- [x] Server render works with no speech APIs.
- [ ] Voice tested by hand in Chrome and Safari (not done yet).

## Build plan
Model `models/role-play.ts`, component `primitives/role-play.tsx`. Registration in `InteractiveCanvas` and `PORTABLE_CANVAS_RENDERERS` is done by the orchestrator.
