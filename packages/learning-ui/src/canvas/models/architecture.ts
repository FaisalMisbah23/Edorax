// The architecture canvas model: a system diagram written as data (parts,
// arrows and nested groups), so the chapter stores code, not a picture. An
// author or the course agent writes the JSON or YAML in a ```canvas fence; the
// reader lays it out, draws it as SVG with the lab's part icons, and lets the
// learner tap a part to see what it does or drag it to look closer. Everything
// here is pure, so the layout is the same on the server, in tests and in the reader.

import { z } from "zod";
import { textWidth } from "../../shared/diagram/text";
import type { LabFamily, LabRole } from "../../lab-ui/bench";
import { ROLE_FAMILY } from "../../lab-ui/bench";

/** The part types: the lab's roles (so the icons match the design labs) plus `external`, a service you do not run. */
export const ARCH_NODE_TYPES = [
  "client",
  "dns",
  "cdn",
  "firewall",
  "limiter",
  "balancer",
  "gateway",
  "compute",
  "function",
  "worker",
  "cache",
  "database",
  "nosql",
  "search",
  "queue",
  "stream",
  "storage",
  "external",
] as const satisfies readonly (LabRole | "external")[];

export type ArchNodeType = (typeof ARCH_NODE_TYPES)[number];

/** Plain words for each type, used in the details panel and the text alternative. */
export const ARCH_TYPE_LABEL: Record<ArchNodeType, string> = {
  client: "Client",
  dns: "DNS",
  cdn: "CDN",
  firewall: "Firewall",
  limiter: "Rate limiter",
  balancer: "Load balancer",
  gateway: "API gateway",
  compute: "Server",
  function: "Function",
  worker: "Worker",
  cache: "Cache",
  database: "Database",
  nosql: "NoSQL database",
  search: "Search index",
  queue: "Queue",
  stream: "Stream",
  storage: "File storage",
  external: "Outside service",
};

const text = z.string().min(1);
const id = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z0-9_-]+$/, "use letters, numbers, - or _ in an id");

export const architectureNodeSchema = z
  .object({
    id,
    type: z.enum(ARCH_NODE_TYPES),
    label: z.string().min(1).max(40),
    tech: z.string().max(32).optional(),
    desc: z.string().max(240).optional(),
    /** Optional fixed position in grid units (column, row). Set both or neither. */
    x: z.number().min(-20).max(40).optional(),
    y: z.number().min(-20).max(40).optional(),
  })
  .passthrough();

export const architectureEdgeSchema = z
  .object({
    from: id,
    to: id,
    label: z.string().max(24).optional(),
  })
  .passthrough();

export const architectureGroupSchema = z
  .object({
    id,
    label: z.string().min(1).max(32),
    /** Part ids or group ids. A group inside a group draws inside it. */
    members: z.array(id).min(1).max(30),
  })
  .passthrough();

export const architectureDataSchema = z
  .object({
    title: text,
    purpose: z.string().default(""),
    limits: text,
    nodes: z.array(architectureNodeSchema).min(2).max(30),
    edges: z.array(architectureEdgeSchema).max(60).default([]),
    groups: z.array(architectureGroupSchema).max(12).default([]),
    /** Moving dots along the arrows. On by default; always off under reduced motion. */
    flow: z.boolean().default(true),
    hint: z.string().max(160).optional(),
  })
  .passthrough();

export type ArchitectureData = z.infer<typeof architectureDataSchema>;
export type ArchitectureNode = z.infer<typeof architectureNodeSchema>;
export type ArchitectureEdge = z.infer<typeof architectureEdgeSchema>;
export type ArchitectureGroup = z.infer<typeof architectureGroupSchema>;

