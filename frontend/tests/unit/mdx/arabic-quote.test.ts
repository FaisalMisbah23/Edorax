import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isContextLine, isMeaningLine, isMostlyArabic, quoteDirectionProps, textOfChildren } from "@/mdx/arabic-quote";

const ayah = "وَمَا تَدْرِي نَفْسٌ مَّاذَا تَكْسِبُ غَدًا";

describe("Arabic block quotes in lessons", () => {
  it("reads the text of nested MDX children", () => {
    const children = createElement("p", null, "One ", createElement("strong", null, "two"), " 3");
    expect(textOfChildren(children)).toBe("One two 3");
  });

  it("treats an ayah with harakat as Arabic, and English or empty text as not", () => {
    expect(isMostlyArabic(ayah)).toBe(true);
    expect(isMostlyArabic("Meaning: no soul knows what it will earn tomorrow (Quran 31:34).")).toBe(false);
    expect(isMostlyArabic("")).toBe(false);
    expect(isMostlyArabic("12:30")).toBe(false);
  });

  it("gives an Arabic quote rtl, lang ar and the card class", () => {
    const props = quoteDirectionProps(createElement("p", null, ayah));
    expect(props).toEqual({ dir: "rtl", lang: "ar", className: "arabic-quote" });
    const html = renderToStaticMarkup(createElement("blockquote", props, createElement("p", null, ayah)));
    expect(html).toBe(`<blockquote dir="rtl" lang="ar" class="arabic-quote"><p>${ayah}</p></blockquote>`);
  });

  it("finds the meaning line, plain (v1) or bold (v2), and nothing else", () => {
    expect(isMeaningLine("Meaning: with Him are the keys of the unseen.")).toBe(true);
    expect(isMeaningLine(createElement("strong", null, "Meaning: O Allah, guide the mother of Abu Hurairah."))).toBe(true);
    expect(isMeaningLine(createElement("strong", null, "In plain words: with Him are the keys of the unseen."))).toBe(true);
    expect(isMeaningLine("The meaning of this verse is wide.")).toBe(false);
    expect(isMeaningLine("Meanings change.")).toBe(false);
  });

  it("leaves an English quote left to right with dir auto and no extra class", () => {
    expect(quoteDirectionProps(createElement("p", null, "Tie it, and trust."))).toEqual({ dir: "auto" });
  });

  it("treats a mostly English quote with one Arabic word as English", () => {
    expect(quoteDirectionProps(createElement("p", null, "The word sabr (صبر) means steady patience."))).toEqual({ dir: "auto" });
  });

  it("finds the context note line and nothing else", () => {
    expect(isContextLine(createElement("em", null, "Context:"))).toBe(true);
    expect(isContextLine("Context: Ibn Abbas was a boy riding behind the Prophet.")).toBe(true);
    expect(isContextLine("In this context the word means trust.")).toBe(false);
  });
});
