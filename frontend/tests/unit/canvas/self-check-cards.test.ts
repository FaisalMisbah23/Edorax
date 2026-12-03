import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  checkSelfCheckCards,
  currentCardId,
  gradeCard,
  isRoundDone,
  revealCard,
  reviewNotYet,
  selfCheckCardsDataSchema,
  startSelfCheck,
  type SelfCheckCardsData,
  type SelfCheckState,
} from "@buildment/learning-ui/canvas/models/self-check-cards";
import { SelfCheckCards } from "@buildment/learning-ui/canvas/primitives/self-check-cards";

const raw = {
  title: "HTTP status codes",
  limits: "Recall on a card is not the same as using it at work.",
  deckLabel: "Status codes",
  cards: [
    { id: "200", front: "What does 200 mean?", back: "OK. The request worked." },
    { id: "404", front: "What does 404 mean?", back: "Not found.", hint: "The page is missing." },
    { id: "500", front: "What does 500 mean?", back: "Server error." },
  ],
};
const data: SelfCheckCardsData = selfCheckCardsDataSchema.parse(raw);

const answer = (s: SelfCheckState, knew: boolean) => gradeCard(revealCard(s), knew);

describe("self-check schema", () => {
  it("parses a good deck", () => {
    expect(data.purpose).toBe("");
    expect(data.cards[1].hint).toBe("The page is missing.");
  });

  it("rejects one card, too many cards and an empty back", () => {
    expect(selfCheckCardsDataSchema.safeParse({ ...raw, cards: raw.cards.slice(0, 1) }).success).toBe(false);
    const many = Array.from({ length: 21 }, (_, i) => ({ id: `c${i}`, front: "f", back: "b" }));
    expect(selfCheckCardsDataSchema.safeParse({ ...raw, cards: many }).success).toBe(false);
    expect(selfCheckCardsDataSchema.safeParse({ ...raw, cards: [raw.cards[0], { id: "x", front: "f", back: "" }] }).success).toBe(false);
  });
});

describe("self-check queue", () => {
  it("needs the answer shown before grading", () => {
    const s = startSelfCheck(data.cards);
    expect(s).toEqual({ queue: ["200", "404", "500"], index: 0, revealed: false, known: [], notYet: [], round: 1 });
    expect(gradeCard(s, true)).toBe(s);
    const r = revealCard(s);
    expect(r.revealed).toBe(true);
    expect(revealCard(r)).toBe(r);
  });

  it("runs a round, then reviews only the not yet cards", () => {
    let s = startSelfCheck(data.cards);
    s = answer(s, true);
    s = answer(s, false);
    expect(currentCardId(s)).toBe("500");
    s = answer(s, false);
    expect(isRoundDone(s)).toBe(true);
    expect(currentCardId(s)).toBeNull();
    expect(s.known).toEqual(["200"]);
    expect(s.notYet).toEqual(["404", "500"]);
    expect(answer(s, true)).toEqual(s);

    const review = reviewNotYet(s);
    expect(review).toEqual({ queue: ["404", "500"], index: 0, revealed: false, known: [], notYet: [], round: 2 });
    const done = answer(answer(review, true), true);
    expect(done.known).toEqual(["404", "500"]);
    expect(reviewNotYet(done)).toBe(done);
  });

  it("does not start a review before the round ends", () => {
    const s = answer(startSelfCheck(data.cards), false);
    expect(reviewNotYet(s)).toBe(s);
  });
});

describe("checkSelfCheckCards", () => {
  it("accepts a good deck", () => {
    expect(checkSelfCheckCards(data)).toEqual([]);
  });

  it("flags duplicate ids, empty text, same front and back, and the count", () => {
    const problems = checkSelfCheckCards({
      cards: [
        { id: "a", front: "Q", back: "q" },
        { id: "a", front: " ", back: "B" },
      ],
    }).join("\n");
    expect(problems).toContain("card a: front and back are the same");
    expect(problems).toContain("card a: duplicate id");
    expect(problems).toContain("card a front: empty");
    expect(checkSelfCheckCards({ cards: [{ id: "a", front: "Q", back: "A" }] })).toContain("1 cards, need 2 to 20");
  });
});

describe("self-check canvas", () => {
  it("server-renders the first card front, progress and the show answer button", () => {
    const html = renderToString(createElement(SelfCheckCards, data)).replaceAll("<!-- -->", "");
    expect(html).toContain("What does 200 mean?");
    expect(html).toContain("Card 1 of 3");
    expect(html).toContain("Status codes");
    expect(html).toContain("Show answer");
    expect(html).toContain('aria-live="polite"');
    expect(html).not.toContain("OK. The request worked.");
    expect(html.match(/<button/g)?.length).toBe(1);
  });
});
