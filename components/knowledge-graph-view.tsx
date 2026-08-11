"use client";

import dynamic from "next/dynamic";
import type {
  ForceGraphMethods,
  ForceGraphProps,
  LinkObject,
  NodeObject,
} from "react-force-graph-2d";
import type { MutableRefObject, ReactElement } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { KnowledgeCard } from "@/lib/knowledge-cards";

type GraphNode = NodeObject<{
  id: string;
  label: string;
  category: KnowledgeCard["category"];
  kind: KnowledgeCard["kind"];
}>;

type GraphLink = LinkObject<GraphNode, { key: string }> & {
  key: string;
};

type ForceGraphComponent = (
  props: ForceGraphProps<GraphNode, GraphLink> & {
    ref?: MutableRefObject<ForceGraphMethods<GraphNode, GraphLink> | undefined>;
  },
) => ReactElement;

const ForceGraph2D = dynamic(() => import("react-force-graph-2d"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[70vh] items-center justify-center rounded-[32px] border border-white/10 bg-slate-950/82 text-sm text-slate-300 backdrop-blur-xl">
      正在載入知識圖譜...
    </div>
  ),
}) as unknown as ForceGraphComponent;

const NEON_BLUE = "#38bdf8";
const SOFT_BLUE = "#7dd3fc";
const INSIGHT_PINK = "#f472b6";
const MUTED_SLATE = "#94a3b8";

