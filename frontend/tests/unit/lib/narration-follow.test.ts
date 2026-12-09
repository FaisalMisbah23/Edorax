import { describe, expect, it } from "vitest";
import { followScrollTarget, narratorOffset, type FollowBlock } from "@/lib/narration-follow";

const blocks: FollowBlock[] = [
  { top: 100, height: 100, weight: 100 },
  { top: 300, height: 0, weight: 40 }, // a code block: the voice only says a short pointer
  { top: 1000, height: 200, weight: 200 },
];

describe("narratorOffset", () => {
  it("starts at the first block and ends at the bottom of the last", () => {
    expect(narratorOffset(blocks, 0)).toBe(100);
    expect(narratorOffset(blocks, 1)).toBe(1200);
  });

  it("moves through a text block in step with its share of the audio", () => {
    // 50 of 340 weight units played: halfway through the first block.
    expect(narratorOffset(blocks, 50 / 340)).toBeCloseTo(150);
  });

  it("holds at the top of a code block instead of scrolling through all of it", () => {
    expect(narratorOffset(blocks, 120 / 340)).toBe(300);
    expect(narratorOffset(blocks, 139 / 340)).toBe(300);
  });

  it("keeps the fraction inside 0 to 1", () => {
    expect(narratorOffset(blocks, -3)).toBe(100);
    expect(narratorOffset(blocks, 7)).toBe(1200);
  });

  it("returns null when there is nothing to follow", () => {
    expect(narratorOffset([], 0.5)).toBeNull();
    expect(narratorOffset([{ top: 0, height: 10, weight: 0 }], 0.5)).toBeNull();
    expect(narratorOffset(blocks, Number.NaN)).toBeNull();
  });
});

describe("followScrollTarget", () => {
  const view = { viewport: 800, scrollHeight: 5000, inset: 88 };

  it("leaves the page alone while the voice is in the comfort band", () => {
    expect(followScrollTarget({ ...view, offset: 1300, scrollTop: 1000 })).toBeNull();
  });

  it("scrolls when the voice passes 60% of the screen, leaving it a quarter down the free space", () => {
    // free = 712, so the voice should land at 88 + 178 = 266 from the top.
    expect(followScrollTarget({ ...view, offset: 1600, scrollTop: 1000 })).toBe(1600 - 266);
  });

  it("scrolls back up when the voice is above the pinned player", () => {
    expect(followScrollTarget({ ...view, offset: 1040, scrollTop: 1000 })).toBe(1040 - 266);
  });

  it("never scrolls past the top or the bottom", () => {
    expect(followScrollTarget({ ...view, offset: 100, scrollTop: 900 })).toBe(0);
    expect(followScrollTarget({ ...view, offset: 4900, scrollTop: 1000 })).toBe(4200);
  });

  it("scrolls to the voice on request even when it is already on screen", () => {
    expect(followScrollTarget({ ...view, offset: 1300, scrollTop: 1000, force: true })).toBe(1300 - 266);
  });

  it("ignores moves smaller than a few pixels", () => {
    expect(followScrollTarget({ ...view, offset: 1266, scrollTop: 1000, force: true })).toBeNull();
  });
});
