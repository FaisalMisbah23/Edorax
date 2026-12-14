import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isMostlyArabic, quoteDirectionProps, textOfChildren } from "@/mdx/arabic-quote";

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

  it("gives an Arabic quote rtl, lang ar and the larger readable size", () => {
    const props = quoteDirectionProps(createElement("p", null, ayah));
    expect(props).toMatchObject({ dir: "rtl", lang: "ar" });
    expect(props.className).toContain("arabic-quote");
    expect(props.className).toContain("text-right");
    const html = renderToStaticMarkup(createElement("blockquote", props, createElement("p", null, ayah)));
    expect(html).toMatch(/^<blockquote dir="rtl" lang="ar" class="arabic-quote/);
  });

  it("leaves an English quote left to right with dir auto and no extra class", () => {
    expect(quoteDirectionProps(createElement("p", null, "Tie it, and trust."))).toEqual({ dir: "auto" });
  });

  it("treats a mostly English quote with one Arabic word as English", () => {
    expect(quoteDirectionProps(createElement("p", null, "The word sabr (صبر) means steady patience."))).toEqual({ dir: "auto" });
  });
});
