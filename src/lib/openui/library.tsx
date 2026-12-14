"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import {
  createLibrary,
  defineComponent,
  useDataSources,
  useIsStreaming,
  useStateField,
  useTriggerAction,
} from "@openuidev/react-lang";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileSearch,
  Flame,
  LayoutGrid,
  Loader2,
  Minus,
  Plus,
  PlusCircle,
  RotateCcw,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
  Zap,
  Gauge,
} from "lucide-react";
import { z } from "zod/v4";
import { telemetryAudio } from "@/engine/audio";
import { simulateTopology } from "@/engine/physics";
import type { FaultType, NodeKind } from "@/engine/types";
import { NodeDrawer } from "@/components/NodeDrawer";
import { TopologyCanvas } from "@/components/TopologyCanvas";
import { getAccentTokens, getMoodTokens } from "@/lib/studioThemes";
import { extractGraphFromElements, setActiveGraph } from "./activeGraph";
import { useFaultlineBridge, type DockPanelId } from "./bridge";
import {
  ADD_NODE_TEMPLATES,
  addTargetsFor,
  defaultAddTarget,
  describeAdd,
} from "./patchBuilder";
import {
  DataNodeProps,
  EdgeProps,
  FAULTLINE_ACTIONS,
  FAULTLINE_COMPONENT_GROUPS,
  FAULTLINE_FUNCTIONS,
  FaultBreakerProps,
  FaultCalloutProps,
  FixButtonProps,
  LatencyScopeProps,
  MetricCardProps,
  ReplicaControlProps,
  ServiceNodeProps,
  TrafficDialProps,
} from "./schemas";

// ============================================================================
// Hidden Schema Nodes (consumed by TopologyCanvas)
// ============================================================================

const ServiceNode = defineComponent({
  name: "ServiceNode",
  description: "Compute/edge/external service node in the architecture",
  props: ServiceNodeProps,
  component: () => null,
});

const DataNode = defineComponent({
  name: "DataNode",
  description: "Cache, queue, database, object store, or vector store node",
  props: DataNodeProps,
  component: () => null,
});

const Edge = defineComponent({
  name: "Edge",
  description: "Directed request/data link between two node IDs",
  props: EdgeProps,
  component: () => null,
});

// ============================================================================
// Interactive Control Components (Two-way reactive $variables)
// ============================================================================