/** Problems a schema cannot see: ids that clash, arrows and groups that name a part that does not exist. */
export function checkArchitecture(data: Pick<ArchitectureData, "nodes" | "edges" | "groups">): string[] {
  const problems: string[] = [];
  const nodeIds = new Set<string>();
  for (const node of data.nodes) {
    if (nodeIds.has(node.id)) problems.push(`The id "${node.id}" is used by two parts. Give each part its own id.`);
    nodeIds.add(node.id);
    if ((node.x === undefined) !== (node.y === undefined)) problems.push(`Part "${node.id}" has only one of x and y. Set both or neither.`);
  }
  const groupIds = new Set<string>();
  for (const group of data.groups) {
    if (nodeIds.has(group.id) || groupIds.has(group.id)) problems.push(`The id "${group.id}" is used twice. A group needs an id no part or group uses.`);
    groupIds.add(group.id);
  }
  data.edges.forEach((edge, i) => {
    if (!nodeIds.has(edge.from)) problems.push(`Arrow ${i + 1} starts at "${edge.from}", but there is no part with that id.`);
    if (!nodeIds.has(edge.to)) problems.push(`Arrow ${i + 1} points to "${edge.to}", but there is no part with that id.`);
    if (edge.from === edge.to) problems.push(`Arrow ${i + 1} points from "${edge.from}" to itself. Remove it or point it at another part.`);
  });
  const parent = new Map<string, string>();
  for (const group of data.groups) {
    for (const member of group.members) {
      if (!nodeIds.has(member) && !groupIds.has(member)) problems.push(`Group "${group.id}" lists "${member}", but there is no part or group with that id.`);
      else if (parent.has(member)) problems.push(`"${member}" is in two groups ("${parent.get(member)}" and "${group.id}"). Put it in one, and nest the groups instead.`);
      else parent.set(member, group.id);
    }
  }
  for (const group of data.groups) {
    const seen = new Set<string>([group.id]);
    let up = parent.get(group.id);
    while (up) {
      if (seen.has(up)) {
        problems.push(`Group "${group.id}" ends up inside itself. Check the members of the groups around it.`);
        break;
      }
      seen.add(up);
      up = parent.get(up);
    }
  }
  return problems;
}

// ------------------------------------------------------------------ layout

export const NODE_H = 58;
const ROW_STEP = NODE_H + 40;
const COL_GAP = 84;
const MIN_NODE_W = 150;
const PAD = 24;
const GROUP_LABEL = 22;

/** A part's width: wide enough for its name and its technology line, so no text leaves the card. */
export function nodeWidth(node: Pick<ArchitectureNode, "label" | "tech">): number {
  const label = textWidth(node.label, 14);
  const tech = node.tech ? node.tech.length * 11 * 0.62 : 0;
  return Math.ceil(Math.max(MIN_NODE_W, 54 + 16 + Math.max(label, tech)));
}

export type Box = { x: number; y: number; w: number; h: number };
export type LaidNode = Box & { node: ArchitectureNode };
export type LaidGroup = Box & { group: ArchitectureGroup; depth: number };
export type LaidEdge = { edge: ArchitectureEdge; index: number; d: string; mid: { x: number; y: number } };
/** `right`: columns run left to right (wide panels). `down`: the same columns become rows, for a phone. */
export type ArchDirection = "right" | "down";
export type ArchitectureLayout = {
  direction: ArchDirection;
  nodes: Record<string, LaidNode>;
  groups: LaidGroup[];
  edges: LaidEdge[];
  viewBox: Box;
  /** Grid units: one column step and one row step, for turning dragged pixels back into x and y. */
  colStep: number;
  rowStep: number;
};

const DOWN_GAP = 16;
const DOWN_STEP = NODE_H + 64;

/** Turns a position in SVG units back into grid units (column, row), whatever the direction. */
export function toGrid(layout: Pick<ArchitectureLayout, "direction" | "colStep" | "rowStep">, x: number, y: number): [number, number] {
  return layout.direction === "down" ? [y / layout.rowStep, x / layout.colStep] : [x / layout.colStep, y / layout.rowStep];
}

/** Grid positions (column, row) for every part: columns follow the arrows, rows are centred, fixed x and y win. */
export function gridPositions(
  data: Pick<ArchitectureData, "nodes" | "edges" | "groups">,
  overrides: Record<string, [number, number]> = {},
): Record<string, [number, number]> {
  const ids = new Set(data.nodes.map((n) => n.id));
  const layer: Record<string, number> = Object.fromEntries(data.nodes.map((n) => [n.id, 0]));
  const edges = data.edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  // Longest path from a source, capped so a loop cannot run forever.
  const cap = data.nodes.length;
  for (let pass = 0; pass < cap; pass++) {
    let changed = false;
    for (const e of edges) {
      const next = Math.min(cap, layer[e.from] + 1);
      if (next > layer[e.to]) {
        layer[e.to] = next;
        changed = true;
      }
    }
    if (!changed) break;
  }
  // Keep parts of one group next to each other inside a column.
  const parent = new Map<string, string>();
  for (const g of data.groups) for (const m of g.members) if (!parent.has(m)) parent.set(m, g.id);
  const outer = (nodeId: string) => {
    let top: string | undefined;
    let up = parent.get(nodeId);
    for (let i = 0; up && i < 12; i++) {
      top = up;
      up = parent.get(up);
    }
    return top ?? "";
  };
  const columns = new Map<number, ArchitectureNode[]>();
  data.nodes.forEach((n) => {
    const list = columns.get(layer[n.id]) ?? [];
    list.push(n);
    columns.set(layer[n.id], list);
  });
  const order = new Map(data.nodes.map((n, i) => [n.id, i]));
  const tallest = Math.max(...[...columns.values()].map((c) => c.length));
  const pos: Record<string, [number, number]> = {};
  for (const [col, list] of columns) {
    const groupFirst = new Map<string, number>();
    list.forEach((n) => {
      const g = outer(n.id);
      if (!groupFirst.has(g)) groupFirst.set(g, order.get(n.id) ?? 0);
    });
    const sorted = [...list].sort(
      (a, b) => (groupFirst.get(outer(a.id)) ?? 0) - (groupFirst.get(outer(b.id)) ?? 0) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
    );
    sorted.forEach((n, i) => {
      pos[n.id] = [col, i + (tallest - sorted.length) / 2];
    });
  }
  for (const n of data.nodes) if (typeof n.x === "number" && typeof n.y === "number") pos[n.id] = [n.x, n.y];
  for (const [nodeId, xy] of Object.entries(overrides)) if (ids.has(nodeId)) pos[nodeId] = xy;
  return pos;
}

