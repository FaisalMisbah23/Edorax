import { describe, expect, it } from "vitest";
import { MESSAGE_TEMPLATES, fillMessageTemplate, firstName } from "@/shared/lib/message-templates";

describe("message templates", () => {
  it("fills the first name and course for each learner", () => {
    expect(fillMessageTemplate("Hi {name}, well done in {course}. {name}!", { learnerName: "Amna Raza", courseTitle: "Docker" })).toBe("Hi Amna, well done in Docker. Amna!");
    expect(firstName(null)).toBe("there");
    expect(firstName("   ")).toBe("there");
  });

  it("has no em dashes and uses both placeholders in every template", () => {
    for (const template of MESSAGE_TEMPLATES) {
      expect(template.text).not.toMatch(/—/);
      expect(template.text).toContain("{name}");
      expect(template.text).toContain("{course}");
    }
  });
});
