import { Children, isValidElement, type ReactNode } from "react";

// Arabic script blocks: Arabic, Arabic Supplement, Arabic Extended-A,
// and the two Arabic Presentation Forms blocks.
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/g;
const LETTER = /\p{L}/gu;

/** Plain text of rendered MDX children (strings, numbers and nested elements). */
export function textOfChildren(children: ReactNode): string {
  let text = "";
  Children.forEach(children, (child) => {
    if (typeof child === "string" || typeof child === "number") text += String(child);
    else if (isValidElement<{ children?: ReactNode }>(child)) text += textOfChildren(child.props.children);
  });
  return text;
}

/** True when most letters in the text are Arabic script (an ayah or hadith quoted in Arabic). */
export function isMostlyArabic(text: string): boolean {
  const letters = text.match(LETTER)?.length ?? 0;
  if (letters === 0) return false;
  const arabic = text.match(ARABIC)?.length ?? 0;
  return arabic / letters > 0.5;
}

/**
 * Extra props for a block quote whose text is mostly Arabic: right-to-left,
 * right aligned, and larger so the harakat stay readable on a phone. Other
 * quotes only get dir="auto", which keeps English quotes left to right.
 */
export function quoteDirectionProps(children: ReactNode): {
  dir: "rtl" | "auto";
  lang?: "ar";
  className?: string;
} {
  if (!isMostlyArabic(textOfChildren(children))) return { dir: "auto" };
  return {
    dir: "rtl",
    lang: "ar",
    className: "arabic-quote text-right text-[1.375rem] leading-[2.2] sm:text-[1.625rem]",
  };
}