/** A point on a cubic curve, used to place an arrow's label at the middle of its curve. */
function cubicMid(p0: number[], c1: number[], c2: number[], p3: number[]) {
  return { x: (p0[0] + 3 * c1[0] + 3 * c2[0] + p3[0]) / 8, y: (p0[1] + 3 * c1[1] + 3 * c2[1] + p3[1]) / 8 };
}

/** Lays the diagram out in SVG units. Pure: the same data and overrides always give the same picture. */
export function layoutArchitecture(
  data: Pick<ArchitectureData, "nodes" | "edges" | "groups">,
  overrides: Record<string, [number, number]> = {},
  direction: ArchDirection = "right",
): ArchitectureLayout {
  const widths = Object.fromEntries(data.nodes.map((n) => [n.id, nodeWidth(n)]));
  const widest = Math.max(...Object.values(widths));
  const down = direction === "down";
  const colStep = down ? widest + DOWN_GAP : widest + COL_GAP;
  const rowStep = down ? DOWN_STEP : ROW_STEP;
  const grid = gridPositions(data, overrides);
  const nodes: Record<string, LaidNode> = {};
  for (const n of data.nodes) {
    const [gx, gy] = grid[n.id];
    nodes[n.id] = down
      ? { x: gy * colStep, y: gx * rowStep, w: widths[n.id], h: NODE_H, node: n }
      : { x: gx * colStep, y: gy * ROW_STEP, w: widths[n.id], h: NODE_H, node: n };
  }
  if (down) {
    // Pack each row by the real card widths, so a phone does not pay for the widest card in every slot.
    // Parts with a fixed or dragged position keep the plain grid.
    const fixed = new Set([...data.nodes.filter((n) => typeof n.x === "number" && typeof n.y === "number").map((n) => n.id), ...Object.keys(overrides)]);
    const rows = new Map<number, string[]>();
    for (const n of data.nodes) {
      if (fixed.has(n.id)) continue;
      const list = rows.get(grid[n.id][0]) ?? [];
      list.push(n.id);
      rows.set(grid[n.id][0], list);
    }
    // Neighbours in different groups need room for the group borders between them.
    const parentOf = new Map<string, string>();
    for (const g of data.groups) for (const m of g.members) if (!parentOf.has(m)) parentOf.set(m, g.id);
    const chain = (nodeId: string) => {
      const out: string[] = [];
      for (let up = parentOf.get(nodeId); up && out.length < 12; up = parentOf.get(up)) out.push(up);
      return out;
    };
    const gapBetween = (a: string, b: string) => {
      const ca = chain(a);
      const cb = chain(b);
      const differ = ca.filter((g) => !cb.includes(g)).length + cb.filter((g) => !ca.includes(g)).length;
      return DOWN_GAP * 3 + differ * 24;
    };
    const centre = (Math.max(...data.nodes.map((n) => grid[n.id][1])) * colStep + widest) / 2;
    for (const ids of rows.values()) {
      ids.sort((a, b) => grid[a][1] - grid[b][1]);
      const gaps = ids.slice(1).map((nodeId, i) => gapBetween(ids[i], nodeId));
      const total = ids.reduce((sum, nodeId) => sum + widths[nodeId], 0) + gaps.reduce((sum, g) => sum + g, 0);
      let x = centre - total / 2;
      ids.forEach((nodeId, i) => {
        nodes[nodeId].x = x;
        x += widths[nodeId] + (gaps[i] ?? 0);
      });
    }
  }

  const byId = new Map(data.groups.map((g) => [g.id, g]));
  const depthOf = (g: ArchitectureGroup, guard = 0): number =>
    guard > 12 ? 1 : 1 + Math.max(0, ...g.members.map((m) => byId.get(m)).filter((x): x is ArchitectureGroup => !!x).map((x) => depthOf(x, guard + 1)));
  const boxOf = (memberId: string, guard = 0): Box | null => {
    const laid = nodes[memberId];
    if (laid) return { x: laid.x, y: laid.y, w: laid.w, h: laid.h };
    const g = byId.get(memberId);
    if (!g || guard > 12) return null;
    const inner = g.members.map((m) => boxOf(m, guard + 1)).filter((b): b is Box => !!b);
    if (!inner.length) return null;
    const pad = 14 + 6 * (depthOf(g) - 1);
    const x0 = Math.min(...inner.map((b) => b.x)) - pad;
    const y0 = Math.min(...inner.map((b) => b.y)) - pad - GROUP_LABEL;
    const x1 = Math.max(...inner.map((b) => b.x + b.w)) + pad;
    const y1 = Math.max(...inner.map((b) => b.y + b.h)) + pad;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const laidGroups = (): LaidGroup[] =>
    data.groups
      .map((g) => ({ g, b: boxOf(g.id), depth: depthOf(g) }))
      .filter((x): x is { g: ArchitectureGroup; b: Box; depth: number } => !!x.b)
      // Outer groups first, so inner ones draw on top.
      .sort((a, b) => b.depth - a.depth)
      .map(({ g, b, depth }) => ({ ...b, group: g, depth }));
  let groups = laidGroups();
  if (down && groups.length) {
    // A group box spans every row its members sit in, so a part outside the group can still land under it.
    // Push such a part (and the parts after it in its row) clear of the box. Fixed and dragged parts stay put.
    const members = new Map<string, Set<string>>();
    const collect = (groupId: string, guard = 0): Set<string> => {
      const out = new Set<string>();
      const g = byId.get(groupId);
      if (!g || guard > 12) return out;
      for (const m of g.members) {
        if (nodes[m]) out.add(m);
        else for (const x of collect(m, guard + 1)) out.add(x);
      }
      return out;
    };
    for (const g of data.groups) members.set(g.id, collect(g.id));
    const fixed = new Set([...data.nodes.filter((n) => typeof n.x === "number" && typeof n.y === "number").map((n) => n.id), ...Object.keys(overrides)]);
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (const g of groups) {
        const inside = members.get(g.group.id) ?? new Set<string>();
        for (const laid of Object.values(nodes)) {
          if (inside.has(laid.node.id) || fixed.has(laid.node.id)) continue;
          const overlaps = laid.x < g.x + g.w && laid.x + laid.w > g.x && laid.y < g.y + g.h && laid.y + laid.h > g.y;
          if (!overlaps) continue;
          const toRight = laid.x + laid.w / 2 >= g.x + g.w / 2;
          const shift = toRight ? g.x + g.w + DOWN_GAP - laid.x : g.x - DOWN_GAP - (laid.x + laid.w);
          for (const other of Object.values(nodes)) {
            if (other.y !== laid.y || fixed.has(other.node.id)) continue;
            if (toRight ? other.x >= laid.x : other.x <= laid.x) other.x += shift;
          }
          changed = true;
        }
      }
      if (!changed) break;
      groups = laidGroups();
    }
  }

  const pairs = new Set(data.edges.map((e) => `${e.from}>${e.to}`));
  const edges: LaidEdge[] = [];
  data.edges.forEach((edge, index) => {
    const A = nodes[edge.from];
    const B = nodes[edge.to];
    if (!A || !B || edge.from === edge.to) return;
    // Two arrows between the same parts sit side by side instead of on top of each other.
    const back = pairs.has(`${edge.to}>${edge.from}`) ? (edge.from < edge.to ? -8 : 8) : 0;
    let p0: number[], p3: number[], c1: number[], c2: number[];
    const sideways = down ? Math.abs(B.y - A.y) <= 20 : Math.abs(B.x - A.x) > 20;
    if (sideways) {
      const dir = B.x > A.x ? 1 : -1;
      p0 = [A.x + (dir > 0 ? A.w : 0), A.y + NODE_H / 2 + back];
      p3 = [B.x + (dir > 0 ? 0 : B.w), B.y + NODE_H / 2 + back];
      const dx = Math.max(40, Math.abs(p3[0] - p0[0]) / 2) * dir;
      c1 = [p0[0] + dx, p0[1]];
      c2 = [p3[0] - dx, p3[1]];
    } else {
      const dir = B.y > A.y ? 1 : -1;
      p0 = [A.x + A.w / 2 + back, A.y + (dir > 0 ? NODE_H : 0)];
      p3 = [B.x + B.w / 2 + back, B.y + (dir > 0 ? 0 : NODE_H)];
      const dy = Math.max(24, Math.abs(p3[1] - p0[1]) / 2) * dir;
      c1 = [p0[0], p0[1] + dy];
      c2 = [p3[0], p3[1] - dy];
    }
    const r = (v: number) => Math.round(v * 10) / 10;
    const d = `M${r(p0[0])} ${r(p0[1])} C${r(c1[0])} ${r(c1[1])} ${r(c2[0])} ${r(c2[1])} ${r(p3[0])} ${r(p3[1])}`;
    edges.push({ edge, index, d, mid: cubicMid(p0, c1, c2, p3) });
  });

  const boxes: Box[] = [...Object.values(nodes), ...groups];
  const minX = Math.min(...boxes.map((b) => b.x)) - PAD;
  const minY = Math.min(...boxes.map((b) => b.y)) - PAD;
  const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + PAD;
  const maxY = Math.max(...boxes.map((b) => b.y + b.h)) + PAD;
  return { direction, nodes, groups, edges, viewBox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY }, colStep, rowStep };
}

