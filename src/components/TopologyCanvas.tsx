"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bot,
  Box,
  Cpu,
  Database,
  Flame,
  Globe,
  HardDrive,
  Layers,
  Power,
  Server,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { layoutTopology } from "@/engine/layout";
import type {
  FaultType,
  NodeKind,
  SimulationResult,
  TopologyEdge,
  TopologyGraph,
} from "@/engine/types";
import type { NodeOffset } from "@/lib/openui/bridge";
import {
  getAccentTokens,
  getMoodTokens,
  NODE_COLOR_SWATCHES,
  type StudioConfig,
} from "@/lib/studioThemes";

interface Point {
  x: number;
  y: number;
}

interface RoleVisual {
  label: string;
  barHex: string;
  softLight: string;
  softDark: string;
}

function getRoleVisual(kind: NodeKind, customSwatchId?: string): RoleVisual {
  const base = ((): RoleVisual => {
    switch (kind) {
      case "cdn":
      case "gateway":
      case "auth":
        return {
          label: kind === "cdn" ? "Edge CDN" : kind === "auth" ? "Auth Edge" : "Gateway",
          barHex: "#0EA5E9",
          softLight: "bg-sky-50 text-sky-600",
          softDark: "bg-sky-500/15 text-sky-300",
        };
      case "redis":
        return {
          label: "Cache",
          barHex: "#10B981",
          softLight: "bg-emerald-50 text-emerald-600",
          softDark: "bg-emerald-500/15 text-emerald-300",
        };
      case "kafka":
        return {
          label: "Event Queue",
          barHex: "#10B981",
          softLight: "bg-emerald-50 text-emerald-600",
          softDark: "bg-emerald-500/15 text-emerald-300",
        };
      case "postgres":
      case "s3":
      case "vector_db":
        return {
          label: kind === "s3" ? "Storage" : kind === "vector_db" ? "Vector DB" : "Database",
          barHex: "#F59E0B",
          softLight: "bg-amber-50 text-amber-600",
          softDark: "bg-amber-500/15 text-amber-300",
        };
      case "external":
        return {
          label: "External API",
          barHex: "#F97316",
          softLight: "bg-orange-50 text-orange-600",
          softDark: "bg-orange-500/15 text-orange-300",
        };
      case "llm":
        return {
          label: "AI Inference",
          barHex: "#8B5CF6",
          softLight: "bg-violet-50 text-violet-600",
          softDark: "bg-violet-500/15 text-violet-300",
        };
      case "worker":
      case "api":
      default:
        return {
          label: kind === "worker" ? "Worker" : "Compute API",
          barHex: "#14B8A6",
          softLight: "bg-teal-50 text-teal-600",
          softDark: "bg-teal-500/15 text-teal-300",
        };
    }
  })();

  if (customSwatchId && customSwatchId !== "auto") {
    const swatch = NODE_COLOR_SWATCHES.find((s) => s.id === customSwatchId);
    if (swatch && swatch.barHex) {
      return {
        label: base.label,
        barHex: swatch.barHex,
        softLight: swatch.softLight,
        softDark: swatch.softDark,
      };
    }
  }
  return base;
}

function renderNodeIcon(kind: NodeKind, className: string) {
  switch (kind) {
    case "cdn":
      return <Globe className={className} />;
    case "gateway":
    case "auth":
      return <ShieldCheck className={className} />;
    case "redis":
      return <Zap className={className} />;
    case "kafka":
      return <Layers className={className} />;
    case "postgres":
    case "vector_db":
      return <Database className={className} />;
    case "s3":
      return <HardDrive className={className} />;
    case "llm":
      return <Bot className={className} />;
    case "worker":
      return <Cpu className={className} />;
    case "api":
      return <Server className={className} />;
    case "external":
      return <Activity className={className} />;
    default:
      return <Box className={className} />;
  }
}

function formatRpsShort(rps: number): string {
  if (rps >= 1000) return `${(rps / 1000).toFixed(rps >= 10000 ? 0 : 1)}k/s`;
  // Small systems carry less than one request a second on some links: show it, not "0/s".
  if (rps > 0 && rps < 0.05) return "<0.1/s";
  if (rps > 0 && rps < 10) return `${Math.round(rps * 10) / 10}/s`;
  return `${Math.round(rps)}/s`;
}

