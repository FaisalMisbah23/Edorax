import fs from "node:fs";
import path from "node:path";
import { load as loadYaml } from "js-yaml";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { architectureDataSchema, checkArchitecture } from "@buildment/learning-ui/canvas/models/architecture";
import { chartDataSchema, checkChart } from "@buildment/learning-ui/canvas/models/chart";
import { checkGuessReveal, guessRevealDataSchema } from "@buildment/learning-ui/canvas/models/guess-reveal";
import { checkScalePicker, scalePickerDataSchema } from "@buildment/learning-ui/canvas/models/scale-picker";
import { checkLogExplorer, logExplorerDataSchema } from "@buildment/learning-ui/canvas/models/log-explorer";
import { checkCommandExplainer, commandExplainerDataSchema } from "@buildment/learning-ui/canvas/models/command-explainer";
import { checkRolePlay, rolePlayDataSchema } from "@buildment/learning-ui/canvas/models/role-play";
import { checkSelfCheckCards, selfCheckCardsDataSchema } from "@buildment/learning-ui/canvas/models/self-check-cards";
import { PORTABLE_CANVAS_RENDERERS } from "@buildment/learning-ui/canvas/models/portable";
import { PORTABLE_CANVAS_RENDERER_NAMES } from "@/shared/mdx/canvas-tags";

// Every example in the author guide and on the /zz-learning-blocks page must
// pass the same schema and cross-checks the reader runs, so an author who
// copies one gets a working block.

type Entry = { schema: z.ZodType; check: (data: never) => string[] };
const RENDERERS: Record<string, Entry> = {
  architecture: { schema: architectureDataSchema, check: checkArchitecture as Entry["check"] },
  chart: { schema: chartDataSchema, check: checkChart as Entry["check"] },
  "guess-reveal": { schema: guessRevealDataSchema, check: checkGuessReveal as Entry["check"] },
  "scale-picker": { schema: scalePickerDataSchema, check: checkScalePicker as Entry["check"] },
  "log-explorer": { schema: logExplorerDataSchema, check: checkLogExplorer as Entry["check"] },
  "command-explainer": { schema: commandExplainerDataSchema, check: checkCommandExplainer as Entry["check"] },
  "role-play": { schema: rolePlayDataSchema, check: checkRolePlay as Entry["check"] },
  "self-check-cards": { schema: selfCheckCardsDataSchema, check: checkSelfCheckCards as Entry["check"] },
};

const root = path.resolve(__dirname, "../../../..");
const SOURCES = {
  guide: fs.readFileSync(path.join(root, "docs/interactive-learning-blocks.md"), "utf8"),
  gallery: fs
    .readFileSync(path.join(root, "frontend/src/app/zz-learning-blocks/page.tsx"), "utf8")
    .split("const SOURCE")[1]
    .replace(/\$\{T\}/g, "```"),
};

function fences(source: string): Record<string, unknown>[] {
  return [...source.matchAll(/```canvas\r?\n([\s\S]*?)\r?\n```/g)].map((m) => loadYaml(m[1]) as Record<string, unknown>);
}

describe("general-purpose renderers are registered everywhere", () => {
  it("lists each renderer in the reader and in the publish check", () => {
    for (const name of Object.keys(RENDERERS)) {
      expect(PORTABLE_CANVAS_RENDERERS as readonly string[]).toContain(name);
      expect(PORTABLE_CANVAS_RENDERER_NAMES as readonly string[]).toContain(name);
    }
  });
});

for (const [where, source] of Object.entries(SOURCES)) {
  describe(`${where} examples`, () => {
    const found = fences(source);

    it("has an example for every renderer", () => {
      expect(new Set(found.map((f) => f.renderer))).toEqual(new Set(Object.keys(RENDERERS)));
    });

    found.forEach((fence, i) => {
      it(`example ${i + 1} (${String(fence.renderer)}) passes the schema and the checks`, () => {
        const entry = RENDERERS[String(fence.renderer)];
        expect(entry, `unknown renderer ${String(fence.renderer)}`).toBeDefined();
        const parsed = entry.schema.safeParse(fence);
        expect(parsed.success ? [] : parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`)).toEqual([]);
        if (parsed.success) expect(entry.check(parsed.data as never)).toEqual([]);
      });
    });
  });
}
