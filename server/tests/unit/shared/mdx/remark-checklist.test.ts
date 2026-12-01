import { describe, expect, it } from "vitest";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import { visit } from "unist-util-visit";
import { remarkChecklist } from "../../../../src/shared/mdx/remark-checklist.js";

function checklistItems(source: string): Array<{ id: string; label: string }> {
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMdx).use(remarkChecklist);
  const tree = processor.runSync(processor.parse(source));
  let items: Array<{ id: string; label: string }> = [];
  visit(tree, "mdxJsxFlowElement", (node) => {
    const element = node as { name?: string | null; attributes?: Array<{ name: string; value?: { value?: string } | string }> };
    if (element.name !== "Checklist") return;
    const attribute = element.attributes?.find((item) => item.name === "items");
    if (attribute && typeof attribute.value === "object" && attribute.value?.value) {
      items = JSON.parse(attribute.value.value) as typeof items;
    }
  });
  return items;
}

describe("remarkChecklist item ids", () => {
  it("keeps the id of an ordinary item exactly as before, so saved ticks still match", () => {
    const items = checklistItems("- [ ] I can say the three questions\n- [ ] My `/style` page shows every size\n");
    expect(items.map((item) => item.id)).toEqual(["i-can-say-the-three-questions-0", "my-style-page-shows-every-size-1"]);
  });

  it("keeps a very long item short enough for the save endpoint (200 characters)", () => {
    const long = `\`content/site.md\` passes ${"every line of the content checklist and says who I am and what I want next ".repeat(6)}`;
    const items = checklistItems(`- [ ] short first item\n- [ ] ${long}\n- [ ] third item\n`);
    expect(items).toHaveLength(3);
    expect(items[1]!.id.length).toBeLessThanOrEqual(200);
    expect(items[1]!.id.endsWith("-1")).toBe(true);
    expect(new Set(items.map((item) => item.id)).size).toBe(3);
  });

  it("does not touch an id that already fits, even a long one", () => {
    const label = "a".repeat(150);
    const [item] = checklistItems(`- [ ] ${label}\n`);
    expect(item!.id).toBe(`${label}-0`);
  });
});