function bezierPoint(p0: Point, c1: Point, c2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * c1.x + 3 * u * tt * c2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * c1.y + 3 * u * tt * c2.y + ttt * p3.y,
  };
}

function computeEdgeGeometry(a: Point, b: Point, halfCardW: number, halfCardH: number) {
  const forward = b.x >= a.x + 12;
  const start: Point = forward
    ? { x: a.x + halfCardW, y: a.y }
    : { x: a.x, y: b.y >= a.y ? a.y + halfCardH : a.y - halfCardH };
  const end: Point = forward
    ? { x: b.x - halfCardW, y: b.y }
    : { x: b.x, y: b.y >= a.y ? b.y - halfCardH : b.y + halfCardH };

  const dx = Math.abs(end.x - start.x);
  const dy = end.y - start.y;
  const curveX = Math.max(40, dx * 0.48);

  const c1: Point = forward
    ? { x: start.x + curveX, y: start.y }
    : { x: start.x, y: start.y + dy * 0.45 };
  const c2: Point = forward
    ? { x: end.x - curveX, y: end.y }
    : { x: end.x, y: end.y - dy * 0.45 };

  const mid = bezierPoint(start, c1, c2, end, 0.5);
  const d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  const spanPx = Math.hypot(end.x - start.x, end.y - start.y);

  return { start, end, c1, c2, mid, d, spanPx };
}

