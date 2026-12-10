import { describe, expect, it } from "vitest";
import { calculateFinancialBreakdown } from "../../src/services/financials/calculator.js";

describe("calculateFinancialBreakdown", () => {
  it("splits a partial organization contribution from the original price", () => {
    // PLATFORM_FEE_PERCENT defaults to 40, so the seller gets 60% of the original price.
    expect(calculateFinancialBreakdown({
      originalAmountCents: 1000,
      pricingType: "PAID",
      fundingSource: "organization_contribution",
      organizationContributionPercent: 20,
      instructorPayoutPercent: 70,
    })).toMatchObject({
      organizationContributionCents: 200,
      learnerAmountCents: 800,
      instructorShareCents: 600,
      platformRevenueCents: 400,
    });
  });

  it("gives the seller 100 minus the platform fee, whatever the course's own payout percent is", () => {
    for (const coursePercent of [70, 55, 90]) {
      expect(calculateFinancialBreakdown({
        originalAmountCents: 1000,
        pricingType: "PAID",
        fundingSource: "manual",
        instructorPayoutPercent: coursePercent,
      }).instructorPayoutPercent).toBe(60);
    }
  });

  it("pays the seller nothing on a seat with no seller payout (course payout 0)", () => {
    expect(calculateFinancialBreakdown({
      originalAmountCents: 1000,
      pricingType: "PAID",
      fundingSource: "manual",
      instructorPayoutPercent: 0,
    })).toMatchObject({ instructorPayoutPercent: 0, instructorShareCents: 0, platformRevenueCents: 1000 });
  });

  it("records the 50% campaign rate but does not create earnings for a fully discounted enrollment", () => {
    expect(calculateFinancialBreakdown({
      originalAmountCents: 1000,
      pricingType: "PAID",
      fundingSource: "admin_coupon",
      discountPercent: 100,
      instructorPayoutPercent: 70,
    })).toMatchObject({
      learnerAmountCents: 0,
      instructorShareCents: 0,
      instructorPayoutPercent: 50,
      platformRevenueCents: 0,
    });
  });

  it("does not create instructor earnings for an instructor-funded coupon", () => {
    expect(calculateFinancialBreakdown({
      originalAmountCents: 1000,
      pricingType: "PAID",
      fundingSource: "instructor_coupon",
      discountPercent: 100,
      instructorPayoutPercent: 70,
    }).instructorShareCents).toBe(0);
  });

  it("keeps the course price on record and settles every party at zero for instructor free-for-organization", () => {
    expect(calculateFinancialBreakdown({
      originalAmountCents: 4900,
      pricingType: "PAID",
      fundingSource: "organization_free",
      discountPercent: 100,
      organizationContributionPercent: 100,
      instructorPayoutPercent: 70,
    })).toMatchObject({
      originalAmountCents: 4900,
      discountAmountCents: 4900,
      organizationContributionCents: 0,
      learnerAmountCents: 0,
      instructorShareCents: 0,
      instructorPayoutPercent: 0,
      platformRevenueCents: 0,
      fundingSource: "organization_free",
    });
  });
});
