"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "../../lib/utils";
import { Glyph } from "../../lab-ui/Glyph";
import { BeatButton, BeatFrame } from "./beat-frame";
import { useReducedMotion } from "./beat-parts";
import { DotGrid } from "./svg-parts";
import { FlowPulse } from "./flow-pulse";
import { TONES } from "./tones";
import {
  ARCH_TYPE_LABEL,
  NODE_H,
  architectureToCode,
  connectionsOf,
  describeArchitecture,
  edgeLabelWidth,
  familyOfType,
  layoutArchitecture,
  snapGrid,
  toGrid,
  withPositions,
  type ArchitectureData,
} from "../models/architecture";

// A system diagram drawn from data: parts with the lab's icons, arrows with
// short labels, and dashed boxes for networks or services that hold other
// parts. Tap a part to see what it does and what it talks to; drag it to move
// it. Moving dots show which way traffic goes. The chapter stores the data, so
// the picture stays sharp, editable and searchable. See architecture.spec.md.

/** Theme-aware text colour per part family. The icon and its tile use currentColor. */
const FAMILY_CLASS: Record<ReturnType<typeof familyOfType>, string> = {
  ingress: "text-indigo-600 dark:text-indigo-400",
  routing: "text-violet-600 dark:text-violet-400",
  compute: "text-sky-600 dark:text-sky-400",
  cache: "text-amber-600 dark:text-amber-400",
  data: "text-emerald-600 dark:text-emerald-400",
  bus: "text-teal-600 dark:text-teal-400",
  external: "text-muted-foreground",
};

const DRAG_START = 4;
/** The smallest scale at which card text stays readable (14px names draw at about 9px). */
const READABLE = 0.62;

/** A cloud, for a service outside the system, on the same 18 by 18 grid as the lab glyphs. */
function CloudGlyph({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 18 18" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden focusable="false">
      <path d="M5 14.5h8.5a3 3 0 0 0 .4-6 4.5 4.5 0 0 0-8.7-1A3.5 3.5 0 0 0 5 14.5z" fill="currentColor" fillOpacity="0.2" />
    </svg>
  );
}

type Drag = { id: string; startX: number; startY: number; originX: number; originY: number; moved: boolean };

