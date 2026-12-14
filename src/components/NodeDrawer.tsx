"use client";

import React from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  Box,
  Cpu,
  Database,
  Flame,
  Globe,
  HardDrive,
  Layers,
  Minus,
  Plus,
  Power,
  RotateCcw,
  Server,
  ShieldCheck,
  Sparkles,
  Timer,
  X,
  Zap,
} from "lucide-react";
import type { FaultType, NodeKind, NodeMetrics, TopologyNode } from "@/engine/types";
import {
  getAccentTokens,
  getMoodTokens,
  NODE_COLOR_SWATCHES,
  type StudioConfig,
} from "@/lib/studioThemes";

function renderRoleIcon(kind: NodeKind, className: string) {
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

function humanRoleName(kind: NodeKind): string {
  switch (kind) {
    case "cdn":
      return "Edge Network";
    case "gateway":
      return "API Gateway";
    case "auth":
      return "Auth Service";
    case "redis":
      return "In-Memory Cache";
    case "kafka":
      return "Event Queue";
    case "postgres":
      return "Primary Database";
    case "vector_db":
      return "Vector Store";
    case "s3":
      return "Object Storage";
    case "llm":
      return "LLM Inference";
    case "worker":
      return "Background Worker";
    case "api":
      return "Compute Service";
    case "external":
      return "External Provider";
    default:
      return "Infrastructure Node";
  }
}

function formatRps(rps: number): string {
  if (rps >= 1000) return `${(rps / 1000).toFixed(rps >= 10000 ? 0 : 1)}k/s`;
  // Small systems carry less than one request a second on some links: show it, not "0/s".
  if (rps > 0 && rps < 0.05) return "<0.1/s";
  if (rps > 0 && rps < 10) return `${Math.round(rps * 10) / 10}/s`;
  return `${Math.round(rps)}/s`;
}

export function NodeDrawer({
  node,
  metrics,
  studio,
  nodeColor,
  isPatching,
  onClose,
  onSetNodeColor,
  onAdjustReplica,
  onSetExactReplica,
  onSetFault,
  onAutoHarden,
}: {
  node: TopologyNode;
  metrics: NodeMetrics;
  studio: StudioConfig;
  nodeColor?: string;
  isPatching: boolean;
  onClose: () => void;
  onSetNodeColor: (swatchId: string) => void;
  onAdjustReplica: (delta: number) => void;
  onSetExactReplica: (count: number) => void;
  onSetFault: (fault: FaultType) => void;
  onAutoHarden: () => void;
}) {
  const mood = getMoodTokens(studio.mood);
  const accent = getAccentTokens(studio.accent);

  const utilPct = Math.round(metrics.utilization * 100);
  const isCritical = metrics.status === "critical" || metrics.fault === "crash";
  const isDegraded = metrics.status === "degraded";

  const statusLabel =
    metrics.fault === "crash"
      ? "Offline"
      : isCritical
      ? "Overloaded"
      : isDegraded
      ? "Stressed"
      : "Healthy";

  const statusBadgeCls = isCritical
    ? mood.isDark
      ? "bg-red-500/20 text-red-300 border-red-500/40"
      : "bg-red-50 text-red-700 border-red-200"
    : isDegraded
    ? mood.isDark
      ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
      : "bg-amber-50 text-amber-800 border-amber-200"
    : mood.isDark
    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
    : "bg-emerald-50 text-emerald-700 border-emerald-200";

  const faultOptions: {
    fault: FaultType;
    label: string;
    desc: string;
    icon: React.ReactNode;
  }[] = [
    {
      fault: "crash",
      label: "Kill Service",
      desc: "Total node failure",
      icon: <Power className="h-4 w-4 text-red-500" />,
    },
    {
      fault: "latency",
      label: "+1.2s Brownout",
      desc: "Severe slow response",
      icon: <Timer className="h-4 w-4 text-amber-500" />,
    },
    {
      fault: "rate_limit",
      label: "Rate Limit",
      desc: "Cap capacity to 35%",
      icon: <Flame className="h-4 w-4 text-orange-500" />,
    },
    node.kind === "redis" || node.kind === "cdn"
      ? {
          fault: "cache_flush",
          label: "Flush Cache",
          desc: "0% cache hit rate",
          icon: <Zap className="h-4 w-4 text-sky-500" />,
        }
      : {
          fault: "packet_loss",
          label: "Packet Loss",
          desc: "Drop 25% of traffic",
          icon: <AlertTriangle className="h-4 w-4 text-rose-500" />,
        },
  ];

  return (
    <aside
      onClick={(e) => e.stopPropagation()}
      className={`absolute top-20 right-4 bottom-24 z-30 flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border transition-all ${mood.popoverCls}`}
    >
      {/* Header */}
      <div className={`flex items-start justify-between gap-3 border-b p-4 ${mood.subtleBorderCls}`}>
        <div className="flex min-w-0 items-center gap-3">
          <div
            style={{ backgroundColor: accent.glowRgba }}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
          >
            {renderRoleIcon(node.kind, "h-5 w-5")}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-bold tracking-tight">
              {node.label}
            </h2>
            <div className="mt-0.5 flex items-center gap-2">
              <span className={`text-[12px] font-medium ${mood.mutedTextCls}`}>
                {humanRoleName(node.kind)}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeCls}`}>
                {statusLabel}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close service inspector"
          className={`rounded-xl p-1.5 transition ${mood.pillHoverCls}`}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {/* Service Power Toggle & Card Accent Color */}
        <div className={`space-y-3 rounded-xl border p-3.5 ${mood.innerSurfaceCls}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-bold">Service Power</div>
              <div className={`text-[11px] ${mood.mutedTextCls}`}>
                {metrics.fault === "crash"
                  ? "Service toggled OFF — requests failing over"
                  : "Service active & serving live traffic"}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onSetFault(metrics.fault === "crash" ? "none" : "crash")
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                metrics.fault === "crash"
                  ? "bg-red-500 text-white shadow-sm hover:bg-red-600"
                  : "bg-emerald-500/18 text-emerald-500 hover:bg-emerald-500/28"
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              {metrics.fault === "crash" ? "OFF · Turn On" : "ON"}
            </button>
          </div>

          <div className={`border-t pt-2.5 ${mood.subtleBorderCls}`}>
            <div className={`mb-2 text-[11px] font-semibold uppercase ${mood.mutedTextCls}`}>
              Card Accent Color
            </div>
            <div className="flex items-center gap-2">
              {NODE_COLOR_SWATCHES.map((sw) => {
                const selected = (nodeColor ?? "auto") === sw.id;
                return (
                  <button
                    key={sw.id}
                    type="button"
                    title={sw.name}
                    aria-label={`Set card color ${sw.name}`}
                    onClick={() => onSetNodeColor(sw.id)}
                    style={
                      sw.barHex
                        ? { backgroundColor: sw.barHex }
                        : undefined
                    }
                    className={`flex h-6 w-6 items-center justify-center rounded-full border transition hover:scale-110 ${
                      !sw.barHex
                        ? mood.isDark
                          ? "border-white/25 bg-white/10 text-[9px] font-bold"
                          : "border-slate-300 bg-slate-200 text-[9px] font-bold"
                        : "border-transparent"
                    } ${
                      selected
                        ? "ring-2 ring-offset-2 ring-slate-400"
                        : "opacity-80 hover:opacity-100"
                    }`}
                  >
                    {!sw.barHex ? "A" : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Status Banner */}
        {(isCritical || isDegraded || metrics.fault !== "none") && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3 ${
              isCritical
                ? mood.isDark
                  ? "border-red-500/40 bg-red-950/35 text-red-200"
                  : "border-red-200 bg-red-50 text-red-900"
                : mood.isDark
                ? "border-amber-500/40 bg-amber-950/35 text-amber-200"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
            <div className="text-[12px] leading-relaxed">
              <div className="font-bold">
                {metrics.fault !== "none"
                  ? `Active Chaos Fault: ${metrics.fault.replace("_", " ").toUpperCase()}`
                  : isCritical
                  ? "Service is over capacity & dropping traffic"
                  : "Approaching saturation threshold"}
              </div>
              <div className="opacity-85">
                {metrics.droppedRps > 0
                  ? `${Math.round(metrics.droppedRps).toLocaleString()} req/s failing here.`
                  : "Scale replicas or add caching / circuit breakers below."}
              </div>
            </div>
          </div>
        )}

        {/* 2x2 Big Readable Telemetry Cards */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className={`rounded-xl border p-3 ${mood.innerSurfaceCls}`}>
            <div className={`text-[11px] font-semibold ${mood.mutedTextCls}`}>
              Capacity Load
            </div>
            <div
              className={`mt-1 font-mono text-xl font-extrabold tabular-nums ${
                isCritical ? "text-red-500" : isDegraded ? "text-amber-500" : ""
              }`}
            >
              {metrics.fault === "crash" ? "DOWN" : `${utilPct}%`}
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${mood.innerSurfaceCls}`}>
            <div className={`text-[11px] font-semibold ${mood.mutedTextCls}`}>
              P99 Latency
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums">
              {Math.round(metrics.latencyMs)}
              <span className="ml-1 text-xs font-semibold opacity-65">ms</span>
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${mood.innerSurfaceCls}`}>
            <div className={`text-[11px] font-semibold ${mood.mutedTextCls}`}>
              Incoming Load
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums">
              {formatRps(metrics.incomingRps)}
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${mood.innerSurfaceCls}`}>
            <div className={`text-[11px] font-semibold ${mood.mutedTextCls}`}>
              Monthly Cost
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums">
              ${Math.round(metrics.monthlyCostUsd).toLocaleString()}
            </div>
          </div>
        </div>

        {/* Scale Instances */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-bold">Scale Instances</span>
            <span className={`font-mono text-[12px] ${mood.mutedTextCls}`}>
              Cap: {formatRps(metrics.effectiveCapacityRps)}
            </span>
          </div>

          <div className={`flex items-center justify-between rounded-xl border p-2 ${mood.innerSurfaceCls}`}>
            <button
              type="button"
              disabled={metrics.replicas <= 1}
              onClick={() => onAdjustReplica(-1)}
              className={`flex h-9 w-11 items-center justify-center rounded-lg border transition disabled:opacity-35 ${mood.cardElevatedCls}`}
              aria-label="Decrease instances"
            >
              <Minus className="h-4 w-4" />
            </button>

            <div className="text-center">
              <div className="font-mono text-lg font-extrabold tabular-nums">
                ×{metrics.replicas}
              </div>
              <div className={`text-[11px] ${mood.mutedTextCls}`}>
                running replicas
              </div>
            </div>

            <button
              type="button"
              disabled={metrics.replicas >= 64}
              onClick={() => onAdjustReplica(1)}
              className={`flex h-9 w-11 items-center justify-center rounded-lg border transition disabled:opacity-35 ${mood.cardElevatedCls}`}
              aria-label="Increase instances"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {[1, 4, 8, 12].map((count) => {
              const active = metrics.replicas === count;
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() => onSetExactReplica(count)}
                  style={
                    active
                      ? {
                          borderColor: accent.hex,
                          backgroundColor: accent.glowRgba,
                          color: accent.hex,
                        }
                      : undefined
                  }
                  className={`rounded-lg border py-1.5 font-mono text-[12px] font-bold transition ${
                    active ? "" : mood.innerSurfaceCls
                  }`}
                >
                  ×{count}
                </button>
              );
            })}
          </div>
        </div>

        {/* Chaos Fault Injection */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-bold">Inject Chaos Fault</span>
            {metrics.fault !== "none" && (
              <button
                type="button"
                onClick={() => onSetFault("none")}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-500 hover:bg-emerald-500/25"
              >
                <RotateCcw className="h-3 w-3" />
                Restore
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {faultOptions.map((item) => {
              const active = metrics.fault === item.fault;
              return (
                <button
                  key={item.fault}
                  type="button"
                  onClick={() => onSetFault(active ? "none" : item.fault)}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                    active
                      ? mood.isDark
                        ? "border-red-500 bg-red-950/50 text-red-100"
                        : "border-red-400 bg-red-50 text-red-950"
                      : `${mood.innerSurfaceCls} ${mood.pillHoverCls}`
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    {item.icon}
                    {active && (
                      <span className="rounded bg-red-500 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[12px] font-bold">{item.label}</div>
                  <div className={`text-[11px] ${mood.mutedTextCls}`}>{item.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Primary CTA */}
      <div className={`border-t p-4 ${mood.subtleBorderCls}`}>
        <button
          type="button"
          disabled={isPatching}
          onClick={onAutoHarden}
          style={{ backgroundColor: accent.hex }}
          className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-[13px] font-bold text-white shadow-md transition hover:opacity-95 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {isPatching ? "Patching Architecture..." : `Auto-Harden ${node.label} with AI`}
        </button>
      </div>
    </aside>
  );
}
