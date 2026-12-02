import { describe, expect, it } from "vitest";
import {
  AllocationError,
  assertOrganizationCourseAccess,
  assertOrganizationCourseAllocation,
  availableEnrollmentCount,
} from "../../../../src/services/integrations/allocation.js";

describe("assertOrganizationCourseAllocation", () => {
  const base = {
    id: "oc1",
    organizationId: "org1",
    courseId: "c1",
    isAllowed: true,
    maxEnrollments: 10,
    currentEnrollments: 5,
    leaderboardEnabled: true,
    expiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it("passes a valid allocation", () => {
    expect(assertOrganizationCourseAllocation(base).id).toBe("oc1");
  });

  it("rejects expired allocation", () => {
    expect(() =>
      assertOrganizationCourseAllocation({
        ...base,
        expiresAt: new Date("2020-01-01"),
      })
    ).toThrow(AllocationError);
  });

  it("rejects at capacity", () => {
    expect(() =>
      assertOrganizationCourseAllocation({
        ...base,
        currentEnrollments: 10,
      })
    ).toThrow(AllocationError);
  });
});

describe("availableEnrollmentCount", () => {
  it("returns remaining slots", () => {
    expect(
      availableEnrollmentCount({
        id: "x",
        organizationId: "o",
        courseId: "c",
        isAllowed: true,
        maxEnrollments: 100,
        currentEnrollments: 42,
        leaderboardEnabled: true,
        expiresAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    ).toBe(58);
  });
});

describe("assertOrganizationCourseAccess", () => {
  const full = {
    id: "oc1",
    organizationId: "org1",
    courseId: "c1",
    isAllowed: true,
    maxEnrollments: 1,
    currentEnrollments: 1,
    leaderboardEnabled: true,
    expiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it("passes a full allocation, since reusing an enrollment takes no seat", () => {
    expect(assertOrganizationCourseAccess(full).id).toBe("oc1");
  });

  it("still refuses a missing, disabled or expired allocation", () => {
    expect(() => assertOrganizationCourseAccess(null)).toThrow(AllocationError);
    expect(() => assertOrganizationCourseAccess({ ...full, isAllowed: false })).toThrow(AllocationError);
    expect(() => assertOrganizationCourseAccess({ ...full, expiresAt: new Date("2020-01-01") })).toThrow(AllocationError);
  });
});
