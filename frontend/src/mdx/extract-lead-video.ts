import { chapterBodyForReader } from "@/shared/lib/mdx-frontmatter";
import { restoreInteractiveBlockTags } from "@/shared/mdx/restore-block-tags";
import { transformVisualFences } from "./transform-visual-fences";

export type LeadChapterVideo = {
  id?: string;
  src?: string;
  sourceUrl?: string;
  title?: string;
  caption?: string;
  transcriptUrl?: string;
};

const ALLOWED_KEYS = new Set<keyof LeadChapterVideo>([
  "id",
  "src",
  "sourceUrl",
  "title",
  "caption",
  "transcriptUrl",
]);

function unescapeString(value: string, quote: string): string {
  return value.replace(new RegExp(`\\\\${quote}`, "g"), quote).replace(/\\\\/g, "\\");
}

function parseJsxStringAttrs(rawAttrs: string): LeadChapterVideo {
  const result: LeadChapterVideo = {};
  // Matches: name="...", name='...', name={"..."}, name={'...'}
  const attrPattern =
    /\b([a-zA-Z][\w-]*)\s*=\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|\{\s*"((?:\\.|[^"\\])*)"\s*\}|\{\s*'((?:\\.|[^'\\])*)'\s*\})/g;

  let match: RegExpExecArray | null;
  while ((match = attrPattern.exec(rawAttrs)) !== null) {
    const key = match[1] as keyof LeadChapterVideo;
    if (!ALLOWED_KEYS.has(key)) continue;
    if (match[2] !== undefined) result[key] = unescapeString(match[2], '"');
    else if (match[3] !== undefined) result[key] = unescapeString(match[3], "'");
    else if (match[4] !== undefined) result[key] = unescapeString(match[4], '"');
    else if (match[5] !== undefined) result[key] = unescapeString(match[5], "'");
  }
  return result;
}

/**
 * Finds the first chapter-level `<VideoBlock ... />` or `<Video ... />` outside
 * fenced code blocks, lifts it out so the reader can render it full-width at the
 * top of the chapter, and returns the remaining MDX body without duplicating it.
 */
export function extractLeadChapterVideo(source: string): {
  leadVideo: LeadChapterVideo | null;
  bodySource: string;
} {
  if (!source) return { leadVideo: null, bodySource: source };

  const prepared = restoreInteractiveBlockTags(transformVisualFences(chapterBodyForReader(source)));
  const lines = prepared.split("\n");

  let fenceChar: "`" | "~" | null = null;
  let fenceLen = 0;
  let offset = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trimStart();

    if (fenceChar) {
      const closeMatch = trimmed.match(new RegExp(`^${fenceChar}{${fenceLen},}[ \\t]*$`));
      if (closeMatch) {
        fenceChar = null;
        fenceLen = 0;
      }
      offset += line.length + 1;
      continue;
    }

    const openFence = trimmed.match(/^(`{3,}|~{3,})/);
    if (openFence) {
      fenceChar = openFence[1]![0] as "`" | "~";
      fenceLen = openFence[1]!.length;
      offset += line.length + 1;
      continue;
    }

    const tagStartInLine = line.search(/<(?:VideoBlock|Video)(?=[\s/>])/);
    if (tagStartInLine === -1) {
      offset += line.length + 1;
      continue;
    }

    const start = offset + tagStartInLine;
    const tail = prepared.slice(start);
    const selfClosingMatch = tail.match(/^<(?:VideoBlock|Video)\b((?:[^>"']|"[^"]*"|'[^']*')*?)\/>/);
    if (!selfClosingMatch) {
      offset += line.length + 1;
      continue;
    }

    const attrs = parseJsxStringAttrs(selfClosingMatch[1] ?? "");
    if (!attrs.id && !attrs.src && !attrs.sourceUrl) {
      offset += line.length + 1;
      continue;
    }

    const end = start + selfClosingMatch[0].length;
    const before = prepared.slice(0, start).replace(/[ \t]+$/, "");
    const after = prepared.slice(end).replace(/^[ \t]*\r?\n/, "");
    const bodySource = (before + after).replace(/\n{3,}/g, "\n\n").trim();

    return {
      leadVideo: attrs,
      bodySource,
    };
  }

  return { leadVideo: null, bodySource: source };
}