/** An arrow label's pill width in SVG units (11px monospace). */
export function edgeLabelWidth(label: string): number {
  return Math.ceil(label.length * 11 * 0.62 + 12);
}

/** Snaps a dragged position to a twentieth of a grid step, so the saved code stays short. */
export function snapGrid(value: number): number {
  return Math.round(value * 20) / 20;
}

// ------------------------------------------------------------------ words

/** What a part receives from and sends to, for the details panel. */
export function connectionsOf(data: Pick<ArchitectureData, "nodes" | "edges">, nodeId: string) {
  const name = (x: string) => data.nodes.find((n) => n.id === x)?.label ?? x;
  const describe = (other: string, label?: string) => (label ? `${name(other)} (${label})` : name(other));
  return {
    from: data.edges.filter((e) => e.to === nodeId).map((e) => describe(e.from, e.label)),
    to: data.edges.filter((e) => e.from === nodeId).map((e) => describe(e.to, e.label)),
  };
}

/** The text alternative: every part and every arrow in words, so a screen reader gets the whole diagram. */
export function describeArchitecture(data: Pick<ArchitectureData, "title" | "nodes" | "edges" | "groups">): string {
  const name = (x: string) => data.nodes.find((n) => n.id === x)?.label ?? data.groups.find((g) => g.id === x)?.label ?? x;
  const parts = data.nodes.map((n) => `${n.label} (${ARCH_TYPE_LABEL[n.type].toLowerCase()}${n.tech ? `, ${n.tech}` : ""})`);
  const sentences = [`${data.title}. ${data.nodes.length} parts: ${parts.join(", ")}.`];
  for (const g of data.groups) sentences.push(`${g.label} contains ${g.members.map(name).join(", ")}.`);
  for (const e of data.edges) sentences.push(`${name(e.from)} sends to ${name(e.to)}${e.label ? `: ${e.label}` : ""}.`);
  return sentences.join(" ");
}

