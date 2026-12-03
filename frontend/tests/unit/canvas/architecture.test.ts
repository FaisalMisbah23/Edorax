import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  architectureDataSchema,
  architectureToCode,
  checkArchitecture,
  connectionsOf,
  describeArchitecture,
  gridPositions,
  layoutArchitecture,
  nodeWidth,
  toGrid,
  withPositions,
  type ArchitectureData,
} from "@buildment/learning-ui/canvas/models/architecture";
import { Architecture } from "@buildment/learning-ui/canvas/primitives/architecture";

const raw = {
  title: "Web app with a load balancer",
  limits: "One region only. It leaves out DNS, backups and monitoring.",
  nodes: [
    { id: "users", type: "client", label: "Users" },
    { id: "cdn", type: "cdn", label: "CDN", tech: "CloudFront", desc: "Serves images and scripts from near the user." },
    { id: "lb", type: "balancer", label: "Load balancer", tech: "ALB" },
    { id: "app1", type: "compute", label: "App server 1", tech: "Node.js" },
    { id: "app2", type: "compute", label: "App server 2", tech: "Node.js" },
    { id: "db", type: "database", label: "Managed database", tech: "PostgreSQL" },
    { id: "mail", type: "external", label: "Email service" },
  ],
  edges: [
    { from: "users", to: "cdn", label: "HTTPS" },
    { from: "cdn", to: "lb", label: "cache miss" },
    { from: "lb", to: "app1" },
    { from: "lb", to: "app2" },
    { from: "app1", to: "db", label: "SQL" },
    { from: "app2", to: "db", label: "SQL" },
    { from: "app1", to: "mail" },
  ],
  groups: [
    { id: "private", label: "Private subnet", members: ["app1", "app2"] },
    { id: "vpc", label: "VPC 10.0.0.0/16", members: ["lb", "private", "db"] },
  ],
};

const data: ArchitectureData = architectureDataSchema.parse(raw);

