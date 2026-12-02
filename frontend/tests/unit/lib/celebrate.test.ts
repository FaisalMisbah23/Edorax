import { afterEach, describe, expect, it, vi } from "vitest";

const { fireMiniConfetti, firePartyPopper, playFeedback } = vi.hoisted(() => ({
  fireMiniConfetti: vi.fn(),
  firePartyPopper: vi.fn(),
  playFeedback: vi.fn(),
}));

vi.mock("@buildment/learning-ui/components/learn/mini-confetti", () => ({
  fireMiniConfetti,
}));
vi.mock("@/lib/party-popper", () => ({
  firePartyPopper,
}));
vi.mock("@/lib/sound-feedback", () => ({
  playFeedback,
}));

import { celebrate } from "@/lib/celebrate";

afterEach(() => {
  vi.clearAllMocks();
});

describe("celebrate", () => {
  it("plays success sound and fires mini confetti on small rewards", () => {
    const anchor = {} as HTMLElement;
    celebrate("small", anchor);
    expect(playFeedback).toHaveBeenCalledWith("success");
    expect(fireMiniConfetti).toHaveBeenCalledWith(anchor);
    expect(firePartyPopper).not.toHaveBeenCalled();
  });

  it("plays celebration sound and fires mini confetti on medium rewards", () => {
    const anchor = {} as HTMLElement;
    celebrate("medium", anchor);
    expect(playFeedback).toHaveBeenCalledWith("celebration");
    expect(fireMiniConfetti).toHaveBeenCalledWith(anchor);
    expect(firePartyPopper).not.toHaveBeenCalled();
  });

  it("plays completion sound and fires party popper on large rewards", () => {
    const anchor = {} as HTMLElement;
    celebrate("large", anchor);
    expect(playFeedback).toHaveBeenCalledWith("completion");
    expect(firePartyPopper).toHaveBeenCalledOnce();
    expect(fireMiniConfetti).not.toHaveBeenCalled();
  });
});