export function TopologyCanvas({
  graph,
  simulation,
  studio,
  selectedNodeId,
  nodeColors,
  nodeOffsets,
  isTidying,
  onSelectNode,
  onClearSelection,
  onSetNodeOffset,
  onToggleNodePower,
  onAutoHarden,
  isPatching,
  patchFlashIds,
}: {
  graph: TopologyGraph;
  simulation: SimulationResult;
  studio: StudioConfig;
  selectedNodeId: string | null;
  nodeColors: Record<string, string>;
  nodeOffsets: Record<string, NodeOffset>;
  isTidying: boolean;
  onSelectNode: (id: string | null) => void;
  onClearSelection: () => void;
  onSetNodeOffset: (nodeId: string, dx: number, dy: number) => void;
  onToggleNodePower: (nodeId: string, fault: FaultType) => void;
  onAutoHarden: (nodeId: string, label: string) => void;
  isPatching: boolean;
  patchFlashIds: string[];
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 1440, height: 900 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const dragRef = useRef<{
    nodeId: string;
    startX: number;
    startY: number;
    originDx: number;
    originDy: number;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  const mood = getMoodTokens(studio.mood);
  const accent = getAccentTokens(studio.accent);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(400, Math.round(entry.contentRect.width));
        const h = Math.max(420, Math.round(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => layoutTopology(graph), [graph]);

  const edgeLookup = useMemo(() => {
    const map = new Map<string, TopologyEdge>();
    for (const e of graph.edges) {
      map.set(`${e.from}->${e.to}`, e);
    }
    return map;
  }, [graph.edges]);

  const totalCols = useMemo(
    () => Math.max(1, ...layout.map((p) => p.col + 1)),
    [layout]
  );

  const cardW = useMemo(() => {
    const availablePerCol = Math.floor((size.width - 56) / totalCols);
    const minGap = totalCols >= 5 ? 50 : 68;
    const maxCard = totalCols >= 5 ? 228 : 254;
    return Math.max(182, Math.min(maxCard, availablePerCol - minGap));
  }, [size.width, totalCols]);

  const cardH = studio.compactCards ? 104 : 136;

  // Base coordinates + user drag offsets clamped inside safe studio bounds
  const nodeCoords = useMemo(() => {
    const padX = Math.max(28, Math.round(cardW / 2 + 28));
    const padTop = 104;
    const padBottom = 98;
    const usableW = Math.max(120, size.width - padX * 2);
    const usableH = Math.max(120, size.height - padTop - padBottom - cardH);

    const map = new Map<string, Point>();
    for (const pos of layout) {
      const baseX = padX + pos.x * usableW;
      const baseY = padTop + cardH / 2 + pos.y * usableH;
      const offset = nodeOffsets[pos.node.id];
      const x = Math.max(
        cardW / 2 + 16,
        Math.min(size.width - cardW / 2 - 16, baseX + (offset?.dx ?? 0))
      );
      const y = Math.max(
        cardH / 2 + 86,
        Math.min(size.height - cardH / 2 - 88, baseY + (offset?.dy ?? 0))
      );
      map.set(pos.node.id, { x, y });
    }
    return map;
  }, [layout, size, cardW, cardH, nodeOffsets]);

  // Global pointer drag listeners while dragging a card
  useEffect(() => {
    if (!draggingId) return;

    const handleMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (!d.moved && Math.hypot(dx, dy) > 5) {
        d.moved = true;
      }
      if (d.moved) {
        onSetNodeOffset(d.nodeId, d.originDx + dx, d.originDy + dy);
      }
    };

    const handleUp = () => {
      const d = dragRef.current;
      if (d?.moved) {
        suppressNextClickRef.current = true;
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 80);
      }
      dragRef.current = null;
      setDraggingId(null);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [draggingId, onSetNodeOffset]);

  const connectedNeighbors = useMemo(() => {
    if (!hoveredId || draggingId) return null;
    const set = new Set<string>([hoveredId]);
    for (const e of graph.edges) {
      if (e.from === hoveredId) set.add(e.to);
      if (e.to === hoveredId) set.add(e.from);
    }
    return set;
  }, [hoveredId, draggingId, graph.edges]);

  // 60 FPS smooth signal flow dots (respects studio.animateTraffic)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (!studio.animateTraffic) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let rafId = 0;
    const startMs = performance.now();

    const draw = (now: number) => {
      const elapsedSec = (now - startMs) / 1000;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size.width, size.height);

      for (let idx = 0; idx < simulation.edgeMetrics.length; idx++) {
        const em = simulation.edgeMetrics[idx];
        const fromPt = nodeCoords.get(em.from);
        const toPt = nodeCoords.get(em.to);
        if (!fromPt || !toPt || em.rps <= 0.5) continue;

        const { start, end, c1, c2 } = computeEdgeGeometry(
          fromPt,
          toPt,
          cardW / 2,
          cardH / 2
        );

        const particleCount = Math.min(
          9,
          Math.max(2, Math.round(Math.log10(em.rps + 10) * 1.9))
        );
        const speed = em.status === "critical" ? 0.52 : 0.68;

        const color =
          em.status === "critical"
            ? "#EF4444"
            : em.status === "degraded"
            ? "#F59E0B"
            : "#10B981";

        const isDimmed =
          hoveredId !== null &&
          draggingId === null &&
          em.from !== hoveredId &&
          em.to !== hoveredId;

        for (let p = 0; p < particleCount; p++) {
          const offset = (idx * 0.17 + p / particleCount + elapsedSec * speed) % 1;
          const pt = bezierPoint(start, c1, c2, end, offset);

          ctx.globalAlpha = isDimmed ? 0.25 : 1;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 5.2, 0, Math.PI * 2);
          ctx.fillStyle = `${color}26`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.6, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    simulation.edgeMetrics,
    nodeCoords,
    size,
    cardW,
    cardH,
    hoveredId,
    draggingId,
    studio.animateTraffic,
  ]);

  return (
    <div
      ref={containerRef}
      onClick={() => {
        if (suppressNextClickRef.current) return;
        onClearSelection();
      }}
      className={`relative h-full w-full select-none overflow-hidden transition-colors duration-300 ${mood.canvasClass}`}
    >
      {/* Layer 1: Smooth Architecture Flow Paths (z-0) */}
      <svg
        width={size.width}
        height={size.height}
        className="pointer-events-none absolute inset-0 z-0"
      >
        <defs>
          <marker
            id="studio-arrow-healthy"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#10B981" />
          </marker>
          <marker
            id="studio-arrow-degraded"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#F59E0B" />
          </marker>
          <marker
            id="studio-arrow-critical"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#EF4444" />
          </marker>
        </defs>

        {simulation.edgeMetrics.map((em, idx) => {
          const fromPt = nodeCoords.get(em.from);
          const toPt = nodeCoords.get(em.to);
          if (!fromPt || !toPt) return null;

          const { d } = computeEdgeGeometry(fromPt, toPt, cardW / 2, cardH / 2);
          const edgeMeta = edgeLookup.get(`${em.from}->${em.to}`);

          const isHighlighted =
            hoveredId === null ||
            draggingId !== null ||
            em.from === hoveredId ||
            em.to === hoveredId;

          const stroke =
            em.status === "critical"
              ? "#EF4444"
              : em.status === "degraded"
              ? "#F59E0B"
              : "#10B981";

          const marker =
            em.status === "critical"
              ? "url(#studio-arrow-critical)"
              : em.status === "degraded"
              ? "url(#studio-arrow-degraded)"
              : "url(#studio-arrow-healthy)";

          const isAsync = edgeMeta?.protocol === "async";
          const isOpen = em.circuitOpen;

          return (
            <g
              key={`${em.from}->${em.to}-${idx}`}
              style={{ opacity: isHighlighted ? 1 : 0.26 }}
              className="transition-opacity duration-200"
            >
              <path
                d={d}
                fill="none"
                stroke={mood.edgeBaseStroke}
                strokeWidth={6}
                strokeLinecap="round"
                opacity={0.75}
              />
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={em.status === "critical" ? 2.6 : 2}
                strokeDasharray={isAsync ? "7 5" : isOpen ? "3 5" : undefined}
                strokeOpacity={em.rps <= 0.5 ? 0.35 : 0.85}
                markerEnd={marker}
              />
            </g>
          );
        })}
      </svg>

      {/* Layer 2: 60FPS Signal Flow Pulses (z-4) */}
      <canvas
        ref={canvasRef}
        style={{ width: size.width, height: size.height }}
        className="pointer-events-none absolute inset-0 z-[4]"
      />

      {/* Layer 3: Edge Throughput Pills (z-7) */}
      {studio.showEdgePills && (
        <div className="pointer-events-none absolute inset-0 z-[7]">
          {simulation.edgeMetrics.map((em, idx) => {
            const fromPt = nodeCoords.get(em.from);
            const toPt = nodeCoords.get(em.to);
            if (!fromPt || !toPt) return null;

            const { mid, spanPx } = computeEdgeGeometry(
              fromPt,
              toPt,
              cardW / 2,
              cardH / 2
            );
            if (spanPx < 44) return null;
            const edgeMeta = edgeLookup.get(`${em.from}->${em.to}`);
            const isHighlighted =
              hoveredId === null ||
              draggingId !== null ||
              em.from === hoveredId ||
              em.to === hoveredId;

            return (
              <div
                key={`pill-${em.from}->${em.to}-${idx}`}
                style={{
                  left: mid.x,
                  top: mid.y,
                  opacity: isHighlighted ? 1 : 0.35,
                }}
                className={`-translate-x-1/2 -translate-y-1/2 absolute rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold tracking-tight shadow-sm transition-opacity whitespace-nowrap ${
                  em.status === "critical"
                    ? mood.isDark
                      ? "border-red-500/50 bg-[#221216] text-red-300"
                      : "border-red-300 bg-red-50 text-red-700"
                    : mood.edgePillCls
                }`}
              >
                {em.rps > 0
                  ? formatRpsShort(em.rps)
                  : (edgeMeta?.protocol ?? "LINK").toUpperCase()}
              </div>
            );
          })}
        </div>
      )}

      {/* Layer 4: Draggable, Toggleable, Color-Customizable Service Cards (z-10) */}
      {layout.map((pos) => {
        const { node } = pos;
        const pt = nodeCoords.get(node.id);
        const m = simulation.nodeMetrics[node.id];
        if (!pt || !m) return null;

        const isSelected = selectedNodeId === node.id;
        const isDragging = draggingId === node.id;
        const isOff = m.fault === "crash";
        const isCritical = m.status === "critical" || isOff;
        const isDegraded = m.status === "degraded";
        const isFlashing = patchFlashIds.includes(node.id);
        const isHotspot =
          isCritical || isDegraded || simulation.bottleneckNodeId === node.id;

        const isDimmedByHover =
          connectedNeighbors !== null && !connectedNeighbors.has(node.id);

        const utilPct = Math.round(m.utilization * 100);
        const utilBarPct = Math.max(6, Math.min(100, utilPct));
        const role = getRoleVisual(node.kind, nodeColors[node.id]);

        const baseSurfaceCls =
          studio.cardStyle === "glass" ? mood.cardGlassCls : mood.cardElevatedCls;

        const barColorCls = isCritical
          ? "bg-gradient-to-r from-red-500 to-rose-500"
          : isDegraded
          ? "bg-gradient-to-r from-amber-500 to-orange-500"
          : "bg-gradient-to-r from-emerald-500 to-teal-500";

        const statusDotCls = isCritical
          ? "bg-red-500 shadow-[0_0_10px_#EF4444]"
          : isDegraded
          ? "bg-amber-500 shadow-[0_0_8px_#F59E0B]"
          : "bg-emerald-500 shadow-[0_0_8px_#10B981]";

        return (
          <div
            key={node.id}
            style={{
              left: pt.x - cardW / 2,
              top: pt.y - cardH / 2,
              width: cardW,
              height: cardH,
              borderColor: isFlashing
                ? "#10B981"
                : isSelected
                ? accent.hex
                : isCritical
                ? "#EF4444"
                : undefined,
              boxShadow: isDragging
                ? `0 24px 50px rgba(0,0,0,0.28), 0 0 0 2px ${accent.hex}`
                : isSelected
                ? `0 0 0 3px ${accent.glowRgba}, 0 18px 40px rgba(0,0,0,0.16)`
                : undefined,
              opacity: isDimmedByHover ? 0.5 : isOff ? 0.78 : 1,
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              const existing = nodeOffsets[node.id] ?? { dx: 0, dy: 0 };
              dragRef.current = {
                nodeId: node.id,
                startX: e.clientX,
                startY: e.clientY,
                originDx: existing.dx,
                originDy: existing.dy,
                moved: false,
              };
              setDraggingId(node.id);
            }}
            onMouseEnter={() => setHoveredId(node.id)}
            onMouseLeave={() => setHoveredId((cur) => (cur === node.id ? null : cur))}
            onClick={(e) => {
              e.stopPropagation();
              if (suppressNextClickRef.current) return;
              onSelectNode(isSelected ? null : node.id);
            }}
            className={`group absolute flex flex-col justify-between rounded-2xl border ${
              isDragging
                ? "z-20 cursor-grabbing transition-none"
                : isTidying
                ? "z-10 cursor-grab transition-[left,top,box-shadow,opacity,transform] duration-300 ease-out"
                : "z-10 cursor-grab transition-[box-shadow,border-color,opacity,transform] duration-150 hover:-translate-y-0.5"
            } ${studio.compactCards ? "p-3" : totalCols >= 5 ? "p-3.5" : "p-4"} ${baseSurfaceCls}`}
          >
            {/* Left Colored Role/Custom Accent Stripe */}
            <div
              style={{
                backgroundColor: isCritical ? "#EF4444" : role.barHex,
              }}
              className="absolute top-3 bottom-3 left-0 w-1 rounded-r-full"
            />

            {/* Header: Icon Squircle + Full Title + Role/Replicas + Quick Power Toggle */}
            <div className="flex items-start justify-between gap-2 pl-1">
              <div className="flex min-w-0 items-center gap-2">
                <div
                  className={`flex shrink-0 items-center justify-center rounded-xl ${
                    studio.compactCards || totalCols >= 5 ? "h-8 w-8" : "h-10 w-10"
                  } ${mood.isDark ? role.softDark : role.softLight}`}
                >
                  {renderNodeIcon(
                    node.kind,
                    studio.compactCards || totalCols >= 5 ? "h-4 w-4" : "h-5 w-5"
                  )}
                </div>
                <div className="min-w-0">
                  <div
                    className={`truncate font-bold tracking-tight ${
                      totalCols >= 5 ? "text-[12.5px]" : "text-[14px]"
                    }`}
                  >
                    {node.label}
                  </div>
                  <div
                    className={`mt-0.5 flex items-center gap-1 font-medium ${
                      studio.compactCards ? "text-[11px]" : "text-[12px]"
                    } ${mood.mutedTextCls}`}
                  >
                    <span className="truncate">{role.label}</span>
                    <span>·</span>
                    <span className="font-mono font-semibold tabular-nums">
                      ×{m.replicas}
                    </span>
                  </div>
                </div>
              </div>

              {/* Status Dot cleanly visible; Hover Power Toggle floats over corner without stealing title width */}
              <div className="relative flex h-5 w-5 shrink-0 items-center justify-end">
                <span
                  className={`h-2.5 w-2.5 rounded-full transition-opacity ${
                    isOff ? "opacity-0" : "group-hover:opacity-0"
                  } ${statusDotCls}`}
                />
                <button
                  type="button"
                  title={isOff ? `Turn ${node.label} back ON` : `Toggle ${node.label} OFF`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleNodePower(node.id, isOff ? "none" : "crash");
                  }}
                  className={`absolute top-0 right-0 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold shadow-xs transition ${
                    isOff
                      ? "border-red-500/60 bg-red-500 text-white opacity-100"
                      : `pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 ${mood.edgePillCls}`
                  }`}
                >
                  <Power className="h-2.5 w-2.5" />
                  <span>{isOff ? "OFF" : "ON"}</span>
                </button>
              </div>
            </div>

            {/* Bottom Metric Readout + Thermal Bar */}
            <div className="pl-1">
              <div
                className={`flex items-baseline justify-between gap-2 ${
                  studio.compactCards ? "mb-1.5" : "mb-2"
                }`}
              >
                <span
                  className={`font-mono leading-none font-extrabold tracking-tight tabular-nums ${
                    studio.compactCards ? "text-[20px]" : "text-[24px]"
                  } ${
                    isCritical
                      ? "text-red-500"
                      : isDegraded
                      ? "text-amber-500"
                      : ""
                  }`}
                >
                  {isOff ? "OFF" : `${utilPct}%`}
                </span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    studio.compactCards ? "text-[11px]" : "text-[12px]"
                  } ${mood.mutedTextCls}`}
                >
                  {Math.round(m.latencyMs)}ms · {formatRpsShort(m.incomingRps)}
                </span>
              </div>

              <div
                className={`h-2 w-full overflow-hidden rounded-full ${
                  mood.isDark ? "bg-white/10" : "bg-slate-200/80"
                }`}
              >
                <div
                  style={{ width: `${isOff ? 100 : utilBarPct}%` }}
                  className={`h-full rounded-full transition-all duration-200 ${barColorCls}`}
                />
              </div>
            </div>

            {/* Subtle Hover Hint when Healthy */}
            {!isHotspot && !isDragging && (
              <div
                className={`pointer-events-none absolute -bottom-2.5 right-3 rounded-full border px-2 py-0.5 text-[10px] font-semibold opacity-0 shadow-sm transition-opacity group-hover:opacity-100 ${mood.edgePillCls}`}
              >
                Drag or click
              </div>
            )}

            {/* Floating 1-Click Fix CTA on Bottleneck / Overloaded Nodes */}
            {isHotspot && m.fault === "none" && (
              <button
                type="button"
                disabled={isPatching}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onAutoHarden(node.id, node.label);
                }}
                style={{ backgroundColor: isCritical ? "#EF4444" : accent.hex }}
                className="absolute -bottom-3 right-3 z-20 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-lg transition hover:scale-105 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                {isCritical ? "Fix Bottleneck" : "Optimize"}
              </button>
            )}

            {m.fault !== "none" && m.fault !== "crash" && (
              <div className="pointer-events-none absolute -bottom-2.5 right-3 z-20 inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-md">
                <Flame className="h-3 w-3" />
                {m.fault.replace("_", " ").toUpperCase()}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