const TrafficDial = defineComponent({
  name: "TrafficDial",
  description: "Interactive RPS load slider/dial bound to a $variable",
  props: TrafficDialProps,
  component: ({ props, bindSource }) => {
    const field = useStateField(props.name, props.value);
    const bridge = useFaultlineBridge();
    const isStreaming = useIsStreaming();
    const val = typeof field.value === "number" ? field.value : props.min;

    useEffect(() => {
      return bridge.registerTraffic({
        min: props.min,
        max: props.max,
        getValue: () => (typeof field.value === "number" ? field.value : props.min),
        setValue: (next) => field.setValue(next),
      });
    }, [bridge, field, props.min, props.max]);

    const pct = Math.max(
      0,
      Math.min(100, ((val - props.min) / Math.max(1, props.max - props.min)) * 100)
    );
    const mood = getMoodTokens(bridge.studio.mood);
    const accent = getAccentTokens(bridge.studio.accent);

    const snapLoad = (ratio: number) => {
      const raw = props.min + (props.max - props.min) * ratio;
      const stepped =
        Math.round(raw / Math.max(1, props.step)) * Math.max(1, props.step);
      telemetryAudio.playClick(ratio > 0.3);
      field.setValue(Math.max(props.min, Math.min(props.max, stepped)));
    };

    return (
      <div
        {...bindSource?.()}
        className={`rounded-xl border p-3.5 ${mood.innerSurfaceCls}`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <span
            {...bindSource?.("label")}
            className="flex items-center gap-2 text-[13px] font-bold"
          >
            <Sliders className="h-4 w-4 shrink-0" style={{ color: accent.hex }} />
            {props.label}
          </span>
          <span
            {...bindSource?.("value")}
            style={{
              backgroundColor: accent.glowRgba,
              color: accent.hex,
            }}
            className="rounded-lg px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums"
          >
            {val.toLocaleString()} RPS
          </span>
        </div>

        <input
          type="range"
          min={props.min}
          max={props.max}
          step={props.step}
          value={val}
          disabled={isStreaming}
          onChange={(e) => field.setValue(Number(e.target.value))}
          style={{
            background: `linear-gradient(to right, ${accent.hex} 0%, ${accent.hex} ${pct}%, ${
              mood.isDark ? "rgba(255,255,255,0.12)" : "#E2E8F0"
            } ${pct}%, ${mood.isDark ? "rgba(255,255,255,0.12)" : "#E2E8F0"} 100%)`,
          }}
          className="faultline-fader w-full cursor-pointer"
          aria-label={props.label}
        />

        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {[
              { label: "Normal", ratio: 0.1 },
              { label: "Surge 3×", ratio: 0.35 },
              { label: "Spike 8×", ratio: 0.72 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={isStreaming}
                onClick={() => snapLoad(preset.ratio)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${mood.cardElevatedCls} ${mood.pillHoverCls}`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <span className={`font-mono text-xs font-semibold tabular-nums ${mood.mutedTextCls}`}>
            {Math.round(pct)}%
          </span>
        </div>
      </div>
    );
  },
});

const ReplicaControl = defineComponent({
  name: "ReplicaControl",
  description: "Interactive horizontal replica stepper bound to a $variable",
  props: ReplicaControlProps,
  component: ({ props, bindSource }) => {
    const field = useStateField(props.name, props.value);
    const bridge = useFaultlineBridge();
    const isStreaming = useIsStreaming();
    const val = Math.max(
      props.min,
      Math.min(props.max, Math.round(typeof field.value === "number" ? field.value : props.min))
    );

    useEffect(() => {
      return bridge.registerReplica(props.name, {
        targetId: props.targetId,
        min: props.min,
        max: props.max,
        getValue: () =>
          typeof field.value === "number" ? Math.round(field.value) : props.min,
        setValue: (next) => field.setValue(next),
      });
    }, [bridge, field, props.name, props.targetId, props.min, props.max]);

    const mood = getMoodTokens(bridge.studio.mood);
    const accent = getAccentTokens(bridge.studio.accent);

    return (
      <div
        {...bindSource?.()}
        className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 ${mood.innerSurfaceCls}`}
      >
        <div className="min-w-0">
          <div
            {...bindSource?.("label")}
            className="flex items-center gap-2 truncate text-[13px] font-bold"
          >
            <Cpu className="h-4 w-4 shrink-0" style={{ color: accent.hex }} />
            <span className="truncate">{props.label}</span>
          </div>
          <div className={`mt-0.5 text-[11px] font-medium ${mood.mutedTextCls}`}>
            Service ID: {props.targetId}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 font-mono">
          <button
            type="button"
            disabled={isStreaming || val <= props.min}
            onClick={() => {
              telemetryAudio.playClick(false);
              field.setValue(Math.max(props.min, val - 1));
            }}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition disabled:opacity-35 ${mood.cardElevatedCls} ${mood.pillHoverCls}`}
            aria-label={`Decrease ${props.label}`}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span
            {...bindSource?.("value")}
            className="min-w-9 text-center text-sm font-extrabold tabular-nums"
          >
            ×{val}
          </span>
          <button
            type="button"
            disabled={isStreaming || val >= props.max}
            onClick={() => {
              telemetryAudio.playClick(true);
              field.setValue(Math.min(props.max, val + 1));
            }}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition disabled:opacity-35 ${mood.cardElevatedCls} ${mood.pillHoverCls}`}
            aria-label={`Increase ${props.label}`}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  },
});

const FaultBreaker = defineComponent({
  name: "FaultBreaker",
  description: "Physical chaos toggle switch that injects a failure on targetId",
  props: FaultBreakerProps,
  component: ({ props, bindSource }) => {
    const field = useStateField(props.name, props.active);
    const bridge = useFaultlineBridge();
    const isStreaming = useIsStreaming();
    const active = Boolean(field.value);

    useEffect(() => {
      return bridge.registerFault(props.name, {
        targetId: props.targetId,
        faultType: props.faultType,
        getValue: () => Boolean(field.value),
        setValue: (next) => field.setValue(next),
      });
    }, [bridge, field, props.name, props.targetId, props.faultType]);

    const mood = getMoodTokens(bridge.studio.mood);

    return (
      <button
        type="button"
        disabled={isStreaming}
        {...bindSource?.()}
        onClick={() => {
          const next = !active;
          telemetryAudio.playClick(next);
          field.setValue(next);
        }}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
          active
            ? mood.isDark
              ? "border-red-500/75 bg-red-950/45 text-red-100"
              : "border-red-400 bg-red-50 text-red-950"
            : `${mood.innerSurfaceCls} ${mood.pillHoverCls}`
        }`}
      >
        <div className="min-w-0">
          <div
            {...bindSource?.("label")}
            className="flex items-center gap-2 text-[13px] font-bold"
          >
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                active ? "animate-ping bg-red-500" : "bg-emerald-500"
              }`}
            />
            <span className="truncate">{props.label}</span>
          </div>
          <div className={`mt-0.5 text-[11px] font-medium ${mood.mutedTextCls}`}>
            Target: {props.targetId} · {props.faultType.replace("_", " ")}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`text-[11px] font-bold uppercase ${
              active ? "text-red-500" : mood.mutedTextCls
            }`}
          >
            {active ? "Tripped" : "Armed"}
          </span>
          <span
            {...bindSource?.("active")}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
              active
                ? "border-red-600 bg-red-500"
                : mood.isDark
                ? "border-white/15 bg-white/10"
                : "border-slate-300 bg-slate-200"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                active ? "translate-x-5.5" : "translate-x-0.5"
              }`}
            />
          </span>
        </div>
      </button>
    );
  },
});

// ============================================================================
// Telemetry & Action Components
// ============================================================================

const MetricCard = defineComponent({
  name: "MetricCard",
  description: "Live KPI telemetry tile (P99, Error Rate, Monthly Burn, SLA)",
  props: MetricCardProps,
  component: ({ props, bindSource }) => {
    const bridge = useFaultlineBridge();
    const mood = getMoodTokens(bridge.studio.mood);
    const status = props.status ?? "neutral";

    const valColor =
      status === "danger"
        ? "text-red-500"
        : status === "warn"
        ? "text-amber-500"
        : status === "ok"
        ? "text-emerald-500"
        : "";

    const ledColor =
      status === "danger"
        ? "bg-red-500"
        : status === "warn"
        ? "bg-amber-500"
        : status === "ok"
        ? "bg-emerald-500"
        : "bg-slate-400";

    const borderStyle =
      status === "danger"
        ? mood.isDark
          ? "border-red-500/45"
          : "border-red-300"
        : status === "warn"
        ? mood.isDark
          ? "border-amber-500/45"
          : "border-amber-300"
        : "";

    return (
      <div
        {...bindSource?.()}
        className={`rounded-xl border p-3.5 ${mood.innerSurfaceCls} ${borderStyle}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            {...bindSource?.("label")}
            className={`truncate text-[12px] font-semibold ${mood.mutedTextCls}`}
          >
            {props.label}
          </span>
          <span className={`h-2 w-2 shrink-0 rounded-full ${ledColor}`} />
        </div>
        <div
          className={`mt-1.5 flex items-baseline gap-1 font-mono text-xl font-extrabold tracking-tight whitespace-nowrap tabular-nums ${valColor}`}
        >
          <span {...bindSource?.("value")}>{props.value}</span>
          {props.unit && (
            <span className="text-xs font-semibold opacity-70">{props.unit}</span>
          )}
        </div>
      </div>
    );
  },
});

