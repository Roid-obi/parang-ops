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

/** Vertical gap between two stacked node boxes, in px. */
const NODE_GAP = 14;
const NODE_WIDTH = 12;
/** Room reserved beside each column for its text label. */
const LABEL_GUTTER = 120;

interface LaidOutNode extends SankeyNode {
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
      return { nodes: [] as LaidOutNode[], links: [] as LaidOutLink[] };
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
    const plotHeight = Math.max(height - (maxNodeCount - 1) * NODE_GAP, 40);
    const scale = plotHeight / tallestColumn;

    const innerWidth = Math.max(width - LABEL_GUTTER * 2, 120);
    const columnX = (c: number) => LABEL_GUTTER + (innerWidth - NODE_WIDTH) * (c / 3);

    const laidOut = new Map<string, LaidOutNode>();
    columns.forEach((col, columnIndex) => {
      const columnHeight =
        col.reduce((sum, n) => sum + valueOf(n.id) * scale, 0) + (col.length - 1) * NODE_GAP;
      // Each column is centred against the tallest one, which reads far
      // better than top-aligning when columns carry different totals.
      let cursor = Math.max((height - columnHeight) / 2, 0);
      col.forEach((node) => {
        const nodeHeight = Math.max(valueOf(node.id) * scale, 2);
        laidOut.set(node.id, {
          ...node,
          x: columnX(columnIndex),
          y: cursor,
          height: nodeHeight,
          value: valueOf(node.id),
          color: CHART_PALETTE[nodes.indexOf(node) % CHART_PALETTE.length],
        });
        cursor += nodeHeight + NODE_GAP;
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

    return { nodes: [...laidOut.values()], links: laidOutLinks };
  }, [nodes, links, width, height]);

  return (
    <div ref={containerRef} className="relative w-full">
      <svg width="100%" height={height} role="img" aria-label="Inventory flow diagram">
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
                  x={labelOnLeft ? node.x - 8 : node.x + NODE_WIDTH + 8}
                  y={node.y + node.height / 2 - 4}
                  textAnchor={labelOnLeft ? "end" : "start"}
                  className="fill-parang-text text-[11px] font-semibold"
                >
                  {node.name}
                </text>
                <text
                  x={labelOnLeft ? node.x - 8 : node.x + NODE_WIDTH + 8}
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
