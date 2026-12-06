import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  backOneStep,
  checkRolePlay,
  currentNodeId,
  isRolePlayOver,
  matchChoice,
  pickChoice,
  rolePlayDataSchema,
  speechWords,
  startRolePlay,
  tallyReplies,
  transcript,
  type RolePlayData,
} from "@buildment/learning-ui/canvas/models/role-play";
import { RolePlay } from "@buildment/learning-ui/canvas/primitives/role-play";

const raw = {
  title: "Calm an upset customer",
  limits: "A real customer does not pick from three lines.",
  character: { name: "Sara Khan", role: "Customer" },
  learnerRole: "You, the support agent",
  goal: "Keep Sara as a customer.",
  start: "open",
  nodes: {
    open: {
      says: "My order is two weeks late and nobody answers my emails.",
      choices: [
        { text: "I am sorry. Let me check your order right now.", next: "check", tone: "good", feedback: "You own the problem and act." },
        { text: "Can you send me your order number?", next: "check", tone: "okay", feedback: "Useful, but it skips the apology." },
        { text: "Delays happen with every shop.", next: "angry", tone: "weak", feedback: "This brushes off her problem." },
      ],
    },
    check: {
      says: "Fine. It is order 4471.",
      choices: [
        { text: "It ships today and I will refund the delivery fee.", next: "happy", tone: "good", feedback: "A clear fix and a fair gesture." },
        { text: "It should arrive soon.", next: "angry", tone: "weak", feedback: "Vague. She needs a date." },
      ],
    },
    angry: { says: "I want to cancel.", ending: { verdict: "Customer lost", tone: "warn", summary: "She felt ignored." } },
    happy: { says: "Thank you. That helps.", ending: { verdict: "Customer kept", tone: "good", summary: "You said sorry, then fixed it." } },
  },
};
const data: RolePlayData = rolePlayDataSchema.parse(raw);

describe("role-play schema", () => {
  it("parses a good script and keeps extra keys", () => {
    const parsed = rolePlayDataSchema.parse({ ...raw, extra: 1 });
    expect(parsed.purpose).toBe("");
    expect((parsed as Record<string, unknown>).extra).toBe(1);
  });

  it("rejects a bad tone, too few choices, one node and a missing limits", () => {
    const badTone = structuredClone(raw);
    (badTone.nodes.open.choices[0] as { tone: string }).tone = "great";
    expect(rolePlayDataSchema.safeParse(badTone).success).toBe(false);
    const oneChoice = structuredClone(raw);
    oneChoice.nodes.check.choices = oneChoice.nodes.check.choices.slice(0, 1);
    expect(rolePlayDataSchema.safeParse(oneChoice).success).toBe(false);
    expect(rolePlayDataSchema.safeParse({ ...raw, nodes: { open: raw.nodes.angry }, start: "open" }).success).toBe(false);
    expect(rolePlayDataSchema.safeParse({ ...raw, limits: "" }).success).toBe(false);
  });
});

describe("role-play state", () => {
  it("walks a path, builds the transcript and tallies the replies", () => {
    let s = startRolePlay();
    expect(currentNodeId(data, s)).toBe("open");
    s = pickChoice(data, s, 1);
    expect(currentNodeId(data, s)).toBe("check");
    s = pickChoice(data, s, 0);
    expect(currentNodeId(data, s)).toBe("happy");
    expect(isRolePlayOver(data, s)).toBe(true);
    expect(tallyReplies(data, s)).toEqual({ good: 1, okay: 1, weak: 0 });
    const t = transcript(data, s);
    expect(t.map((m) => m.who)).toEqual(["character", "learner", "character", "learner", "character"]);
    expect(t[1]).toMatchObject({ tone: "okay", text: "Can you send me your order number?" });
    expect(t[4].text).toBe("Thank you. That helps.");
  });

  it("ignores picks at an ending or out of range", () => {
    const end = pickChoice(data, startRolePlay(), 2);
    expect(isRolePlayOver(data, end)).toBe(true);
    expect(pickChoice(data, end, 0)).toBe(end);
    const s = startRolePlay();
    expect(pickChoice(data, s, 9)).toBe(s);
  });

  it("goes back one step so the last reply can be tried again", () => {
    const s = pickChoice(data, pickChoice(data, startRolePlay(), 0), 1);
    const back = backOneStep(s);
    expect(currentNodeId(data, back)).toBe("check");
    expect(backOneStep(startRolePlay()).steps).toEqual([]);
  });
});

describe("matchChoice", () => {
  const choices = data.nodes.open.choices ?? [];
  it("picks the reply the learner said, even loosely", () => {
    expect(matchChoice("I'm so sorry, let me check your order now", choices).index).toBe(0);
    expect(matchChoice("could you send your order number please", choices).index).toBe(1);
    expect(matchChoice("well, delays happen at every shop", choices).index).toBe(2);
  });

  it("returns null for silence, unrelated words or an even split", () => {
    expect(matchChoice("", choices).index).toBeNull();
    expect(matchChoice("what a lovely sunny afternoon", choices).index).toBeNull();
    expect(matchChoice("order", [{ text: "check order" }, { text: "order now" }]).index).toBeNull();
  });

  it("drops filler words and plural s", () => {
    expect(speechWords("Um, the orders, you know!")).toEqual(["order", "know"]);
  });
});

describe("checkRolePlay", () => {
  it("accepts a good script", () => {
    expect(checkRolePlay(data)).toEqual([]);
  });

  it("flags unknown ids, dead ends, unreachable nodes and loops with no ending", () => {
    const problems = checkRolePlay({
      start: "a",
      nodes: {
        a: {
          says: "Hi",
          choices: [
            { text: "Go on", next: "b", tone: "good", feedback: "ok" },
            { text: "Go on", next: "ghost", tone: "weak", feedback: "no" },
          ],
        },
        b: { says: "Stuck" },
        c: { says: "Alone", ending: { verdict: "End", tone: "good", summary: "Done" } },
        d: {
          says: "Loop",
          choices: [
            { text: "x", next: "d", tone: "okay", feedback: "f" },
            { text: "y", next: "d", tone: "okay", feedback: "f" },
          ],
        },
      },
    }).join("\n");
    expect(problems).toContain("node a choice 2: unknown next node ghost");
    expect(problems).toContain("node a choice 2: same text as another choice");
    expect(problems).toContain("node b: dead end");
    expect(problems).toContain("node c: unreachable from start");
    expect(problems).toContain("node d: unreachable from start");
    expect(problems).toContain("node a: no path from here to an ending");
  });

  it("flags an unknown start and a node with both choices and an ending", () => {
    const both = structuredClone(data);
    both.nodes.happy.choices = both.nodes.check.choices;
    expect(checkRolePlay(both).join("\n")).toContain("node happy: has both choices and an ending");
    expect(checkRolePlay({ ...data, start: "nope" })).toContain("start: unknown node nope");
  });
});

describe("role-play canvas", () => {
  it("server-renders the first line, the replies and no voice buttons", () => {
    const html = renderToString(createElement(RolePlay, data)).replaceAll("<!-- -->", "");
    expect(html).toContain("My order is two weeks late");
    expect(html).toContain("You, the support agent");
    expect(html).toContain("Your goal: </span>Keep Sara as a customer.");
    expect(html).toContain("Delays happen with every shop.");
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("What this picture leaves out");
    expect(html).not.toContain("Answer by voice");
    expect(html).not.toContain("Read aloud");
    expect(html.match(/<button/g)?.length).toBe(3);
  });
});
