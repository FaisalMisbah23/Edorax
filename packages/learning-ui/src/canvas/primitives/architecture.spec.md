---
artifact: canvas-spec
course: shared (general-purpose renderer)
chapter: shared primitive
slug: architecture
version: 1
owner: interactive-canvas-builder
---

# Canvas spec: Architecture

## Teaching claim
A system is easier to understand when you can see its parts, which way traffic goes, and what sits inside which network, and when you can ask any part "what do you do and who do you talk to?".

## Why a canvas
A static picture shows the boxes but not the questions a learner has about them. A PNG also cannot be changed, searched or checked. Here the diagram is data in the chapter (stored in the database as code), so an author or the course agent can write it, change one part, and the reader always draws it sharp.

## Model
- Inputs: `nodes` (2 to 30 parts: `id`, `type`, `label`, optional `tech`, `desc`, `x`, `y`), `edges` (up to 60 arrows: `from`, `to`, optional `label`), `groups` (up to 12 dashed boxes: `id`, `label`, `members`, which may be other groups), `flow` (moving dots, default on).
- Types: the lab roles (`client`, `dns`, `cdn`, `firewall`, `limiter`, `balancer`, `gateway`, `compute`, `function`, `worker`, `cache`, `database`, `nosql`, `search`, `queue`, `stream`, `storage`) plus `external` for a service you do not run. The icons are the lab's `Glyph`, so diagrams and design labs look the same.
- Layout (`layoutArchitecture`): columns follow the arrows (longest path from a part with no incoming arrow), each column is centred, parts of one group stay together. Fixed `x` and `y` (grid units) win. Card width grows with the name, so text never leaves a card.
- `checkArchitecture` refuses: an id used twice, an arrow to a part that does not exist, an arrow to itself, a group member that does not exist, a part in two groups, a group inside itself, only one of `x` and `y`. The reader shows the quiet fallback for any of these; the console lists the problems in development.
- Limitations: no curved routing around boxes; a busy diagram can still cross lines. Fix it with `x` and `y`, or split it.

## Rendering
- Primary: inline SVG, viewBox fitted to the diagram. It shrinks to fit the panel down to about 62%, then scrolls sideways inside the panel (never the page).
- Theme-aware: card, border and text use the app tokens; part families use one Tailwind hue each with a dark variant.

## Controls
- Tap or Enter on a part: select it. Unrelated parts and arrows fade; the panel under the picture says what it does, what it gets traffic from and what it sends to.
- Drag a part (pointer) or Shift + arrow keys (keyboard): move it. "Reset layout" puts it back. "Copy code" copies the diagram with the new `x` and `y`, for an author to paste into the chapter.
- "Show traffic": moving dots on the arrows. Off under `prefers-reduced-motion` and while dragging.

## Accessibility
The SVG is `role="img"` with a text alternative from `describeArchitecture` (every part, group and arrow in words). Each part is a focusable button with its name, type and technology. A polite live line reads the selection and moves.

## Acceptance criteria
- [x] Model tested (`frontend/tests/unit/canvas/architecture.test.ts`).
- [x] Long names fit their cards.
- [x] Works at 375 px (scrolls inside the panel) and in dark mode.
- [x] Broken data never draws a half diagram.

## Example
```canvas
renderer: architecture
title: Web app with a load balancer
limits: One region only. It leaves out DNS, backups and monitoring.
nodes:
  - { id: users, type: client, label: Users }
  - { id: lb, type: balancer, label: Load balancer, tech: ALB }
  - { id: app1, type: compute, label: App server 1, tech: Node.js }
  - { id: app2, type: compute, label: App server 2, tech: Node.js }
  - { id: db, type: database, label: Managed database, tech: PostgreSQL, desc: Keeps orders and users. One writer. }
edges:
  - { from: users, to: lb, label: HTTPS }
  - { from: lb, to: app1 }
  - { from: lb, to: app2 }
  - { from: app1, to: db, label: SQL }
  - { from: app2, to: db, label: SQL }
groups:
  - { id: vpc, label: VPC, members: [lb, app1, app2, db] }
```
