import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VoiceHubClient } from "@/components/voice/voice-hub-client";
import { TopicArt } from "@/components/voice/topic-art";
import { VOICE_MODES } from "@/shared/voice/modes";

const render = (props: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(VoiceHubClient, props));

describe("VoiceHubClient", () => {
  it("starts with a plain list of the five modes and no stepper or swipe switch", () => {
    const html = render();
    expect(html).toContain("What do you want to do?");
    for (const title of ["Learn something new", "Handle a scenario", "Mock interview", "Talk through an exercise", "Recall check"]) {
      expect(html).toContain(title);
    }
    expect(html).not.toContain('aria-label="Steps"');
    expect(html).not.toContain("Swipe");
    expect(html).not.toContain("See whole list");
    expect(html).not.toMatch(/[\u2014\u2013]/);
  });

  it("opens the topic carousel with a pop-up list, a start button and a loop of cards", () => {
    const html = render({ initialMode: "learn-new" });
    expect(html).toContain("See whole list");
    expect(html).toContain("All modes");
    expect(html).toContain("1 of 8");
    expect(html).toContain("System Design");
    expect(html).toContain("Your own topic");
    expect(html).toContain("Let&#x27;s start");
    expect(html).toContain('aria-label="Previous topic"');
    expect(html).toContain('aria-label="Next topic"');
    expect(html).toContain("<dialog");
    expect(html).not.toMatch(/[\u2014\u2013]/);
  });

  it("opens on the topic from a link", () => {
    const html = render({ initialMode: "learn-new", initialPresetId: "git-basics" });
    expect(html).toContain("6 of 8");
  });

  it("has at least five topics for every mode", () => {
    for (const mode of VOICE_MODES) {
      const html = render({ initialMode: mode });
      const match = html.match(/1 of (\d+)/);
      expect(Number(match?.[1])).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("TopicArt", () => {
  it("draws an illustration for a known topic and falls back to the mode drawing", () => {
    expect(renderToStaticMarkup(createElement(TopicArt, { id: "system-design", mode: "learn-new" }))).toContain("<svg");
    expect(renderToStaticMarkup(createElement(TopicArt, { id: "unknown-topic", mode: "recall" }))).toContain("<svg");
  });
});
