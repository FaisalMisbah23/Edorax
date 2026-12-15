import { describe, expect, it } from "vitest";
import { outlineCollapsed } from "@/lib/use-reader-layout";

describe("outlineCollapsed", () => {
  it("starts the phone outline closed even when the outline was saved as open", () => {
    // A learner opened the outline (or a wider window in the same tab did): the next chapter
    // on a phone must still open readable, not behind the outline sheet.
    expect(outlineCollapsed({ isMobile: true, mobileOpen: false, savedLeft: false })).toBe(true);
  });

  it("shows the phone outline while it is open on this page", () => {
    expect(outlineCollapsed({ isMobile: true, mobileOpen: true, savedLeft: true })).toBe(false);
  });

  it("keeps the saved choice on a wider screen, open by default", () => {
    expect(outlineCollapsed({ isMobile: false, mobileOpen: false, savedLeft: true })).toBe(true);
    expect(outlineCollapsed({ isMobile: false, mobileOpen: false, savedLeft: false })).toBe(false);
    expect(outlineCollapsed({ isMobile: false, mobileOpen: false, savedLeft: undefined })).toBe(false);
  });
});
