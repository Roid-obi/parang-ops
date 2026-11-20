import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { SankeyLink, SankeyNode } from "../../types/dashboard";
import { CHART_PALETTE } from "./chartColors";

interface SankeyDiagramProps {
  nodes: SankeyNode[];
  links: SankeyLink[];
  /** Rendered inside the hover tooltip and the node labels. */
  formatValue: (value: number) => string;
  height?: number;
}

/** Vertical gap between two stacked node slots, in px. */
const NODE_GAP = 8;
const NODE_WIDTH = 12;
/** Every node gets at least this much vertical room, so its two-line
 * label (name + value) never collides with its neighbour's — a tiny
 * supplier still draws a thin bar, but its slot stays readable. */
const MIN_SLOT = 30;
/** Breathing room above the first and below the last slot, so the
 * outermost labels aren't clipped by the SVG edge. */
const PAD_Y = 12;
/** Space between a node bar and its label text. */
const LABEL_OFFSET = 8;
/** Side gutters size themselves to the longest label, within these. */
const MIN_GUTTER = 72;
const MAX_GUTTER_RATIO = 0.28;
const NAME_FONT = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
const VALUE_FONT = '400 10px "JetBrains Mono", ui-monospace, monospace';

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string): number {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 6.5;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

/** Shortens `text` with an ellipsis until it fits `maxWidth`. */
function fitText(text: string, font: string, maxWidth: number): string {
  if (textWidth(text, font) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (textWidth(text.slice(0, mid).trimEnd() + "…", font) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo).trimEnd() + "…" : "…";
}

interface LaidOutNode extends SankeyNode {
  /** The name as drawn — ellipsised if it didn't fit its gutter. */
  label: string;
  x: number;
  y: number;
  height: number;
  value: number;
  color: string;
}

interface LaidOutLink extends SankeyLink {
  path: string;
  width: number;
  color: string;
  sourceName: string;
  targetName: string;
}

/**
 * A dependency-free Sankey: four fixed stages (Suppliers → Stock
 * Purchase → Product Categories → HPP / Gross Profit), but every NODE
 * inside them comes from the data — the component never names a
 * supplier or a category itself.
 *
 * Layout is the standard one-pass Sankey: a node's height is its
 * throughput (the larger of what flows in and what flows out) scaled to
 * the tallest column, and each link leaves/arrives stacked in node
 * order, so ribbon thickness is directly comparable to node height.
 * Colours come from the shared CHART_PALETTE — nothing is hard-coded
 * here, and links inherit their source node's colour so a supplier can
 * be traced across the whole diagram.
 *
 * Written by hand rather than pulling in d3-sankey: this is one chart
 * with one fixed topology, and the whole layout is the ~60 lines below.
 */
export default function SankeyDiagram({
  nodes,
  links,
  formatValue,
  height = 420,
}: SankeyDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<{
    x: number;
    y: number;
    label: string;
    /** Which ribbon is under the cursor, so only that one lights up. */
    linkId: string | null;
  } | null>(null);

  // Responsive: the SVG is measured off its container rather than given
  // a fixed viewBox, so ribbons stay proportional at any card width.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(() => {
    if (width <= 0 || nodes.length === 0) {
      return { nodes: [] as LaidOutNode[], links: [] as LaidOutLink[], height };
    }

    const inflow = new Map<string, number>();
    const outflow = new Map<string, number>();
    for (const link of links) {
      outflow.set(link.source, (outflow.get(link.source) ?? 0) + link.value);
      inflow.set(link.target, (inflow.get(link.target) ?? 0) + link.value);
    }
    // Throughput, not just inflow: the first column has no inflow and
    // the last has no outflow, so either alone would collapse a column.
    const valueOf = (id: string) => Math.max(inflow.get(id) ?? 0, outflow.get(id) ?? 0);

    const columns = [0, 1, 2, 3].map((c) => nodes.filter((n) => n.column === c));
    const tallestColumn = Math.max(
      ...columns.map((col) => col.reduce((sum, n) => sum + valueOf(n.id), 0)),
      1
    );
    const maxNodeCount = Math.max(...columns.map((col) => col.length), 1);
    const plotHeight = Math.max(height - PAD_Y * 2 - (maxNodeCount - 1) * NODE_GAP, 120);
    const scale = plotHeight / tallestColumn;

    // Gutters fit the widest label of the outer columns (suppliers on the
    // left, HPP / Gross Profit on the right), capped so the ribbons keep
    // most of the width; anything still too long is ellipsised.
    const maxGutter = Math.max(MIN_GUTTER, width * MAX_GUTTER_RATIO);
    const gutterFor = (col: SankeyNode[]) =>
      Math.min(
        Math.max(
          MIN_GUTTER,
          ...col.map(
            (n) =>
              Math.max(
                textWidth(n.name, NAME_FONT),
                textWidth(formatValue(valueOf(n.id)), VALUE_FONT)
              ) +
              LABEL_OFFSET +
              4
          )
        ),
        maxGutter
      );
    const leftGutter = gutterFor(columns[0]);
    const rightGutter = gutterFor(columns[3]);
    const innerWidth = Math.max(width - leftGutter - rightGutter, 120);
    const columnX = (c: number) => leftGutter + (innerWidth - NODE_WIDTH) * (c / 3);
    // Outer columns label into their gutter; middle columns label to
    // their right, into the space before the next column.
    const labelRoomFor = (c: number) =>
      c === 0
        ? leftGutter - LABEL_OFFSET - 4
        : c === 3
        ? rightGutter - LABEL_OFFSET - 4
        : innerWidth / 3 - NODE_WIDTH - LABEL_OFFSET * 2;

    // Each node's slot is its bar height, but never less than MIN_SLOT;
    // the chart grows taller when a column needs more room than `height`.
    const slotOf = (id: string) => Math.max(valueOf(id) * scale, MIN_SLOT);
    const columnHeights = columns.map(
      (col) =>
        col.reduce((sum, n) => sum + slotOf(n.id), 0) + Math.max(col.length - 1, 0) * NODE_GAP
    );
    const chartHeight = Math.max(height, Math.max(...columnHeights) + PAD_Y * 2);

    const laidOut = new Map<string, LaidOutNode>();
    columns.forEach((col, columnIndex) => {
      // Each column is centred against the tallest one, which reads far
      // better than top-aligning when columns carry different totals.
      let cursor = Math.max((chartHeight - columnHeights[columnIndex]) / 2, PAD_Y);
      const room = labelRoomFor(columnIndex);
      col.forEach((node) => {
        const nodeHeight = Math.max(valueOf(node.id) * scale, 2);
        const slot = slotOf(node.id);
        laidOut.set(node.id, {
          ...node,
          label: fitText(node.name, NAME_FONT, room),
          x: columnX(columnIndex),
          y: cursor + (slot - nodeHeight) / 2,
          height: nodeHeight,
          value: valueOf(node.id),
          color: CHART_PALETTE[nodes.indexOf(node) % CHART_PALETTE.length],
        });
        cursor += slot + NODE_GAP;
      });
    });

    // Ribbons leave and arrive stacked, in the order their nodes appear.
    const sourceCursor = new Map<string, number>();
    const targetCursor = new Map<string, number>();
    const laidOutLinks: LaidOutLink[] = [];
    for (const link of links) {
      const source = laidOut.get(link.source);
      const target = laidOut.get(link.target);
      if (!source || !target || link.value <= 0) continue;

      const ribbon = Math.max(link.value * scale, 1);
      const y0 = source.y + (sourceCursor.get(link.source) ?? 0) + ribbon / 2;
      const y1 = target.y + (targetCursor.get(link.target) ?? 0) + ribbon / 2;
      sourceCursor.set(link.source, (sourceCursor.get(link.source) ?? 0) + ribbon);
      targetCursor.set(link.target, (targetCursor.get(link.target) ?? 0) + ribbon);

      const x0 = source.x + NODE_WIDTH;
      const x1 = target.x;
      const midX = (x0 + x1) / 2;
      laidOutLinks.push({
        ...link,
        width: ribbon,
        color: source.color,
        sourceName: source.name,
        targetName: target.name,
        path: `M${x0},${y0} C${midX},${y0} ${midX},${y1} ${x1},${y1}`,
      });
    }

    return { nodes: [...laidOut.values()], links: laidOutLinks, height: chartHeight };
  }, [nodes, links, width, height, formatValue]);

  return (
    <div ref={containerRef} className="relative w-full">
      <svg width="100%" height={layout.height} role="img" aria-label="Inventory flow diagram">
        <g>
          {layout.links.map((link, i) => {
            const id = `${link.source}->${link.target}`;
            return (
              <path
                key={id}
                d={link.path}
                fill="none"
                stroke={link.color}
                strokeWidth={link.width}
                strokeOpacity={hovered?.linkId === id ? 0.6 : 0.28}
                style={{
                  transition: "stroke-opacity 0.15s ease",
                  animation: `fade-in 0.4s ease-out ${i * 25}ms backwards`,
                }}
                onMouseMove={(e) => {
                  const box = containerRef.current?.getBoundingClientRect();
                  setHovered({
                    x: e.clientX - (box?.left ?? 0),
                    y: e.clientY - (box?.top ?? 0),
                    label: `${link.sourceName} → ${link.targetName}: ${formatValue(link.value)}`,
                    linkId: id,
                  });
                }}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
        </g>

        <g>
          {layout.nodes.map((node) => {
            const labelOnLeft = node.column === 0;
            return (
              <g
                key={node.id}
                onMouseMove={(e) => {
                  const box = containerRef.current?.getBoundingClientRect();
                  setHovered({
                    x: e.clientX - (box?.left ?? 0),
                    y: e.clientY - (box?.top ?? 0),
                    label: `${node.name}: ${formatValue(node.value)}`,
                    linkId: null,
                  });
                }}
                onMouseLeave={() => setHovered(null)}
              >
                <rect
                  x={node.x}
                  y={node.y}
                  width={NODE_WIDTH}
                  height={node.height}
                  rx={3}
                  fill={node.color}
                  opacity={0.85}
                  style={{ transition: "opacity 0.15s ease" }}
                />
                <text
                  x={labelOnLeft ? node.x - LABEL_OFFSET : node.x + NODE_WIDTH + LABEL_OFFSET}
                  y={node.y + node.height / 2 - 4}
                  textAnchor={labelOnLeft ? "end" : "start"}
                  className="fill-parang-text text-[11px] font-semibold"
                >
                  {node.label}
                </text>
                <text
                  x={labelOnLeft ? node.x - LABEL_OFFSET : node.x + NODE_WIDTH + LABEL_OFFSET}
                  y={node.y + node.height / 2 + 9}
                  textAnchor={labelOnLeft ? "end" : "start"}
                  className="fill-parang-subtle text-[10px] font-mono"
                >
                  {formatValue(node.value)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {hovered && (
        <div
          className="pointer-events-none absolute z-10 rounded-md bg-parang-text px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
          style={{
            left: Math.min(hovered.x + 12, Math.max(width - 220, 0)),
            top: hovered.y + 12,
            maxWidth: 220,
          }}
        >
          {hovered.label}
        </div>
      )}
    </div>
  );
}
