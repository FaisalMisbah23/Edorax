import { describe, expect, it } from "vitest";
import { extractLeadChapterVideo } from "../../../src/mdx/extract-lead-video";

describe("extractLeadChapterVideo", () => {
  it("hoists the first direct VideoBlock out of the chapter body", () => {
    const source = [
      "## Intro",
      "",
      "Some intro text.",
      "",
      '<VideoBlock title="Examples and analogies" sourceUrl="https://audio.edorax.com/videos/demo.mp4" transcriptUrl="https://audio.edorax.com/videos/demo.vtt" requiredWatch={false} />',
      "",
      "More body text.",
    ].join("\n");

    const { leadVideo, bodySource } = extractLeadChapterVideo(source);
    expect(leadVideo).toEqual({
      title: "Examples and analogies",
      sourceUrl: "https://audio.edorax.com/videos/demo.mp4",
      transcriptUrl: "https://audio.edorax.com/videos/demo.vtt",
    });
    expect(bodySource).not.toContain("VideoBlock");
    expect(bodySource).toContain("## Intro");
    expect(bodySource).toContain("More body text.");
  });

  it("hoists a DB-backed VideoBlock by id and leaves a second video inline", () => {
    const source = [
      "First paragraph.",
      "",
      '<VideoBlock id="01ABC123" />',
      "",
      "Middle section.",
      "",
      '<VideoBlock id="01SECOND" title="Second clip" />',
    ].join("\n");

    const { leadVideo, bodySource } = extractLeadChapterVideo(source);
    expect(leadVideo).toEqual({ id: "01ABC123" });
    expect(bodySource).not.toContain("01ABC123");
    expect(bodySource).toContain('<VideoBlock id="01SECOND" title="Second clip" />');
  });

  it("hoists a ```video fence converted to VideoBlock", () => {
    const source = [
      "Intro paragraph.",
      "",
      "```video",
      'title: "Quick tour"',
      'sourceUrl: "https://audio.edorax.com/videos/tour.mp4"',
      "```",
      "",
      "After video.",
    ].join("\n");

    const { leadVideo, bodySource } = extractLeadChapterVideo(source);
    expect(leadVideo).toEqual({
      title: "Quick tour",
      src: "https://audio.edorax.com/videos/tour.mp4",
    });
    expect(bodySource).not.toContain("VideoBlock");
    expect(bodySource).toContain("After video.");
  });

  it("ignores VideoBlock tags inside fenced code examples", () => {
    const source = [
      "How to embed a video:",
      "",
      "```mdx",
      '<VideoBlock src="https://example.com/example.mp4" />',
      "```",
      "",
      "End of lesson.",
    ].join("\n");

    const { leadVideo, bodySource } = extractLeadChapterVideo(source);
    expect(leadVideo).toBeNull();
    expect(bodySource).toBe(source);
  });

  it("returns null when a chapter has no video", () => {
    const source = "## Plain chapter\n\nJust text.";
    expect(extractLeadChapterVideo(source)).toEqual({ leadVideo: null, bodySource: source });
  });
});