export function Architecture(props: ArchitectureData) {
  const { title, limits, nodes, edges, groups, hint } = props;
  const [moved, setMoved] = useState<Record<string, [number, number]>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [flow, setFlow] = useState(props.flow ?? true);
  const [dragging, setDragging] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [live, setLive] = useState("");
  const reduced = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const markerId = `arch-arrow-${useId().replace(/:/g, "")}`;

  const data = useMemo(() => ({ nodes, edges, groups }), [nodes, edges, groups]);
  // The panel's width decides the direction: left to right when it fits at a readable size, else top to bottom.
  const boxRef = useRef<HTMLDivElement>(null);
  const [panelW, setPanelW] = useState<number | null>(null);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setPanelW(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const wide = useMemo(() => layoutArchitecture(data, moved, "right"), [data, moved]);
  const direction = panelW !== null && panelW < wide.viewBox.w * READABLE ? "down" : "right";
  const layout = useMemo(() => (direction === "right" ? wide : layoutArchitecture(data, moved, "down")), [direction, wide, data, moved]);
  const description = useMemo(() => describeArchitecture({ title, nodes, edges, groups }), [title, nodes, edges, groups]);
  const { viewBox: vb } = layout;
  const hasMoved = Object.keys(moved).length > 0;

  const linked = selected
    ? new Set([selected, ...edges.filter((e) => e.from === selected || e.to === selected).flatMap((e) => [e.from, e.to])])
    : null;
  const showFlow = flow && !reduced && !dragging;

  const select = (nodeId: string) => {
    const next = selected === nodeId ? null : nodeId;
    setSelected(next);
    const node = nodes.find((n) => n.id === nodeId);
    if (next && node) {
      const c = connectionsOf(data, nodeId);
      setLive(`${node.label}. ${node.desc ?? ""} Gets traffic from ${c.from.length ? c.from.join(", ") : "nothing"}. Sends to ${c.to.length ? c.to.join(", ") : "nothing"}.`);
    } else setLive("Nothing selected.");
  };

  /** A pointer position in SVG units. */
  const toSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return { x: clientX, y: clientY };
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  const onPointerDown = (e: PointerEvent<SVGGElement>, nodeId: string) => {
    if (e.button !== 0) return;
    const laid = layout.nodes[nodeId];
    const p = toSvg(e.clientX, e.clientY);
    drag.current = { id: nodeId, startX: p.x, startY: p.y, originX: laid.x, originY: laid.y, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<SVGGElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = toSvg(e.clientX, e.clientY);
    const dx = p.x - d.startX;
    const dy = p.y - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_START) return;
    if (!d.moved) {
      d.moved = true;
      setDragging(d.id);
    }
    const [gx, gy] = toGrid(layout, d.originX + dx, d.originY + dy);
    setMoved((m) => ({ ...m, [d.id]: [snapGrid(gx), snapGrid(gy)] }));
  };

  const onPointerUp = (nodeId: string) => {
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    if (d && d.moved) {
      setLive(`Moved ${nodes.find((n) => n.id === nodeId)?.label ?? nodeId}.`);
      return;
    }
    select(nodeId);
  };

  const onKey = (e: KeyboardEvent<SVGGElement>, nodeId: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      select(nodeId);
      return;
    }
    // Shift + arrow keys move a part, so dragging has a keyboard way too.
    const step = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key];
    if (!step || !e.shiftKey) return;
    e.preventDefault();
    const laid = layout.nodes[nodeId];
    const [gx, gy] = toGrid(layout, laid.x + step[0], laid.y + step[1]);
    setMoved((m) => ({ ...m, [nodeId]: [snapGrid(gx), snapGrid(gy)] }));
  };

  const reset = () => {
    setMoved({});
    setCopied(false);
    setLive("Back to the original layout.");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(architectureToCode(withPositions(props, moved)));
      setCopied(true);
      setLive("Copied the diagram code with the new positions.");
    } catch {
      setLive("Could not copy. Your browser blocked the clipboard.");
    }
  };

  const sel = selected ? nodes.find((n) => n.id === selected) : undefined;
  const selLinks = sel ? connectionsOf(data, sel.id) : null;

  return (
    <BeatFrame
      label={title}
      limits={limits}
      hint={hint ?? "Tap a part to see what it does. Drag a part to move it."}
      controls={
        <>
          <BeatButton pressed={flow} onClick={() => setFlow((f) => !f)}>
            Show traffic
          </BeatButton>
          {hasMoved ? (
            <>
              <BeatButton onClick={reset}>Reset layout</BeatButton>
              <BeatButton onClick={copy}>{copied ? "Copied" : "Copy code"}</BeatButton>
            </>
          ) : null}
        </>
      }
    >
      {/* w-0 with min-w-full: the drawing scrolls inside this box and never makes the page wider. */}
      <div ref={boxRef} className="w-0 min-w-full overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          width="100%"
          // Top to bottom is the phone layout: it shrinks to show every part, and the panel below gives the readable text.
          style={{ minWidth: direction === "down" ? undefined : Math.min(vb.w, Math.round(vb.w * READABLE)) }}
          role="img"
          aria-label={description}
          className="block select-none"
        >
          <defs>
            <marker id={markerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
              <path d="M0 0L10 5L0 10z" className="fill-muted-foreground" />
            </marker>
          </defs>
          <g transform={`translate(${vb.x} ${vb.y})`}>
            <DotGrid width={vb.w} height={vb.h} />
          </g>

          {layout.groups.map((g) => (
            <g key={g.group.id}>
              <rect
                x={g.x}
                y={g.y}
                width={g.w}
                height={g.h}
                rx={10}
                className={cn(TONES.accent.stroke, g.depth > 1 ? "fill-blue-50/70 dark:fill-blue-500/10" : "fill-muted/40")}
                strokeDasharray="6 4"
                strokeWidth={1.5}
              />
              <text x={g.x + 12} y={g.y + 17} fontSize={12} fontWeight={700} className={TONES.accent.text}>
                {g.group.label}
              </text>
            </g>
          ))}

          {layout.edges.map(({ edge, index, d, mid }) => {
            const dim = linked && !(linked.has(edge.from) && linked.has(edge.to) && (edge.from === selected || edge.to === selected));
            const w = edge.label ? edgeLabelWidth(edge.label) : 0;
            return (
              <g key={index} opacity={dim ? 0.25 : 1}>
                <path d={d} fill="none" strokeWidth={1.8} className="stroke-muted-foreground" markerEnd={`url(#${markerId})`} />
                {showFlow ? (
                  <FlowPulse d={d} mid={[mid.x, mid.y]} stroke={TONES.accent.stroke} fill={TONES.accent.solidFill} />
                ) : null}
                {edge.label ? (
                  <g>
                    <rect x={mid.x - w / 2} y={mid.y - 9} width={w} height={18} rx={4} strokeWidth={1} className="fill-card stroke-border" />
                    <text x={mid.x} y={mid.y + 4} textAnchor="middle" fontSize={11} className="fill-foreground font-mono">
                      {edge.label}
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}

          {nodes.map((n) => {
            const laid = layout.nodes[n.id];
            const dim = linked && !linked.has(n.id);
            const isSel = selected === n.id;
            const family = familyOfType(n.type);
            return (
              <g
                key={n.id}
                role="button"
                tabIndex={0}
                aria-pressed={isSel}
                aria-label={`${n.label}, ${ARCH_TYPE_LABEL[n.type]}${n.tech ? `, ${n.tech}` : ""}`}
                opacity={dim ? 0.3 : 1}
                style={{ touchAction: "none" }}
                className={cn("cursor-grab outline-none [&:focus-visible>rect:first-child]:stroke-blue-600", dragging === n.id && "cursor-grabbing")}
                onPointerDown={(e) => onPointerDown(e, n.id)}
                onPointerMove={onPointerMove}
                onPointerUp={() => onPointerUp(n.id)}
                onPointerCancel={() => {
                  drag.current = null;
                  setDragging(null);
                }}
                onKeyDown={(e) => onKey(e, n.id)}
              >
                <rect
                  x={laid.x}
                  y={laid.y}
                  width={laid.w}
                  height={NODE_H}
                  rx={8}
                  strokeWidth={isSel ? 3 : 1.5}
                  strokeDasharray={n.type === "external" ? "5 4" : undefined}
                  className={cn("fill-card", isSel ? TONES.accent.stroke : "stroke-border")}
                />
                <g className={FAMILY_CLASS[family]} transform={`translate(${laid.x + 10} ${laid.y + 12})`}>
                  <rect width={34} height={34} rx={7} className="fill-current" fillOpacity={0.12} />
                  <g transform="translate(6 6)">{n.type === "external" ? <CloudGlyph size={22} /> : <Glyph role={n.type} size={22} />}</g>
                </g>
                <text x={laid.x + 54} y={laid.y + (n.tech ? 26 : 34)} fontSize={14} fontWeight={700} className="fill-foreground">
                  {n.label}
                </text>
                {n.tech ? (
                  <text x={laid.x + 54} y={laid.y + 43} fontSize={11} className="fill-muted-foreground font-mono">
                    {n.tech}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2 rounded-xl border border-border bg-background/60 px-3 py-2 text-sm">
        {sel && selLinks ? (
          <div>
            <p className="font-mono text-xs uppercase tracking-wide text-muted-foreground">
              {ARCH_TYPE_LABEL[sel.type]}
              {sel.tech ? ` · ${sel.tech}` : ""}
            </p>
            <p className="font-semibold text-foreground">{sel.label}</p>
            {sel.desc ? <p className="mt-1 text-foreground">{sel.desc}</p> : null}
            <p className="mt-1 text-muted-foreground">
              Gets traffic from: <span className="text-foreground">{selLinks.from.length ? selLinks.from.join(", ") : "nothing"}</span>
            </p>
            <p className="text-muted-foreground">
              Sends to: <span className="text-foreground">{selLinks.to.length ? selLinks.to.join(", ") : "nothing"}</span>
            </p>
          </div>
        ) : (
          <p className="text-muted-foreground">Tap a part to see what it does and what it connects to.</p>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {live}
      </p>
    </BeatFrame>
  );
}
