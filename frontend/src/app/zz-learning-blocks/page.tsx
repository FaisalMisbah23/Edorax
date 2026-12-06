import { ChapterMdx } from "@/mdx/compile";

// Dev-only specimen sheet of the general-purpose canvas renderers, like
// /zz-diagram-gallery. Public, no auth, no data. Each example is a ```canvas
// fence that goes through the real chapter pipeline (transformVisualFences,
// then <InteractiveCanvas renderer=...>). See docs/interactive-learning-blocks.md.

const T = "```";

const SOURCE = `## Architecture

${T}canvas
renderer: architecture
title: Web app with a load balancer
limits: One region only. It leaves out DNS, backups and monitoring.
nodes:
  - { id: users, type: client, label: Users }
  - { id: cdn, type: cdn, label: CDN, tech: CloudFront, desc: Serves images and scripts from a server near the user. }
  - { id: lb, type: balancer, label: Load balancer, tech: ALB, desc: Spreads requests across the app servers and skips one that is down. }
  - { id: app1, type: compute, label: App server 1, tech: Node.js }
  - { id: app2, type: compute, label: App server 2, tech: Node.js }
  - { id: cache, type: cache, label: Cache, tech: Redis }
  - { id: db, type: database, label: Managed database, tech: PostgreSQL, desc: Keeps users and orders. One writer, daily backups. }
  - { id: mail, type: external, label: Email service }
edges:
  - { from: users, to: cdn, label: HTTPS }
  - { from: cdn, to: lb, label: cache miss }
  - { from: lb, to: app1 }
  - { from: lb, to: app2 }
  - { from: app1, to: cache }
  - { from: app2, to: cache }
  - { from: app1, to: db, label: SQL }
  - { from: app2, to: db, label: SQL }
  - { from: app2, to: mail }
groups:
  - { id: private, label: Private subnet, members: [app1, app2] }
  - { id: data, label: Data subnet, members: [cache, db] }
  - { id: vpc, label: VPC 10.0.0.0/16, members: [lb, private, data] }
${T}

## Chart

${T}canvas
renderer: chart
title: Online sales catch up
limits: Made-up shop data. One year only.
chart: line
mode: guess
prefix: "$"
unit: k
categories: [Jan, Feb, Mar, Apr, May, Jun, Jul, Aug]
series:
  - { id: online, label: Online, values: [42, 45, 51, 48, 56, 61, 64, 70] }
  - { id: store, label: In store, values: [58, 55, 57, 60, 59, 62, 60, 58] }
guess: { series: online, from: 6 }
answerNote: Online kept growing and passed in-store sales in July.
source: Example data
${T}

${T}canvas
renderer: chart
title: Where the monthly budget goes
limits: One example budget. Your split depends on where you live.
chart: pie
unit: "%"
slices:
  - { id: needs, label: Needs, value: 50 }
  - { id: wants, label: Wants, value: 30 }
  - { id: save, label: Savings, value: 20 }
${T}

## Guess, then reveal

${T}canvas
renderer: guess-reveal
title: Guess the number
limits: Rounded numbers. A real line rarely reaches its full speed.
questions:
  - { question: "You download a 1 GB file on a 100 Mbit/s line. How many seconds, at best?", min: 0, max: 300, step: 5, unit: " s", answer: 80, tolerance: 10, explanation: "1 GB is 8,000 megabits. 8,000 divided by 100 is 80 seconds." }
${T}

## Scale picker

${T}canvas
renderer: scale-picker
title: Message tone
limits: Two situations only. Real readers vary.
ends: [More blunt, More polite]
frame: Your message
keys: { good: Clear ask, weak: Hedging, bad: Harsh }
points:
  - { label: Blunt, text: "[[bad:Release is late. Not my problem.]]", result: They feel blamed., mood: bad }
  - { label: Direct, text: "It moves to Thursday. [[good:Can you tell the client?]]", result: Fast and clear., mood: good }
  - { label: Over-polite, text: "[[weak:So sorry to bother you,]] maybe a delay?", result: They are not sure what to do., mood: weak }
situations:
  - { label: To a teammate, prompt: Your teammate needs to know the release is late. How do you say it?, best: [1], why: A teammate wants the facts and the ask. }
${T}

## Log explorer

${T}canvas
renderer: log-explorer
title: Find the first failure
limits: A real log has thousands of lines.
lines:
  - {id: l1, time: "14:09:41", level: info, source: deploy, text: checkout v2.3 rolled out}
  - {id: l2, time: "14:09:50", level: debug, source: checkout, text: pool size 20}
  - {id: l3, time: "14:09:58", level: error, source: checkout, text: "db pool exhausted: 20 of 20 in use"}
  - {id: l4, time: "14:10:02", level: error, source: web, text: POST /checkout 500 5012ms}
  - {id: l5, time: "14:10:03", level: warn, source: web, text: retrying request}
question: {prompt: Which line shows the real cause?, answer: [l3], why: The pool ran out first. The 500 errors come after it.}
${T}

## Command explainer

${T}canvas
renderer: command-explainer
title: Read a copy command
limits: Only the common flags.
prompt: "$"
parts:
  - {text: cp, kind: command, explain: Copy files.}
  - {text: "-r", kind: flag, explain: Copy folders and everything inside them.}
  - {text: notes/, kind: path, explain: The folder to copy.}
  - {text: backup/, kind: path, explain: Where the copy goes.}
${T}

## Role-play

${T}canvas
renderer: role-play
title: Calm an upset customer
limits: A real customer does not pick from three lines.
character: { name: Sara Khan, role: Customer }
learnerRole: You, the support agent
goal: Keep Sara as a customer.
start: open
nodes:
  open:
    says: My order is two weeks late.
    choices:
      - { text: I am sorry. Let me check it now., next: happy, tone: good, feedback: You own the problem. }
      - { text: Delays happen., next: lost, tone: weak, feedback: This brushes her off. }
  happy: { says: Thank you., ending: { verdict: Customer kept, tone: good, summary: You said sorry, then acted. } }
  lost: { says: I want to cancel., ending: { verdict: Customer lost, tone: warn, summary: She felt ignored. } }
${T}

## Self-check cards

${T}canvas
renderer: self-check-cards
title: HTTP status codes
limits: Recall on a card is not the same as using it at work.
deckLabel: Status codes
cards:
  - { id: "200", front: What does 200 mean?, back: OK. The request worked. }
  - { id: "404", front: What does 404 mean?, back: Not found., hint: The page is missing. }
  - { id: "500", front: What does 500 mean?, back: Server error. The server failed. }
${T}
`;

export default function LearningBlocksGalleryPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold">General learning blocks</h1>
      <div className="mt-6">
        <ChapterMdx source={SOURCE} />
      </div>
    </main>
  );
}
