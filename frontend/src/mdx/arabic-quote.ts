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
 * Extra props for a block quote whose text is mostly Arabic: right to left,
 * centred and larger, inside a soft card (styles in app/globals.css under
 * .arabic-quote). Other quotes only get dir="auto", which keeps English quotes
 * left to right.
 */
export function quoteDirectionProps(children: ReactNode): {
  dir: "rtl" | "auto";
  lang?: "ar";
  className?: string;
} {
  if (!isMostlyArabic(textOfChildren(children))) return { dir: "auto" };
  return { dir: "rtl", lang: "ar", className: "arabic-quote" };
}

/**
 * True for the line that gives an Arabic quote's meaning ("Meaning: ...",
 * "**Meaning:** ..." or "In plain words: ..."). When it comes straight after an
 * Arabic quote, the card continues around it (CSS .arabic-quote + .arabic-meaning).
 */
export function isMeaningLine(children: ReactNode): boolean {
  return /^\s*(Meaning|In plain words)\s*:/.test(textOfChildren(children));
}

/**
 * True for a short "Context:" note that follows an Arabic quote's meaning line
 * (the occasion, the reference and what it means for us). The card continues
 * around it (CSS .arabic-meaning + .arabic-context).
 */
export function isContextLine(children: ReactNode): boolean {
  return /^\s*Context\s*:/.test(textOfChildren(children));
}