describe("architecture canvas model", () => {
  it("parses good data and fills defaults", () => {
    expect(data.flow).toBe(true);
    expect(data.purpose).toBe("");
    expect(checkArchitecture(data)).toEqual([]);
  });

  it("rejects unknown part types, bad ids and too few parts", () => {
    expect(architectureDataSchema.safeParse({ ...raw, nodes: [{ id: "a", type: "spaceship", label: "A" }, raw.nodes[1]] }).success).toBe(false);
    expect(architectureDataSchema.safeParse({ ...raw, nodes: [{ id: "has space", type: "cdn", label: "A" }, raw.nodes[1]] }).success).toBe(false);
    expect(architectureDataSchema.safeParse({ ...raw, nodes: [raw.nodes[0]] }).success).toBe(false);
  });

  it("finds arrows and groups that point at parts that do not exist", () => {
    const problems = checkArchitecture({
      nodes: data.nodes,
      edges: [...data.edges, { from: "app1", to: "pgx" }, { from: "db", to: "db" }],
      groups: [...data.groups, { id: "extra", label: "Extra", members: ["ghost", "app1"] }, { id: "db", label: "Clash", members: ["users"] }],
    });
    expect(problems.some((p) => p.includes('points to "pgx"'))).toBe(true);
    expect(problems.some((p) => p.includes("to itself"))).toBe(true);
    expect(problems.some((p) => p.includes('lists "ghost"'))).toBe(true);
    expect(problems.some((p) => p.includes('"app1" is in two groups'))).toBe(true);
    expect(problems.some((p) => p.includes('The id "db" is used twice'))).toBe(true);
  });

  it("finds duplicate ids, half positions and groups inside themselves", () => {
    const problems = checkArchitecture({
      nodes: [...data.nodes, { id: "lb", type: "balancer", label: "Again" }, { id: "half", type: "cdn", label: "Half", x: 1 }],
      edges: [],
      groups: [
        { id: "a", label: "A", members: ["b"] },
        { id: "b", label: "B", members: ["a"] },
      ],
    });
    expect(problems.some((p) => p.includes('"lb" is used by two parts'))).toBe(true);
    expect(problems.some((p) => p.includes('"half" has only one of x and y'))).toBe(true);
    expect(problems.some((p) => p.includes("inside itself"))).toBe(true);
  });

  it("puts parts in columns that follow the arrows and centres each column", () => {
    const pos = gridPositions(data);
    expect(pos.users[0]).toBe(0);
    expect(pos.cdn[0]).toBe(1);
    expect(pos.lb[0]).toBe(2);
    expect(pos.app1[0]).toBe(3);
    expect(pos.db[0]).toBe(4);
    // Two app servers share a column, one above the other.
    expect(Math.abs(pos.app1[1] - pos.app2[1])).toBe(1);
  });

  it("lets fixed x and y and dragged positions win over the automatic layout", () => {
    const fixed = { ...data, nodes: data.nodes.map((n) => (n.id === "db" ? { ...n, x: 9, y: 2 } : n)) };
    expect(gridPositions(fixed).db).toEqual([9, 2]);
    expect(gridPositions(fixed, { db: [1.5, 0.5] }).db).toEqual([1.5, 0.5]);
  });

  it("does not loop forever on a cycle", () => {
    const loop = { nodes: data.nodes.slice(0, 3), edges: [{ from: "users", to: "cdn" }, { from: "cdn", to: "lb" }, { from: "lb", to: "users" }], groups: [] };
    const pos = gridPositions(loop);
    expect(Object.keys(pos)).toHaveLength(3);
  });

  it("makes cards wide enough for long names", () => {
    expect(nodeWidth({ label: "Managed database", tech: "PostgreSQL" })).toBeGreaterThan(nodeWidth({ label: "DB" }));
    expect(nodeWidth({ label: "DB" })).toBe(150);
  });

  it("lays out groups around their members, outer groups first, and draws one path per arrow", () => {
    const layout = layoutArchitecture(data);
    expect(layout.edges).toHaveLength(data.edges.length);
    expect(layout.groups.map((g) => g.group.id)).toEqual(["vpc", "private"]);
    const vpc = layout.groups[0];
    const lb = layout.nodes.lb;
    expect(vpc.x).toBeLessThan(lb.x);
    expect(vpc.x + vpc.w).toBeGreaterThan(layout.nodes.db.x + layout.nodes.db.w);
    for (const n of Object.values(layout.nodes)) {
      expect(n.x).toBeGreaterThanOrEqual(layout.viewBox.x);
      expect(n.x + n.w).toBeLessThanOrEqual(layout.viewBox.x + layout.viewBox.w);
    }
    expect(layout.edges[0].d.startsWith("M")).toBe(true);
  });

  it("turns columns into rows for a phone and stays narrower than the wide layout", () => {
    const wide = layoutArchitecture(data);
    const tall = layoutArchitecture(data, {}, "down");
    expect(tall.direction).toBe("down");
    expect(tall.nodes.users.y).toBeLessThan(tall.nodes.cdn.y);
    expect(tall.nodes.cdn.y).toBeLessThan(tall.nodes.lb.y);
    expect(tall.nodes.app1.y).toBe(tall.nodes.app2.y);
    expect(tall.viewBox.w).toBeLessThan(wide.viewBox.w);
    // Packed cards in one row never overlap.
    expect(tall.nodes.app1.x + tall.nodes.app1.w).toBeLessThan(tall.nodes.app2.x);
  });

  it("keeps a part that is outside a group clear of that group's border on a phone", () => {
    const tall = layoutArchitecture(data, {}, "down");
    const vpc = tall.groups.find((g) => g.group.id === "vpc")!;
    const mail = tall.nodes.mail;
    expect(mail.x >= vpc.x + vpc.w || mail.x + mail.w <= vpc.x).toBe(true);
  });

  it("maps pixels back to grid units in both directions", () => {
    const wide = layoutArchitecture(data);
    const tall = layoutArchitecture(data, {}, "down");
    expect(toGrid(wide, 2 * wide.colStep, 3 * wide.rowStep)).toEqual([2, 3]);
    expect(toGrid(tall, 3 * tall.colStep, 2 * tall.rowStep)).toEqual([2, 3]);
  });

  it("describes connections and the whole diagram in words", () => {
    expect(connectionsOf(data, "lb")).toEqual({ from: ["CDN (cache miss)"], to: ["App server 1", "App server 2"] });
    const text = describeArchitecture(data);
    expect(text).toContain("Users sends to CDN: HTTPS.");
    expect(text).toContain("Private subnet contains App server 1, App server 2.");
  });

  it("writes dragged positions back into the code", () => {
    const moved = withPositions(data, { db: [5.25, 1] });
    expect(moved.nodes.find((n) => n.id === "db")).toMatchObject({ x: 5.25, y: 1 });
    expect(moved.nodes.every((n) => typeof n.x === "number")).toBe(true);
    const code = JSON.parse(architectureToCode(moved));
    expect(code.renderer).toBe("architecture");
    expect(architectureDataSchema.safeParse(code).success).toBe(true);
    expect(withPositions(data, {})).toBe(data);
  });
});

describe("architecture canvas component", () => {
  it("renders every part, label and group on the server", () => {
    const html = renderToString(createElement(Architecture, data));
    expect(html).toContain("Managed database");
    expect(html).toContain("VPC 10.0.0.0/16");
    expect(html).toContain("cache miss");
    expect(html).toContain("Show traffic");
    expect(html).toContain('role="img"');
  });
});