const LatencyScope = defineComponent({
  name: "LatencyScope",
  description: "60fps rolling oscilloscope plotting P99 latency & error rate",
  props: LatencyScopeProps,
  component: ({ props, bindSource }) => {
    const bridge = useFaultlineBridge();
    const scopeId = useId();
    const mood = getMoodTokens(bridge.studio.mood);
    const samples = bridge.history;
    const sla = props.slaTargetMs ?? 400;
    const peak = Math.max(props.p99Ms, ...samples.map((s) => s.p99Ms));
    const maxVal = Math.max(sla * 1.4, peak * 1.15, 200);

    const w = 360;
    const h = 92;
    const list =
      samples.length > 1
        ? samples
        : [
            { p99Ms: props.p99Ms, errorRatePct: props.errorRatePct },
            { p99Ms: props.p99Ms, errorRatePct: props.errorRatePct },
          ];

    const coords = list.map((s, i) => {
      const x = (i / Math.max(1, list.length - 1)) * w;
      const y = h - 10 - (Math.min(maxVal, s.p99Ms) / maxVal) * (h - 22);
      return { x, y };
    });

    const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
    const areaPoints = `0,${h} ${linePoints} ${w},${h}`;

    const slaY = h - 10 - (Math.min(maxVal, sla) / maxVal) * (h - 22);
    const strokeColor =
      props.errorRatePct > 1 || props.p99Ms > sla * 1.5
        ? "#EF4444"
        : props.p99Ms > sla
        ? "#F59E0B"
        : "#10B981";

    return (
      <div
        {...bindSource?.()}
        className={`flex flex-col justify-between rounded-xl border p-3.5 ${mood.innerSurfaceCls}`}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span
            {...bindSource?.("title")}
            className="text-[13px] font-bold"
          >
            {props.title}
          </span>
          <span className={`font-mono text-xs font-semibold tabular-nums ${mood.mutedTextCls}`}>
            SLA ≤ {sla}ms
          </span>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-emerald-500/20 bg-[#0B1110] p-3">
          <div className="mb-1.5 flex justify-between font-mono text-[11px] font-semibold text-emerald-300/80 tabular-nums">
            <span>Current: {Math.round(props.p99Ms)}ms</span>
            <span>Peak: {Math.round(peak)}ms</span>
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} className="h-[88px] w-full overflow-visible">
            <defs>
              <linearGradient id={`scopeGrad-${scopeId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.35" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <line x1={0} y1={h * 0.25} x2={w} y2={h * 0.25} stroke="#1D2B27" strokeWidth={0.9} />
            <line x1={0} y1={h * 0.5} x2={w} y2={h * 0.5} stroke="#1D2B27" strokeWidth={0.9} />
            <line x1={0} y1={h * 0.75} x2={w} y2={h * 0.75} stroke="#1D2B27" strokeWidth={0.9} />

            <line
              x1={0}
              y1={slaY}
              x2={w}
              y2={slaY}
              stroke="#F59E0B"
              strokeOpacity={0.7}
              strokeDasharray="5 5"
              strokeWidth={1.2}
            />
            <polygon fill={`url(#scopeGrad-${scopeId})`} points={areaPoints} />
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth={2.4}
              strokeLinejoin="round"
              points={linePoints}
            />
          </svg>
        </div>
      </div>
    );
  },
});

const FaultCallout = defineComponent({
  name: "FaultCallout",
  description: "Conditional alert card with optional 1-click Auto-Harden action",
  props: FaultCalloutProps,
  component: ({ props, bindSource }) => {
    const triggerAction = useTriggerAction();
    const isStreaming = useIsStreaming();
    const bridge = useFaultlineBridge();
    const mood = getMoodTokens(bridge.studio.mood);
    const accent = getAccentTokens(bridge.studio.accent);

    const style =
      props.severity === "danger"
        ? mood.isDark
          ? "border-red-500/45 bg-red-950/45 text-red-100"
          : "border-red-300 bg-red-50 text-red-950"
        : props.severity === "warn"
        ? mood.isDark
          ? "border-amber-500/45 bg-amber-950/35 text-amber-100"
          : "border-amber-300 bg-amber-50 text-amber-950"
        : mood.isDark
        ? "border-sky-500/40 bg-sky-950/35 text-sky-100"
        : "border-sky-300 bg-sky-50 text-sky-950";

    return (
      <div {...bindSource?.()} className={`rounded-xl border p-3.5 ${style}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
            <div className="min-w-0">
              <div {...bindSource?.("title")} className="text-[13px] font-bold">
                {props.title}
              </div>
              <div {...bindSource?.("detail")} className="mt-0.5 text-[12px] leading-relaxed opacity-85">
                {props.detail}
              </div>
            </div>
          </div>
          {props.fixLabel && (
            <button
              type="button"
              disabled={isStreaming}
              style={{ backgroundColor: accent.hex }}
              onClick={() => triggerAction(props.fixLabel!, undefined, props.action)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5" />
              {props.fixLabel.replace(/^[⚡✨🔥]+\s*/u, "")}
            </button>
          )}
        </div>
      </div>
    );
  },
});

const FixButton = defineComponent({
  name: "FixButton",
  description: "Action button triggering custom @Actions or @ToAssistant patches",
  props: FixButtonProps,
  component: ({ props, bindSource }) => {
    const triggerAction = useTriggerAction();
    const isStreaming = useIsStreaming();
    const bridge = useFaultlineBridge();
    const mood = getMoodTokens(bridge.studio.mood);
    const accent = getAccentTokens(bridge.studio.accent);
    const variant = props.variant ?? "primary";

    const customStyle =
      variant === "primary" ? { backgroundColor: accent.hex } : undefined;

    const cls =
      variant === "primary"
        ? "text-white shadow-sm hover:opacity-90"
        : variant === "danger"
        ? "border border-red-500/50 bg-red-500/15 text-red-500 hover:bg-red-500/25"
        : `border ${mood.cardElevatedCls} ${mood.pillHoverCls}`;

    return (
      <button
        type="button"
        disabled={isStreaming}
        style={customStyle}
        {...bindSource?.()}
        onClick={() => triggerAction(props.label, undefined, props.action)}
        className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-bold transition disabled:opacity-50 ${cls}`}
      >
        <ShieldCheck className="h-4 w-4" />
        <span {...bindSource?.("label")}>{props.label}</span>
      </button>
    );
  },
});

// ============================================================================
// AI Quick Starters (Rendered inside the Bottom Floating Ask AI Popover)
// ============================================================================

const AI_STARTERS = [
  {
    mode: "patch" as const,
    title: "Add Redis + Breaker",
    desc: "Cache reads & shed overloaded DB queues",
    prompt:
      "Add a Redis read-through cache, a Postgres read replica, and enable circuit breakers",
  },
  {
    mode: "patch" as const,
    title: "Insert Kafka Queue",
    desc: "Buffer burst writes asynchronously",
    prompt: "Insert a Kafka queue and background workers before database writes",
  },
  {
    mode: "create" as const,
    title: "Netflix Streaming",
    desc: "CDN, auth, recommendation LLM & S3",
    prompt:
      "Netflix video streaming backend with Anycast CDN, auth, recommendation LLM, Redis, and S3 media chunks",
  },
  {
    mode: "create" as const,
    title: "Multiplayer FPS",
    desc: "Edge UDP gateway, matchmaker & Redis",
    prompt:
      "Real-time multiplayer FPS backend with edge UDP gateway, matchmaker, Redis lobby state, and telemetry Kafka",
  },
];

// ============================================================================
// Root Component: Topology (Full-Bleed Interactive Studio + Floating Dock)
// ============================================================================

const Topology = defineComponent({
  name: "Topology",
  description: "Root Mission Control workspace compiling nodes, edges, controls, and telemetry",
  props: z.object({
    title: z.string(),
    subtitle: z.string(),
    nodes: z.array(z.union([ServiceNode.ref, DataNode.ref])),
    edges: z.array(Edge.ref),
    controls: z.array(
      z.union([TrafficDial.ref, FaultBreaker.ref, ReplicaControl.ref])
    ),
    telemetry: z.array(
      z.union([MetricCard.ref, LatencyScope.ref, FaultCallout.ref, FixButton.ref])
    ),
  }),
  component: ({ props, renderNode, bindSource }) => {
    const bridge = useFaultlineBridge();
    const dataSources = useDataSources();
    const stateMap = dataSources?.state ?? {};
    const [aiPrompt, setAiPrompt] = useState("");
    const [aiMode, setAiMode] = useState<"patch" | "create">("patch");
    const [addTargetNodeId, setAddTargetNodeId] = useState<string>("");
    const [addKind, setAddKind] = useState<NodeKind>("redis");
    const [showScanEvidence, setShowScanEvidence] = useState(false);

    const mood = getMoodTokens(bridge.studio.mood);
    const accent = getAccentTokens(bridge.studio.accent);

    const graph = useMemo(
      () =>
        extractGraphFromElements(
          props.title,
          props.subtitle,
          props.nodes,
          props.edges,
          stateMap
        ),
      [props.title, props.subtitle, props.nodes, props.edges, stateMap]
    );

    setActiveGraph(graph);

    const liveRps = useMemo(() => {
      if (typeof stateMap.$rps === "number") return stateMap.$rps;
      for (const [k, v] of Object.entries(stateMap)) {
        if (k.toLowerCase().includes("rps") && typeof v === "number") return v;
      }
      return 10000;
    }, [stateMap]);

    const openUiFaults = useMemo(() => {
      const faults: Record<string, FaultType> = {};
      const ctrlArr = Array.isArray(props.controls) ? props.controls : [];
      for (const item of ctrlArr) {
        if (
          item &&
          typeof item === "object" &&
          "typeName" in item &&
          (item as { typeName?: string }).typeName === "FaultBreaker"
        ) {
          const p = (
            item as {
              props?: {
                name?: string;
                targetId?: string;
                faultType?: FaultType;
                active?: unknown;
              };
            }
          ).props;
          if (p?.targetId && p?.faultType) {
            const varName = p.name?.startsWith("$") ? p.name : `$${p.name}`;
            const isTripped = Boolean(
              stateMap[varName] ?? (typeof p.active === "boolean" ? p.active : false)
            );
            if (isTripped) {
              faults[p.targetId] = p.faultType;
            }
          }
        }
      }
      return faults;
    }, [props.controls, stateMap]);

    const simulation = useMemo(
      () =>
        simulateTopology(graph, {
          rps: liveRps,
          faults: { ...openUiFaults, ...bridge.canvasFaults },
          replicaOverrides: bridge.canvasReplicas,
        }),
      [
        graph,
        liveRps,
        openUiFaults,
        bridge.canvasFaults,
        bridge.canvasReplicas,
        bridge.overrideVersion,
      ]
    );

    const { setLatestSimulation, pushTelemetrySample } = bridge;

    useEffect(() => {
      setLatestSimulation(simulation);
      pushTelemetrySample({
        t: Date.now(),
        p99Ms: simulation.p99Ms,
        errorRatePct: simulation.errorRatePct,
        rps: simulation.rps,
      });
    }, [simulation, setLatestSimulation, pushTelemetrySample]);

    const rawTelemetry = Array.isArray(props.telemetry) ? props.telemetry : [];
    const kpiNodes = rawTelemetry.filter(
      (n) => n && typeof n === "object" && (n as { typeName?: string }).typeName === "MetricCard"
    );
    const scopeNodes = rawTelemetry.filter(
      (n) => n && typeof n === "object" && (n as { typeName?: string }).typeName === "LatencyScope"
    );
    const alertNodes = rawTelemetry.filter((n) => {
      const t = n && typeof n === "object" ? (n as { typeName?: string }).typeName : undefined;
      return t === "FaultCallout" || t === "FixButton";
    });
    const activeCalloutCount = rawTelemetry.filter(
      (n) => n && typeof n === "object" && (n as { typeName?: string }).typeName === "FaultCallout"
    ).length;

    const rawControls = Array.isArray(props.controls) ? props.controls : [];
    const trafficAndReplicaNodes = rawControls.filter((n) => {
      const t = n && typeof n === "object" ? (n as { typeName?: string }).typeName : undefined;
      return t === "TrafficDial" || t === "ReplicaControl";
    });
    const breakerNodes = rawControls.filter(
      (n) => n && typeof n === "object" && (n as { typeName?: string }).typeName === "FaultBreaker"
    );

    const activeFaultCount =
      Object.values({ ...openUiFaults, ...bridge.canvasFaults }).filter(
        (f) => f && f !== "none"
      ).length + activeCalloutCount;

    const isSpikeActive = simulation.rps >= Math.max(1000, simulation.maxSafeRps * 1.4);

    const selectedNode = useMemo(
      () =>
        bridge.selectedNodeId
          ? graph.nodes.find((n) => n.id === bridge.selectedNodeId) ?? null
          : null,
      [bridge.selectedNodeId, graph.nodes]
    );
    const selectedMetrics = selectedNode
      ? simulation.nodeMetrics[selectedNode.id] ?? null
      : null;

    const rpsCompact =
      simulation.rps >= 1000
        ? `${(simulation.rps / 1000).toFixed(simulation.rps >= 10000 ? 0 : 1)}k/s`
        : `${Math.round(simulation.rps)}/s`;

    const toggleDock = (id: DockPanelId) => {
      bridge.setActiveDock(bridge.activeDock === id ? null : id);
    };

    const submitAi = (e: React.FormEvent) => {
      e.preventDefault();
      const cleaned = aiPrompt.trim();
      if (!cleaned || bridge.isPatching) return;
      bridge.onSubmitAiPrompt(cleaned, aiMode);
      setAiPrompt("");
      bridge.setActiveDock(null);
    };

    const popoverAnim = (visible: boolean) =>
      visible
        ? "pointer-events-auto visible translate-y-0 scale-100 opacity-100"
        : "pointer-events-none invisible translate-y-2 scale-[0.98] opacity-0";

    const statusBadgeText =
      simulation.overallStatus === "critical"
        ? "Meltdown"
        : simulation.overallStatus === "degraded"
        ? "Stressed"
        : "Healthy";

    return (
      <div
        {...bindSource?.()}
        className="relative h-full w-full overflow-hidden"
      >
        {/* Full-Bleed Architectural Canvas */}
        <TopologyCanvas
          graph={graph}
          simulation={simulation}
          studio={bridge.studio}
          selectedNodeId={bridge.selectedNodeId}
          nodeColors={bridge.nodeColors}
          nodeOffsets={bridge.nodeOffsets}
          isTidying={bridge.isTidying}
          onSelectNode={bridge.setSelectedNodeId}
          onClearSelection={() => {
            bridge.setSelectedNodeId(null);
            bridge.setActiveDock(null);
          }}
          onSetNodeOffset={bridge.setNodeOffset}
          onToggleNodePower={(nodeId, fault) => bridge.setNodeFault(nodeId, fault)}
          onAutoHarden={bridge.onAutoHardenNode}
          isPatching={bridge.isPatching}
          patchFlashIds={bridge.patchFlashIds}
        />

        {/* Floating Top-Center Hero Status & Quick Chaos Bar */}
        <div className="pointer-events-none absolute top-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2">
          <div
            {...bindSource?.("subtitle")}
            className={`pointer-events-auto flex items-center gap-2 rounded-2xl border px-3 py-1.5 transition-all ${mood.islandCls}`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  simulation.overallStatus === "critical"
                    ? "animate-pulse bg-red-500 shadow-[0_0_10px_#EF4444]"
                    : simulation.overallStatus === "degraded"
                    ? "bg-amber-500 shadow-[0_0_8px_#F59E0B]"
                    : "bg-emerald-500 shadow-[0_0_8px_#10B981]"
                }`}
              />
              <span
                className={`text-[13px] font-extrabold ${
                  simulation.overallStatus === "critical"
                    ? "text-red-500"
                    : simulation.overallStatus === "degraded"
                    ? "text-amber-500"
                    : ""
                }`}
              >
                {statusBadgeText}
              </span>
            </div>

            <div className={`hidden h-4 w-px sm:block ${mood.isDark ? "bg-white/15" : "bg-slate-200"}`} />

            <div className="hidden items-center gap-2 font-mono text-[12px] font-semibold tabular-nums md:flex">
              <span>{Math.round(simulation.p99Ms)}ms P99</span>
              <span className={mood.mutedTextCls}>·</span>
              <span>{simulation.errorRatePct.toFixed(1)}% err</span>
            </div>

            <div className={`h-4 w-px ${mood.isDark ? "bg-white/15" : "bg-slate-200"}`} />

            <button
              type="button"
              onClick={() => {
                bridge.markInteracted();
                bridge.triggerTrafficSpike(simulation.maxSafeRps);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-bold whitespace-nowrap transition ${
                isSpikeActive
                  ? "bg-amber-500 text-white shadow-sm hover:bg-amber-600"
                  : mood.isDark
                  ? "bg-white/10 text-slate-100 hover:bg-white/18"
                  : "bg-slate-100 text-slate-800 hover:bg-slate-200/80"
              }`}
            >
              {isSpikeActive ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Load
                </>
              ) : (
                <>
                  <Flame className="h-3.5 w-3.5 text-orange-500" />
                  Spike Load
                </>
              )}
            </button>

            <button
              type="button"
              disabled={bridge.isPatching}
              onClick={() => {
                bridge.markInteracted();
                bridge.onQuickAutoHarden();
              }}
              style={
                simulation.overallStatus !== "healthy"
                  ? { backgroundColor: accent.hex }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-bold whitespace-nowrap transition disabled:opacity-50 ${
                simulation.overallStatus !== "healthy"
                  ? "text-white shadow-md hover:opacity-95"
                  : mood.isDark
                  ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Fix
            </button>
          </div>

          {!bridge.hasInteracted &&
            !bridge.selectedNodeId &&
            !bridge.patchImpact &&
            !bridge.importMeta && (
              <div
                className={`pointer-events-none hidden rounded-full border px-3.5 py-1 text-[12px] font-medium lg:block ${mood.islandCls} ${mood.mutedTextCls}`}
              >
                Drag cards anywhere, click to customize, or press Spike Load to watch failures cascade.
              </div>
            )}

          {bridge.importMeta && !bridge.patchImpact && (
            <div className="relative flex flex-col items-center">
              <div
                className={`pointer-events-auto flex w-max max-w-[92vw] items-center gap-2 rounded-full border px-3.5 py-1 text-[12px] font-semibold whitespace-nowrap shadow-md ${mood.islandCls}`}
              >
                <FileSearch className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <span>
                  Scanned {bridge.importMeta.filesScanned.length} file
                  {bridge.importMeta.filesScanned.length === 1 ? "" : "s"} in{" "}
                  <strong className="font-bold">{bridge.importMeta.repo}</strong>
                </span>
                <span className={mood.mutedTextCls}>·</span>
                <span className="hidden font-mono text-[11px] sm:inline">
                  {bridge.importMeta.trafficSource === "user"
                    ? "Your traffic"
                    : "Estimated traffic"}{" "}
                  {bridge.importMeta.baselineRps.toLocaleString()} req/s · model handles about{" "}
                  {bridge.importMeta.maxSafeRps.toLocaleString()}/s
                </span>
                <button
                  type="button"
                  onClick={() => setShowScanEvidence((v) => !v)}
                  style={{ color: accent.hex }}
                  className="font-bold underline-offset-2 hover:underline"
                >
                  {showScanEvidence ? "Hide Details" : "View Scan Details"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowScanEvidence(false);
                    bridge.clearImportMeta();
                  }}
                  aria-label="Dismiss scan summary"
                  className={`rounded-full p-0.5 transition ${mood.pillHoverCls}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {showScanEvidence && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`pointer-events-auto mt-2 w-[min(92vw,520px)] rounded-2xl border p-4 shadow-2xl ${mood.popoverCls}`}
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-bold">
                        Why these services were modeled
                      </div>
                      <div className={`text-[11px] ${mood.mutedTextCls}`}>
                        Parsed from {bridge.importMeta.filesScanned.join(", ")}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowScanEvidence(false)}
                      className={`rounded-lg p-1 transition ${mood.pillHoverCls}`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="max-h-60 space-y-2 overflow-y-auto pr-0.5">
                    {bridge.importMeta.evidence.map((item, idx) => (
                      <div
                        key={`${item.nodeLabel}-${idx}`}
                        className={`rounded-xl border px-3 py-2 text-[12px] ${mood.innerSurfaceCls}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">{item.nodeLabel}</span>
                          <span
                            style={{ color: accent.hex }}
                            className="font-mono text-[11px] font-semibold"
                          >
                            {item.sourceFile}
                          </span>
                        </div>
                        <div className={`mt-0.5 text-[11px] ${mood.mutedTextCls}`}>
                          {item.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {bridge.patchImpact && (
            <div
              className={`pointer-events-auto flex w-max max-w-[92vw] items-center gap-2.5 rounded-full border px-3.5 py-1 text-[12px] font-semibold whitespace-nowrap shadow-md ${mood.islandCls}`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <span>
                OpenUI <code className="font-mono font-bold">mergeStatements()</code>
              </span>
              <span className="font-mono font-bold text-emerald-500 tabular-nums">
                P99 {Math.round(bridge.patchImpact.beforeP99)}ms → {Math.round(bridge.patchImpact.afterP99)}ms
              </span>
              <span className="hidden font-mono text-[11px] opacity-75 tabular-nums sm:inline">
                Err {bridge.patchImpact.beforeErr.toFixed(0)}% → {bridge.patchImpact.afterErr.toFixed(0)}%
              </span>
              <button
                type="button"
                onClick={bridge.onOpenInspector}
                style={{ color: accent.hex }}
                className="font-bold underline-offset-2 hover:underline"
              >
                View AST Diff
              </button>
              <button
                type="button"
                onClick={bridge.clearPatchImpact}
                aria-label="Dismiss patch summary"
                className={`rounded-full p-0.5 transition ${mood.pillHoverCls}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Click-to-Open Right Service Inspector Drawer */}
        {selectedNode && selectedMetrics && (
          <NodeDrawer
            node={selectedNode}
            metrics={selectedMetrics}
            studio={bridge.studio}
            nodeColor={bridge.nodeColors[selectedNode.id]}
            isPatching={bridge.isPatching}
            onClose={() => bridge.setSelectedNodeId(null)}
            onSetNodeColor={(swatchId) =>
              bridge.setNodeColor(selectedNode.id, swatchId)
            }
            onAdjustReplica={(delta) =>
              bridge.adjustNodeReplica(selectedNode.id, delta, selectedNode.replicas)
            }
            onSetExactReplica={(count) =>
              bridge.setNodeReplicaCount(selectedNode.id, count)
            }
            onSetFault={(fault) => bridge.setNodeFault(selectedNode.id, fault)}
            onAutoHarden={() =>
              bridge.onAutoHardenNode(selectedNode.id, selectedNode.label)
            }
          />
        )}

        {/* Pop-Up OpenUI Drawers (kept mounted in DOM so reactive $variables stay live) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-[78px] left-1/2 z-30 w-[min(92vw,450px)] -translate-x-1/2 rounded-2xl border p-4 transition-all duration-150 ${mood.popoverCls} ${popoverAnim(
            bridge.activeDock === "traffic"
          )}`}
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4" style={{ color: accent.hex }} />
              <span className="text-[14px] font-bold">Traffic & Instance Scaling</span>
            </div>
            <button
              type="button"
              onClick={() => bridge.setActiveDock(null)}
              className={`rounded-lg p-1 transition ${mood.pillHoverCls}`}
              aria-label="Close Traffic drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex max-h-[52vh] flex-col gap-2.5 overflow-y-auto pr-0.5">
            {renderNode(trafficAndReplicaNodes)}
          </div>
        </div>

        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-[78px] left-1/2 z-30 w-[min(92vw,470px)] -translate-x-1/2 rounded-2xl border p-4 transition-all duration-150 ${mood.popoverCls} ${popoverAnim(
            bridge.activeDock === "chaos"
          )}`}
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-red-500" />
              <span className="text-[14px] font-bold">Chaos Breakers & Active Alerts</span>
            </div>
            <button
              type="button"
              onClick={() => bridge.setActiveDock(null)}
              className={`rounded-lg p-1 transition ${mood.pillHoverCls}`}
              aria-label="Close Chaos drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex max-h-[54vh] flex-col gap-2.5 overflow-y-auto pr-0.5">
            {renderNode(breakerNodes)}
            {renderNode(alertNodes)}
          </div>
        </div>

        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-[78px] left-1/2 z-30 w-[min(94vw,660px)] -translate-x-1/2 rounded-2xl border p-4 transition-all duration-150 ${mood.popoverCls} ${popoverAnim(
            bridge.activeDock === "metrics"
          )}`}
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4" style={{ color: accent.hex }} />
              <span className="text-[14px] font-bold">Live Latency Scope & Telemetry</span>
            </div>
            <button
              type="button"
              onClick={() => bridge.setActiveDock(null)}
              className={`rounded-lg p-1 transition ${mood.pillHoverCls}`}
              aria-label="Close Metrics drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            {scopeNodes.length > 0 && (
              <div className="sm:col-span-5">{renderNode(scopeNodes)}</div>
            )}
            {kpiNodes.length > 0 && (
              <div
                className={`grid grid-cols-2 gap-2.5 ${
                  scopeNodes.length > 0 ? "sm:col-span-7" : "sm:col-span-12"
                }`}
              >
                {renderNode(kpiNodes)}
              </div>
            )}
          </div>
        </div>

        {/* Pop-Up + Add Service / Data Node Builder (OpenUI mergeStatements) */}
        {bridge.activeDock === "add" &&
          (() => {
            const tpl =
              ADD_NODE_TEMPLATES.find((t) => t.kind === addKind) ?? ADD_NODE_TEMPLATES[0];
            const targets = addTargetsFor(tpl.kind, graph);
            const targetId =
              addTargetNodeId && targets.some((n) => n.id === addTargetNodeId)
                ? addTargetNodeId
                : defaultAddTarget(tpl.kind, graph);
            const targetLabel =
              graph.nodes.find((n) => n.id === targetId)?.label ?? "the system";
            const placement = describeAdd(tpl.kind, targetLabel);
            return (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`absolute bottom-[78px] left-1/2 z-30 w-[min(94vw,560px)] -translate-x-1/2 rounded-2xl border p-4 transition-all duration-150 ${mood.popoverCls}`}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PlusCircle className="h-4 w-4" style={{ color: accent.hex }} />
                    <span className="text-[14px] font-bold">Add a part to this system</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => bridge.setActiveDock(null)}
                    className={`rounded-lg p-1 transition ${mood.pillHoverCls}`}
                    aria-label="Close Add drawer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className={`mb-3 text-[12px] ${mood.mutedTextCls}`}>
                  1. Pick what to add. 2. Pick where it goes. The numbers on the canvas update at once.
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {ADD_NODE_TEMPLATES.map((option) => {
                    const selected = option.kind === tpl.kind;
                    return (
                      <button
                        key={option.label}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setAddKind(option.kind);
                          setAddTargetNodeId("");
                        }}
                        style={
                          selected
                            ? { borderColor: accent.hex, backgroundColor: accent.glowRgba }
                            : undefined
                        }
                        className={`rounded-xl border p-3 text-left transition ${mood.innerSurfaceCls} ${
                          selected ? "" : mood.pillHoverCls
                        }`}
                      >
                        <div className="text-[13px] font-bold">{option.label}</div>
                        <div className={`mt-0.5 text-[11px] ${mood.mutedTextCls}`}>
                          {option.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className={`mt-3 rounded-xl border p-3 ${mood.innerSurfaceCls}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-[12px] font-bold" htmlFor="add-target-select">
                      {placement.verb}
                    </label>
                    <select
                      id="add-target-select"
                      value={targetId}
                      onChange={(e) => setAddTargetNodeId(e.target.value)}
                      className={`rounded-lg border px-2 py-1 text-[12px] font-semibold outline-none ${mood.innerSurfaceCls}`}
                    >
                      {targets.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className={`mt-1.5 text-[12px] leading-relaxed ${mood.mutedTextCls}`}>
                    {placement.effect}
                  </p>
                </div>

                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    disabled={!targetId}
                    onClick={() => {
                      bridge.onAddNodePatch(tpl.kind, tpl.label, tpl.category, targetId);
                      bridge.setActiveDock(null);
                    }}
                    style={{ backgroundColor: accent.hex }}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
                  >
                    <PlusCircle className="h-4 w-4" />
                    Add {tpl.label}
                  </button>
                </div>
              </div>
            );
          })()}

        {/* Pop-Up Ask AI Architect Popover */}
        {bridge.activeDock === "ai" && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute bottom-[78px] left-1/2 z-30 w-[min(94vw,560px)] -translate-x-1/2 rounded-2xl border p-4 transition-all duration-150 ${mood.popoverCls}`}
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4" style={{ color: accent.hex }} />
                <span className="text-[14px] font-bold">OpenUI Live Architect</span>
              </div>
              <div className="flex items-center gap-2">
                <div className={`flex rounded-xl border p-0.5 text-[11px] font-bold ${mood.innerSurfaceCls}`}>
                  <button
                    type="button"
                    onClick={() => setAiMode("patch")}
                    style={
                      aiMode === "patch"
                        ? { backgroundColor: accent.hex, color: "#FFFFFF" }
                        : undefined
                    }
                    className="rounded-lg px-2.5 py-1 transition"
                  >
                    Patch Live
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiMode("create")}
                    style={
                      aiMode === "create"
                        ? { backgroundColor: accent.hex, color: "#FFFFFF" }
                        : undefined
                    }
                    className="rounded-lg px-2.5 py-1 transition"
                  >
                    New System
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => bridge.setActiveDock(null)}
                  className={`rounded-lg p-1 transition ${mood.pillHoverCls}`}
                  aria-label="Close Ask AI drawer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <form onSubmit={submitAi} className="flex gap-2">
              <input
                type="text"
                autoFocus
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                disabled={bridge.isPatching}
                placeholder={
                  aiMode === "patch"
                    ? 'e.g. "Add Redis cache + circuit breaker on DB"'
                    : 'e.g. "Global Discord voice & message pipeline at 80k RPS"'
                }
                className={`flex-1 rounded-xl border px-3.5 py-2.5 text-[13px] outline-none ${mood.innerSurfaceCls}`}
              />
              <button
                type="submit"
                disabled={bridge.isPatching || !aiPrompt.trim()}
                style={{ backgroundColor: accent.hex }}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
              >
                {bridge.isPatching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Apply
              </button>
            </form>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {AI_STARTERS.map((starter) => (
                <button
                  key={starter.title}
                  type="button"
                  disabled={bridge.isPatching}
                  onClick={() => {
                    bridge.onSubmitAiPrompt(starter.prompt, starter.mode);
                    bridge.setActiveDock(null);
                  }}
                  className={`rounded-xl border p-2.5 text-left transition ${mood.innerSurfaceCls} ${mood.pillHoverCls}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-bold">{starter.title}</span>
                    <span
                      style={{ color: accent.hex }}
                      className="text-[10px] font-bold uppercase"
                    >
                      {starter.mode}
                    </span>
                  </div>
                  <div className={`mt-0.5 text-[11px] ${mood.mutedTextCls}`}>
                    {starter.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Floating Bottom-Center Pill Dock */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-none absolute inset-x-4 bottom-4 z-30 flex flex-col items-center gap-2"
        >
          {activeFaultCount > 0 && bridge.activeDock !== "chaos" && (
            <button
              type="button"
              onClick={() => bridge.setActiveDock("chaos")}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-red-400/50 bg-red-500 px-3 py-1 text-[11px] font-bold text-white shadow-lg transition hover:bg-red-600"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {activeFaultCount} active chaos alert — Click to inspect
            </button>
          )}

          <div
            className={`pointer-events-auto flex items-center gap-1.5 rounded-2xl border p-1.5 transition-all ${mood.islandCls}`}
          >
            <button
              type="button"
              onClick={() => toggleDock("add")}
              style={
                bridge.activeDock === "add"
                  ? {
                      backgroundColor: accent.glowRgba,
                      color: accent.hex,
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${
                bridge.activeDock === "add" ? "" : mood.pillHoverCls
              }`}
              title="Add a service, cache, queue, or replica via live OpenUI patch"
            >
              <PlusCircle className="h-4 w-4" style={{ color: accent.hex }} />
              <span>Add</span>
            </button>

            <button
              type="button"
              onClick={() => toggleDock("traffic")}
              style={
                bridge.activeDock === "traffic"
                  ? {
                      backgroundColor: accent.glowRgba,
                      color: accent.hex,
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition ${
                bridge.activeDock === "traffic" ? "" : mood.pillHoverCls
              }`}
            >
              <Sliders className="h-4 w-4" />
              <span>Traffic</span>
              <span className={`font-mono text-[11px] font-bold tabular-nums ${mood.mutedTextCls}`}>
                {rpsCompact}
              </span>
            </button>

            <button
              type="button"
              onClick={() => toggleDock("chaos")}
              style={
                bridge.activeDock === "chaos"
                  ? {
                      backgroundColor: accent.glowRgba,
                      color: accent.hex,
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition ${
                bridge.activeDock === "chaos" ? "" : mood.pillHoverCls
              }`}
            >
              <Flame
                className={`h-4 w-4 ${activeFaultCount > 0 ? "text-red-500" : ""}`}
              />
              <span>Chaos</span>
              {activeFaultCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 font-mono text-[11px] font-bold text-white">
                  {activeFaultCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => toggleDock("metrics")}
              style={
                bridge.activeDock === "metrics"
                  ? {
                      backgroundColor: accent.glowRgba,
                      color: accent.hex,
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition ${
                bridge.activeDock === "metrics" ? "" : mood.pillHoverCls
              }`}
            >
              <Activity className="h-4 w-4" />
              <span>Metrics</span>
              <span className={`font-mono text-[11px] font-bold tabular-nums ${mood.mutedTextCls}`}>
                {Math.round(simulation.p99Ms)}ms
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                bridge.setActiveDock(null);
                bridge.onOpenLive();
              }}
              title="Measure your live site and compare it with the model"
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition ${mood.pillHoverCls}`}
            >
              {bridge.live?.medianMs != null ? (
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    bridge.live.ok ? "bg-emerald-500" : "bg-red-500"
                  }`}
                />
              ) : (
                <Gauge className="h-4 w-4" />
              )}
              <span>Live</span>
              {bridge.live?.medianMs != null && (
                <span className={`font-mono text-[11px] font-bold tabular-nums ${mood.mutedTextCls}`}>
                  {bridge.live.medianMs.toLocaleString()}ms
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => bridge.tidyUpLayout()}
              style={
                bridge.hasCustomPositions
                  ? {
                      backgroundColor: accent.glowRgba,
                      color: accent.hex,
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${
                bridge.hasCustomPositions ? "" : mood.pillHoverCls
              }`}
              title="Auto-align all dragged cards back into crisp grid layout"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>Tidy Up</span>
            </button>

            <div className={`mx-0.5 h-6 w-px ${mood.isDark ? "bg-white/12" : "bg-slate-200"}`} />

            <button
              type="button"
              onClick={() => toggleDock("ai")}
              style={{ backgroundColor: accent.hex }}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-bold text-white shadow-sm transition hover:opacity-95"
            >
              <Sparkles className="h-4 w-4" />
              <span>{bridge.isPatching ? "Working..." : "Ask AI"}</span>
            </button>
          </div>
        </div>
      </div>
    );
  },
});

export const faultlineLibrary = createLibrary({
  root: "Topology",
  id: "faultline@1.0.0",
  components: [
    Topology,
    ServiceNode,
    DataNode,
    Edge,
    TrafficDial,
    FaultBreaker,
    ReplicaControl,
    MetricCard,
    LatencyScope,
    FaultCallout,
    FixButton,
  ],
  componentGroups: FAULTLINE_COMPONENT_GROUPS,
  functions: FAULTLINE_FUNCTIONS,
  actions: FAULTLINE_ACTIONS,
});