/** The colour family of a part type; `external` has none and is drawn in the muted ink. */
export function familyOfType(type: ArchNodeType): LabFamily | "external" {
  return type === "external" ? "external" : ROLE_FAMILY[type];
}

/** The diagram as code again, with dragged parts written back as x and y, for an author to paste into the chapter. */
export function withPositions(data: ArchitectureData, overrides: Record<string, [number, number]>): ArchitectureData {
  if (!Object.keys(overrides).length) return data;
  const grid = gridPositions(data, overrides);
  return {
    ...data,
    nodes: data.nodes.map((n) => ({ ...n, x: snapGrid(grid[n.id][0]), y: snapGrid(grid[n.id][1]) })),
  };
}

/** The fields an author writes, in a stable order, for the "Copy code" button. */
export function architectureToCode(data: ArchitectureData): string {
  const clean = {
    title: data.title,
    purpose: data.purpose || undefined,
    limits: data.limits,
    nodes: data.nodes.map(({ id: nodeId, type, label, tech, desc, x, y }) => ({ id: nodeId, type, label, tech, desc, x, y })),
    edges: data.edges.map(({ from, to, label }) => ({ from, to, label })),
    groups: data.groups.length ? data.groups.map(({ id: groupId, label, members }) => ({ id: groupId, label, members })) : undefined,
  };
  return JSON.stringify({ renderer: "architecture", ...clean }, null, 2);
}
