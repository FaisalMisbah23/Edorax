// Follow-along for the chapter Listen player: keeps the page near the part of the chapter being read aloud.
//
// The audio file has no timing data (the manifest holds only file, minutes and bytes), so the position is an
// estimate: every block of the chapter is weighted by how much of it is spoken, and the share of the audio
// that has played is mapped onto the share of the weighted text. It can drift from the voice by some
// paragraphs on a chapter with many tables or long examples. Exact cues need `narrate.py` to write them.

export type FollowBlock = {
  /** Distance from the top of the scrolled content, in pixels. */
  top: number;
  /** Pixels the voice moves through while reading this block. 0 for code and tables: the voice only says a short pointer. */
  height: number;
  /** How much of the audio this block takes: its text length, or a small constant for code and tables. */
  weight: number;
};

/** Words the narration says for a code block or table ("the code is on screen"), measured in characters. */
export const POINTER_WEIGHT = 40;

/** The page position (px from the top of the content) the voice is at, or null when there is nothing to follow. */
export function narratorOffset(blocks: readonly FollowBlock[], fraction: number): number | null {
  const total = blocks.reduce((sum, block) => sum + block.weight, 0);
  if (blocks.length === 0 || !(total > 0) || !Number.isFinite(fraction)) return null;
  const target = Math.min(1, Math.max(0, fraction)) * total;
  let before = 0;
  for (const block of blocks) {
    if (target <= before + block.weight) return block.top + ((target - before) / block.weight) * block.height;
    before += block.weight;
  }
  const last = blocks[blocks.length - 1];
  return last.top + last.height;
}

export type FollowInput = {
  /** Where the voice is, from `narratorOffset`. */
  offset: number;
  scrollTop: number;
  viewport: number;
  scrollHeight: number;
  /** Space at the top that the page keeps clear, for the pinned mini player. */
  inset: number;
  /** Scroll even when the voice is already on screen: after a seek or a press on Follow. */
  force?: boolean;
};

/**
 * The scrollTop to move to, or null to leave the page alone. While the voice is inside the comfort band
 * (below the pinned player, above 60% of the screen) nothing moves, so the page does not creep on every
 * tick. When it leaves the band the page moves so the voice sits a quarter of the way down the free space.
 */
export function followScrollTarget({ offset, scrollTop, viewport, scrollHeight, inset, force = false }: FollowInput): number | null {
  const position = offset - scrollTop;
  if (!force && position >= inset && position <= viewport * 0.6) return null;
  const free = Math.max(0, viewport - inset);
  const max = Math.max(0, scrollHeight - viewport);
  const next = Math.min(max, Math.max(0, offset - inset - free * 0.25));
  return Math.abs(next - scrollTop) < 4 ? null : next;
}

// Quiz, predict and open-question blocks are never read aloud (see `narrate.py`). They have no marker in the
// page, but each one holds an input; any text inside a container that holds one counts as silent.
const SILENT_CONTROLS = "textarea, input, [role='radio'], [role='radiogroup'], [role='checkbox']";
const SPOKEN = "h2, h3, h4, p, li, blockquote, pre, table";
// A block inside one of these is part of it, so only the outer one is measured.
const OUTER = "li, blockquote, pre, table";

/** Measures the article's blocks. Reads layout, so call it when sizes change, not on every tick. */
export function readFollowBlocks(article: HTMLElement, scroller: HTMLElement): FollowBlock[] {
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
  const silentCache = new Map<Element, boolean>();
  const holdsControls = (node: Element): boolean => {
    let cached = silentCache.get(node);
    if (cached === undefined) {
      cached = node.querySelector(SILENT_CONTROLS) !== null;
      silentCache.set(node, cached);
    }
    return cached;
  };
  const isSilent = (element: Element): boolean => {
    for (let node = element.parentElement; node && node !== article; node = node.parentElement) {
      if (holdsControls(node)) return true;
    }
    return false;
  };

  const blocks: FollowBlock[] = [];
  for (const element of article.querySelectorAll<HTMLElement>(SPOKEN)) {
    const outer = element.parentElement?.closest(OUTER);
    if (outer && article.contains(outer)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.height <= 0 || isSilent(element)) continue;
    const heavy = element.matches("pre, table");
    const weight = heavy ? POINTER_WEIGHT : (element.textContent ?? "").trim().length;
    if (weight <= 0) continue;
    blocks.push({ top: rect.top - origin, height: heavy ? 0 : rect.height, weight });
  }
  return blocks;
}