export function KnowledgeGraphView({
  data,
  onSelect,
}: {
  data: {
    nodes: GraphNode[];
    links: GraphLink[];
  };
  onSelect: (noteId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const graphRef = useRef<ForceGraphMethods<GraphNode, GraphLink> | undefined>(undefined);
  const zoomedOnLoadRef = useRef(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [isMobile, setIsMobile] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [touchedNodeId, setTouchedNodeId] = useState<string | null>(null);
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);

  useEffect(() => {
    zoomedOnLoadRef.current = false;
  }, [data]);

  useEffect(() => {
    const frameId = requestAnimationFrame(() => {
      setTouchedNodeId(null);
      setHoveredNodeId(null);
      setDraggedNodeId(null);
    });

    return () => cancelAnimationFrame(frameId);
  }, [data]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }

    const updateSize = () => {
      setSize({
        width: element.clientWidth,
        height: Math.max(element.clientHeight, 600),
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const updateViewportMode = () => {
      setIsMobile(window.innerWidth < 768);
    };

    updateViewportMode();
    window.addEventListener("resize", updateViewportMode);

    return () => window.removeEventListener("resize", updateViewportMode);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    container.style.touchAction = "none";

    const canvas = container.querySelector("canvas");
    if (!canvas) {
      return;
    }

    canvas.style.touchAction = "none";
  }, [size.width, size.height]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph || size.width === 0 || size.height === 0) {
      return;
    }

    const chargeForce = graph.d3Force("charge");
    chargeForce?.strength?.(-300);

    const linkForce = graph.d3Force("link");
    linkForce?.distance?.(100);

    graph.d3ReheatSimulation();
  }, [data, size.height, size.width]);

  const graphIndex = useMemo(() => {
    const neighborMap = new Map<string, Set<string>>();
    const linkKeyMap = new Map<string, Set<string>>();

    for (const node of data.nodes) {
      neighborMap.set(node.id, new Set([node.id]));
      linkKeyMap.set(node.id, new Set());
    }

    for (const link of data.links) {
      const sourceId = resolveNodeId(link.source);
      const targetId = resolveNodeId(link.target);

      if (!sourceId || !targetId) {
        continue;
      }

      neighborMap.get(sourceId)?.add(targetId);
      neighborMap.get(targetId)?.add(sourceId);
      linkKeyMap.get(sourceId)?.add(link.key);
      linkKeyMap.get(targetId)?.add(link.key);
    }

    return { neighborMap, linkKeyMap };
  }, [data]);

  const highlightedNodeIds = useMemo(() => {
    const activeNodeId = draggedNodeId ?? touchedNodeId ?? hoveredNodeId;

    if (!activeNodeId) {
      return new Set<string>();
    }

    return graphIndex.neighborMap.get(activeNodeId) ?? new Set<string>();
  }, [draggedNodeId, graphIndex, hoveredNodeId, touchedNodeId]);

  const highlightedLinkKeys = useMemo(() => {
    const activeNodeId = draggedNodeId ?? touchedNodeId ?? hoveredNodeId;

    if (!activeNodeId) {
      return new Set<string>();
    }

    return graphIndex.linkKeyMap.get(activeNodeId) ?? new Set<string>();
  }, [draggedNodeId, graphIndex, hoveredNodeId, touchedNodeId]);

  const centerGraphOnNode = (node: GraphNode) => {
    if (typeof node.x !== "number" || typeof node.y !== "number") {
      return;
    }

    graphRef.current?.centerAt(node.x, node.y, 450);
  };

  return (
    <div
      ref={containerRef}
      className="relative min-h-[70vh] overflow-hidden rounded-[32px] border border-white/10 bg-slate-950/82 shadow-[0_18px_60px_rgba(15,23,42,0.28)] backdrop-blur-2xl"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between border-b border-white/8 px-5 py-4 text-xs uppercase tracking-[0.24em] text-slate-400">
        <span>Graph View</span>
        <span className="hidden sm:inline">Hover 節點可聚焦關聯，滾輪與拖曳可探索</span>
      </div>

      {size.width > 0 ? (
        <div className="h-full min-h-[70vh] pt-14">
          <ForceGraph2D
            ref={graphRef}
            graphData={data}
            width={size.width}
            height={Math.max(size.height - 56, 540)}
            backgroundColor="rgba(2,6,23,0.82)"
            cooldownTicks={100}
            d3AlphaDecay={0.04}
            d3VelocityDecay={0.24}
            enableZoomInteraction
            enablePanInteraction
            enablePointerInteraction
            nodeRelSize={5}
            showPointerCursor={(node) => hasGraphNodeShape(node) && isOpenableNode(node)}
            linkColor={(link) => {
              const isHighlighted = highlightedLinkKeys.has(resolveLinkKey(link));
              const activeNodeId = draggedNodeId ?? touchedNodeId ?? hoveredNodeId;

              if (!activeNodeId) {
                return "rgba(148,163,184,0.22)";
              }

              return isHighlighted ? "rgba(34,211,238,0.92)" : "rgba(71,85,105,0.08)";
            }}
            linkWidth={(link) => {
              const isHighlighted = highlightedLinkKeys.has(resolveLinkKey(link));
              const activeNodeId = draggedNodeId ?? touchedNodeId ?? hoveredNodeId;

              if (!activeNodeId) {
                return 0.85;
              }

              return isHighlighted ? 2.3 : 0.35;
            }}
            linkDirectionalParticles={(link) =>
              highlightedLinkKeys.has(resolveLinkKey(link)) ? 2 : 0
            }
            linkDirectionalParticleWidth={2.2}
            linkDirectionalParticleColor={() => "rgba(255,255,255,0.95)"}
            nodeCanvasObject={(node, ctx, globalScale) => {
              const activeNodeId = draggedNodeId ?? touchedNodeId ?? hoveredNodeId;
              const isHovered = activeNodeId === node.id;
              const isLinked = highlightedNodeIds.has(node.id);
              const isDimmed = Boolean(activeNodeId) && !isLinked;
              const isConcept = node.kind === "concept";
              const isInsight = node.kind === "insight";
              const mobileScale = isMobile ? 1.5 : 1;
              const radius = (isConcept ? 8.2 : isInsight ? 7.4 : 5.4) * (isMobile ? 1.32 : 1);
              const fontSize = Math.max(
                ((isHovered ? (isConcept ? 17 : 15) : isConcept ? 12.8 : 11.2) * mobileScale) /
                  globalScale,
                isMobile ? 5.1 : 3.4,
              );
              const paddingX = 8 / globalScale;
              const paddingY = 4 / globalScale;
              const labelX = (node.x ?? 0) + radius + 7 / globalScale;
              const labelY = node.y ?? 0;
              const fontWeight = isHovered ? 600 : isConcept ? 560 : 500;
              ctx.font = `${fontWeight} ${fontSize}px sans-serif`;
              const textMetrics = ctx.measureText(node.label);
              const textWidth = textMetrics.width;
              const textHeight = fontSize;
              const boxWidth = textWidth + paddingX * 2;
              const boxHeight = textHeight + paddingY * 2;
              const boxX = labelX - paddingX;
              const boxY = labelY - boxHeight / 2;
              const categoryColor = isConcept ? NEON_BLUE : isInsight ? INSIGHT_PINK : SOFT_BLUE;
              const nodeFill = withAlpha(categoryColor, isDimmed ? 0.18 : isHovered ? 0.96 : 0.78);

              ctx.save();
              ctx.font = `${fontWeight} ${fontSize}px sans-serif`;
              ctx.textAlign = "left";
              ctx.textBaseline = "middle";

              if (isConcept || isInsight) {
                ctx.beginPath();
                ctx.arc(node.x ?? 0, node.y ?? 0, (isHovered ? radius + 7.5 : radius + 5.5), 0, 2 * Math.PI, false);
                ctx.fillStyle = isDimmed
                  ? withAlpha(categoryColor, 0.04)
                  : isHovered
                    ? withAlpha(categoryColor, 0.16)
                    : withAlpha(categoryColor, 0.08);
                ctx.fill();
              }

              ctx.beginPath();
              ctx.arc(node.x ?? 0, node.y ?? 0, isHovered ? radius + 1.3 : radius, 0, 2 * Math.PI, false);
              ctx.fillStyle = nodeFill;
              ctx.fill();
              ctx.lineWidth = isHovered ? 2.4 / globalScale : 1.2 / globalScale;
              ctx.strokeStyle = isHovered
                ? "#ffffff"
                : isDimmed
                  ? "rgba(148,163,184,0.12)"
                  : "rgba(186,230,253,0.28)";
              ctx.stroke();

              drawRoundedRect(ctx, boxX, boxY, boxWidth, boxHeight, 7 / globalScale);
              ctx.fillStyle = isHovered
                ? "rgba(2,6,23,0.9)"
                : isDimmed
                  ? "rgba(2,6,23,0.18)"
                  : isConcept
                    ? "rgba(2,6,23,0.74)"
                    : "rgba(2,6,23,0.62)";
              ctx.fill();

              if (isHovered || isConcept || isInsight) {
                ctx.lineWidth = (isHovered ? 1.4 : 0.8) / globalScale;
                ctx.strokeStyle = withAlpha(categoryColor, isHovered ? 0.92 : 0.18);
                ctx.stroke();
              }

              ctx.fillStyle = isHovered
                ? "#ffffff"
                : isDimmed
                  ? "rgba(203,213,225,0.24)"
                  : isConcept
                    ? withAlpha(SOFT_BLUE, 0.98)
                    : isInsight
                      ? withAlpha(INSIGHT_PINK, 0.98)
                    : withAlpha(MUTED_SLATE, 0.92);
              ctx.fillText(node.label, labelX, labelY);
              ctx.restore();
            }}
            nodePointerAreaPaint={(node, color, ctx) => {
              const x = node.x ?? 0;
              const y = node.y ?? 0;
              const pointerRadius = isMobile ? 24 : 16;

              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(x, y, pointerRadius, 0, 2 * Math.PI, false);
              ctx.fill();
            }}
            onNodeHover={(node) => {
              if (draggedNodeId || isMobile) {
                return;
              }

              setHoveredNodeId(node?.id ?? null);
            }}
            onNodeDrag={(node) => {
              setDraggedNodeId(node.id);
              setTouchedNodeId(node.id);
              setHoveredNodeId(node.id);
            }}
            onNodeDragEnd={(node) => {
              setDraggedNodeId(null);
              setTouchedNodeId(node.id);
              setHoveredNodeId(node.id);
            }}
            onNodeClick={(node) => {
              const openableNode = isOpenableNode(node);

              if (isMobile) {
                if (touchedNodeId !== node.id) {
                  setTouchedNodeId(node.id);
                  setHoveredNodeId(node.id);
                  return;
                }
              }

              setTouchedNodeId(node.id);
              setHoveredNodeId(node.id);

              if (openableNode) {
                onSelect(node.id);
                return;
              }

              centerGraphOnNode(node);
            }}
            onBackgroundClick={() => {
              setHoveredNodeId(null);
              setTouchedNodeId(null);
              setDraggedNodeId(null);
            }}
            onEngineStop={() => {
              if (zoomedOnLoadRef.current) {
                return;
              }

              graphRef.current?.zoomToFit(400, 50);
              zoomedOnLoadRef.current = true;
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function resolveLinkKey(link: GraphLink): string {
  if (typeof link.key === "string") {
    return link.key;
  }

  const sourceId = resolveNodeId(link.source);
  const targetId = resolveNodeId(link.target);
  const [first, second] = [sourceId, targetId].sort();

  return `${first}::${second}`;
}

function resolveNodeId(node: GraphNode | string | number | undefined): string {
  if (typeof node === "string") {
    return node;
  }

  if (typeof node === "number") {
    return String(node);
  }

  return node?.id ?? "";
}

function isOpenableNode(node: GraphNode | null | undefined): boolean {
  if (!node) {
    return false;
  }

  return (
    node.kind === "concept" ||
    node.kind === "insight" ||
    node.category.includes("概念") ||
    node.category.includes("洞見") ||
    node.id.includes("concept") ||
    node.id.includes("insight") ||
    node.id.includes("概念") ||
    node.id.includes("洞見") ||
    node.label.includes("概念") ||
    node.label.includes("洞見")
  );
}

function hasGraphNodeShape(
  node: NodeObject<GraphNode> | LinkObject<GraphNode, GraphLink> | undefined,
): node is GraphNode {
  return Boolean(
    node &&
      typeof node === "object" &&
      "id" in node &&
      "label" in node &&
      "category" in node &&
      "kind" in node,
  );
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function withAlpha(hex: string, alpha: number): string {
  const sanitized = hex.replace("#", "");
  const normalized =
    sanitized.length === 3
      ? sanitized
          .split("")
          .map((char) => `${char}${char}`)
          .join("")
      : sanitized;
  const value = Number.parseInt(normalized, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
