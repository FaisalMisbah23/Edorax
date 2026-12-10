import { describe, expect, it } from "vitest";
import { listHref, listSearch } from "@/components/teach/mentees/list-href";
import { readListParams } from "@/components/teach/mentees/read-list-params";

describe("learner list addresses", () => {
  it("reads the address, dropping unknown values and always setting a sort", () => {
    expect(readListParams({ sort: "nope", activity: "yesterday", page: "0", pageSize: "13", q: "  amna  " })).toEqual({
      q: "amna",
      status: undefined,
      activity: undefined,
      attention: undefined,
      sort: "attention",
      dir: "asc",
      page: 1,
      pageSize: 25,
    });
    expect(readListParams({ sort: "percent", status: "COMPLETED", page: "3", pageSize: "50", courseId: "c1" })).toMatchObject({
      courseId: "c1",
      status: "COMPLETED",
      sort: "percent",
      dir: "desc",
      page: 3,
      pageSize: 50,
    });
  });

  it("leaves defaults out of the query string", () => {
    expect(listSearch({ sort: "attention", dir: "asc", page: 1, pageSize: 25 })).toBe("sort=attention");
    expect(listSearch({ sort: "percent", dir: "asc", page: 2, pageSize: 100, activity: "week" })).toBe("activity=week&sort=percent&dir=asc&page=2&pageSize=100");
  });

  it("goes back to page 1 on any filter change and keeps the page when paging", () => {
    const current = { sort: "name" as const, dir: "asc" as const, page: 4, pageSize: 25, q: "bi" };
    expect(listHref("/learners", current, { page: 5 })).toBe("/learners?q=bi&sort=name&page=5");
    expect(listHref("/learners", current, { activity: "today" })).toBe("/learners?q=bi&activity=today&sort=name");
    // A new sort takes that sort's usual direction.
    expect(listHref("/learners", current, { sort: "study" })).toBe("/learners?q=bi&sort=study");
    expect(listHref("/learners", current, { q: undefined })).toBe("/learners?sort=name");
  });
});
