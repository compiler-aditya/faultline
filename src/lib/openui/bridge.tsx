"use client";

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { setActiveCanvasOverrides } from "./activeGraph";
import type { FaultType, NodeKind, SimulationResult } from "@/engine/types";
import { telemetryAudio } from "@/engine/audio";
import type { StudioConfig } from "@/lib/studioThemes";

import type { LiveCheckResult } from "@/lib/liveCheck";
export interface RegisteredReplicaBinding {
  targetId: string;
  min: number;
  max: number;
  getValue: () => number;
  setValue: (n: number) => void;
}

export interface RegisteredFaultBinding {
  targetId: string;
  faultType: FaultType;
  getValue: () => boolean;
  setValue: (active: boolean) => void;
}

export interface RegisteredTrafficBinding {
  min: number;
  max: number;
  getValue: () => number;
  setValue: (rps: number) => void;
}

export interface TelemetrySample {
  t: number;
  p99Ms: number;
  errorRatePct: number;
  rps: number;
}

export type ThemeMode = "ceramic" | "graphite";
export type DockPanelId = "add" | "traffic" | "chaos" | "metrics" | "ai";

export interface NodeOffset {
  dx: number;
  dy: number;
}

export interface PatchImpactSummary {
  beforeP99: number;
  afterP99: number;
  beforeErr: number;
  afterErr: number;
  label: string;
}

export interface ImportRepoEvidence {
  nodeLabel: string;
  sourceFile: string;
  reason: string;
}

export interface ImportRepoMeta {
  repo: string;
  filesScanned: string[];
  evidence: ImportRepoEvidence[];
  baselineRps: number;
  maxSafeRps: number;
  /** "user": the traffic number came from the user. "estimate": Fault Line guessed it. */
  trafficSource?: "user" | "estimate";
}

interface FaultlineBridgeValue {
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  studio: StudioConfig;
  setStudio: React.Dispatch<React.SetStateAction<StudioConfig>>;
  activeDock: DockPanelId | null;
  setActiveDock: (panel: DockPanelId | null) => void;
  hasInteracted: boolean;
  markInteracted: () => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  canvasFaults: Record<string, FaultType>;
  canvasReplicas: Record<string, number>;
  nodeColors: Record<string, string>;
  setNodeColor: (nodeId: string, swatchId: string) => void;
  nodeOffsets: Record<string, NodeOffset>;
  setNodeOffset: (nodeId: string, dx: number, dy: number) => void;
  hasCustomPositions: boolean;
  tidyUpLayout: () => void;
  isTidying: boolean;
  overrideVersion: number;
  setNodeFault: (nodeId: string, fault: FaultType) => void;
  adjustNodeReplica: (nodeId: string, delta: number, baseReplicas: number) => void;
  setNodeReplicaCount: (nodeId: string, count: number) => void;
  setGlobalRps: (rps: number) => void;
  triggerTrafficSpike: (safeRps: number) => void;
  resetAllOverrides: () => void;
  registerTraffic: (b: RegisteredTrafficBinding) => () => void;
  registerReplica: (key: string, b: RegisteredReplicaBinding) => () => void;
  registerFault: (key: string, b: RegisteredFaultBinding) => () => void;
  getFaultForNode: (nodeId: string, openUiFaults: Record<string, FaultType>) => FaultType;
  onAutoHardenNode: (nodeId: string, label: string) => void;
  onRunGauntlet: () => void;
  onQuickAutoHarden: () => void;
  onSubmitAiPrompt: (prompt: string, mode: "create" | "patch") => void;
  onAddNodePatch: (
    kind: NodeKind,
    label: string,
    category: "service" | "data",
    attachFromId: string
  ) => void;
  onOpenInspector: () => void;
  patchImpact: PatchImpactSummary | null;
  clearPatchImpact: () => void;
  importMeta: ImportRepoMeta | null;
  clearImportMeta: () => void;
  /** Latest measurement of the deployed site (real, not modelled). */
  live: LiveCheckResult | null;
  onOpenLive: () => void;
  isPatching: boolean;
  patchFlashIds: string[];
  latestSimulation: SimulationResult | null;
  setLatestSimulation: (sim: SimulationResult) => void;
  history: TelemetrySample[];
  pushTelemetrySample: (sample: TelemetrySample) => void;
}

const FaultlineBridgeContext = createContext<FaultlineBridgeValue | null>(null);

export function FaultlineProvider({
  children,
  theme,
  setTheme,
  studio,
  setStudio,
  isPatching,
  patchFlashIds,
  onAutoHardenNode,
  onRunGauntlet,
  onQuickAutoHarden,
  onSubmitAiPrompt,
  onAddNodePatch,
  onOpenInspector,
  patchImpact,
  clearPatchImpact,
  importMeta,
  clearImportMeta,
  live,
  onOpenLive,
}: {
  children: React.ReactNode;
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  studio: StudioConfig;
  setStudio: React.Dispatch<React.SetStateAction<StudioConfig>>;
  isPatching: boolean;
  patchFlashIds: string[];
  onAutoHardenNode: (nodeId: string, label: string) => void;
  onRunGauntlet: () => void;
  onQuickAutoHarden: () => void;
  onSubmitAiPrompt: (prompt: string, mode: "create" | "patch") => void;
  onAddNodePatch: (
    kind: NodeKind,
    label: string,
    category: "service" | "data",
    attachFromId: string
  ) => void;
  onOpenInspector: () => void;
  patchImpact: PatchImpactSummary | null;
  clearPatchImpact: () => void;
  importMeta: ImportRepoMeta | null;
  clearImportMeta: () => void;
  /** Latest measurement of the deployed site (real, not modelled). */
  live: LiveCheckResult | null;
  onOpenLive: () => void;
}) {
  const [selectedNodeId, setSelectedNodeIdState] = useState<string | null>(null);
  const [activeDock, setActiveDockState] = useState<DockPanelId | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [canvasFaults, setCanvasFaults] = useState<Record<string, FaultType>>({});
  const [canvasReplicas, setCanvasReplicas] = useState<Record<string, number>>({});
  const [nodeColors, setNodeColors] = useState<Record<string, string>>({});
  const [nodeOffsets, setNodeOffsets] = useState<Record<string, NodeOffset>>({});
  const [isTidying, setIsTidying] = useState(false);
  const [overrideVersion, setOverrideVersion] = useState(0);
  const [latestSimulation, setLatestSimulationState] = useState<SimulationResult | null>(null);
  const [history, setHistory] = useState<TelemetrySample[]>([]);

  const setNodeColor = useCallback((nodeId: string, swatchId: string) => {
    setHasInteracted(true);
    setNodeColors((prev) => {
      const next = { ...prev };
      if (!swatchId || swatchId === "auto") {
        delete next[nodeId];
      } else {
        next[nodeId] = swatchId;
      }
      return next;
    });
  }, []);

  const setNodeOffset = useCallback((nodeId: string, dx: number, dy: number) => {
    setHasInteracted(true);
    setNodeOffsets((prev) => ({ ...prev, [nodeId]: { dx, dy } }));
  }, []);

  const hasCustomPositions = useMemo(
    () =>
      Object.values(nodeOffsets).some(
        (o) => Math.abs(o.dx) > 2 || Math.abs(o.dy) > 2
      ),
    [nodeOffsets]
  );

  const tidyUpLayout = useCallback(() => {
    telemetryAudio.playClick(true);
    setIsTidying(true);
    setNodeOffsets({});
    setTimeout(() => setIsTidying(false), 360);
  }, []);

  const markInteracted = useCallback(() => {
    setHasInteracted(true);
  }, []);

  const setSelectedNodeId = useCallback((id: string | null) => {
    if (id !== null) {
      setHasInteracted(true);
      setActiveDockState(null);
    }
    setSelectedNodeIdState(id);
  }, []);

  const setActiveDock = useCallback((panel: DockPanelId | null) => {
    if (panel !== null) {
      setHasInteracted(true);
      setSelectedNodeIdState(null);
    }
    setActiveDockState(panel);
  }, []);

  const trafficBindingRef = useRef<RegisteredTrafficBinding | null>(null);
  const replicaBindingsRef = useRef<Map<string, RegisteredReplicaBinding>>(new Map());
  const faultBindingsRef = useRef<Map<string, RegisteredFaultBinding>>(new Map());

  const registerTraffic = useCallback((b: RegisteredTrafficBinding) => {
    trafficBindingRef.current = b;
    return () => {
      if (trafficBindingRef.current === b) trafficBindingRef.current = null;
    };
  }, []);

  const registerReplica = useCallback((key: string, b: RegisteredReplicaBinding) => {
    replicaBindingsRef.current.set(key, b);
    return () => {
      if (replicaBindingsRef.current.get(key) === b) {
        replicaBindingsRef.current.delete(key);
      }
    };
  }, []);

  const registerFault = useCallback((key: string, b: RegisteredFaultBinding) => {
    faultBindingsRef.current.set(key, b);
    return () => {
      if (faultBindingsRef.current.get(key) === b) {
        faultBindingsRef.current.delete(key);
      }
    };
  }, []);

  const setNodeFault = useCallback((nodeId: string, fault: FaultType) => {
    telemetryAudio.playClick(fault !== "none");
    // Check if an OpenUI FaultBreaker matches this node & fault
    let handledByOpenUI = false;
    for (const binding of faultBindingsRef.current.values()) {
      if (binding.targetId === nodeId) {
        if (fault === "none") {
          binding.setValue(false);
        } else if (binding.faultType === fault) {
          binding.setValue(true);
          handledByOpenUI = true;
        } else {
          binding.setValue(false);
        }
      }
    }

    setCanvasFaults((prev) => {
      const next = { ...prev };
      if (fault === "none" || handledByOpenUI) {
        delete next[nodeId];
      } else {
        next[nodeId] = fault;
      }
      setActiveCanvasOverrides(next, canvasReplicas);
      return next;
    });
    setOverrideVersion((v) => v + 1);
  }, [canvasReplicas]);

  const adjustNodeReplica = useCallback(
    (nodeId: string, delta: number, baseReplicas: number) => {
      telemetryAudio.playClick(delta > 0);
      for (const binding of replicaBindingsRef.current.values()) {
        if (binding.targetId === nodeId) {
          const cur = binding.getValue();
          const next = Math.max(binding.min, Math.min(binding.max, cur + delta));
          binding.setValue(next);
          return;
        }
      }

      setCanvasReplicas((prev) => {
        const cur = prev[nodeId] ?? baseReplicas;
        const nextVal = Math.max(1, Math.min(64, cur + delta));
        const next = { ...prev, [nodeId]: nextVal };
        setActiveCanvasOverrides(canvasFaults, next);
        return next;
      });
      setOverrideVersion((v) => v + 1);
    },
    [canvasFaults]
  );

  const setNodeReplicaCount = useCallback(
    (nodeId: string, count: number) => {
      telemetryAudio.playClick(true);
      const clamped = Math.max(1, Math.min(64, Math.round(count)));
      for (const binding of replicaBindingsRef.current.values()) {
        if (binding.targetId === nodeId) {
          binding.setValue(Math.max(binding.min, Math.min(binding.max, clamped)));
          return;
        }
      }
      setCanvasReplicas((prev) => {
        const next = { ...prev, [nodeId]: clamped };
        setActiveCanvasOverrides(canvasFaults, next);
        return next;
      });
      setOverrideVersion((v) => v + 1);
    },
    [canvasFaults]
  );

  const setGlobalRps = useCallback((rps: number) => {
    const t = trafficBindingRef.current;
    if (t) {
      t.setValue(Math.max(t.min, Math.min(t.max, rps)));
    }
  }, []);

  const triggerTrafficSpike = useCallback((safeRps: number) => {
    telemetryAudio.playClick(true);
    const t = trafficBindingRef.current;
    if (!t) return;
    const cur = t.getValue();
    const spikeThreshold = Math.min(t.max * 0.9, Math.max(t.min + 1000, Math.round(safeRps * 1.45)));
    if (cur >= spikeThreshold) {
      // Restore nominal load (~65% of safe capacity)
      const nominal = Math.max(t.min, Math.min(t.max, Math.round(safeRps * 0.65)));
      t.setValue(nominal);
    } else {
      // Surge past safe capacity to induce real bottleneck pressure
      const surge = Math.min(t.max, Math.max(cur * 2, Math.round(safeRps * 1.95), Math.round(t.max * 0.65)));
      t.setValue(surge);
    }
  }, []);

  const resetAllOverrides = useCallback(() => {
    setCanvasFaults({});
    setCanvasReplicas({});
    setNodeOffsets({});
    setActiveCanvasOverrides({}, {});
    setSelectedNodeIdState(null);
    setOverrideVersion((v) => v + 1);
  }, []);

  const getFaultForNode = useCallback(
    (nodeId: string, openUiFaults: Record<string, FaultType>): FaultType => {
      return canvasFaults[nodeId] ?? openUiFaults[nodeId] ?? "none";
    },
    [canvasFaults]
  );

  const setLatestSimulation = useCallback((sim: SimulationResult) => {
    setLatestSimulationState(sim);
  }, []);

  const pushTelemetrySample = useCallback((sample: TelemetrySample) => {
    setHistory((prev) => {
      const last = prev[prev.length - 1];
      if (
        last &&
        last.p99Ms === sample.p99Ms &&
        last.errorRatePct === sample.errorRatePct &&
        last.rps === sample.rps &&
        sample.t - last.t < 450
      ) {
        return prev;
      }
      const next = [...prev, sample];
      return next.length > 48 ? next.slice(next.length - 48) : next;
    });
  }, []);

  const value = useMemo<FaultlineBridgeValue>(
    () => ({
      theme,
      setTheme,
      studio,
      setStudio,
      activeDock,
      setActiveDock,
      hasInteracted,
      markInteracted,
      selectedNodeId,
      setSelectedNodeId,
      canvasFaults,
      canvasReplicas,
      nodeColors,
      setNodeColor,
      nodeOffsets,
      setNodeOffset,
      hasCustomPositions,
      tidyUpLayout,
      isTidying,
      overrideVersion,
      setNodeFault,
      adjustNodeReplica,
      setNodeReplicaCount,
      setGlobalRps,
      triggerTrafficSpike,
      resetAllOverrides,
      registerTraffic,
      registerReplica,
      registerFault,
      getFaultForNode,
      onAutoHardenNode,
      onRunGauntlet,
      onQuickAutoHarden,
      onSubmitAiPrompt,
      onAddNodePatch,
      onOpenInspector,
      patchImpact,
      clearPatchImpact,
      importMeta,
      clearImportMeta,
      live,
      onOpenLive,
      isPatching,
      patchFlashIds,
      latestSimulation,
      setLatestSimulation,
      history,
      pushTelemetrySample,
    }),
    [
      theme,
      setTheme,
      studio,
      setStudio,
      activeDock,
      setActiveDock,
      hasInteracted,
      markInteracted,
      selectedNodeId,
      setSelectedNodeId,
      canvasFaults,
      canvasReplicas,
      nodeColors,
      setNodeColor,
      nodeOffsets,
      setNodeOffset,
      hasCustomPositions,
      tidyUpLayout,
      isTidying,
      overrideVersion,
      setNodeFault,
      adjustNodeReplica,
      setNodeReplicaCount,
      setGlobalRps,
      triggerTrafficSpike,
      resetAllOverrides,
      registerTraffic,
      registerReplica,
      registerFault,
      getFaultForNode,
      onAutoHardenNode,
      onRunGauntlet,
      onQuickAutoHarden,
      onSubmitAiPrompt,
      onAddNodePatch,
      onOpenInspector,
      patchImpact,
      clearPatchImpact,
      importMeta,
      clearImportMeta,
      live,
      onOpenLive,
      isPatching,
      patchFlashIds,
      latestSimulation,
      setLatestSimulation,
      history,
      pushTelemetrySample,
    ]
  );

  return (
    <FaultlineBridgeContext.Provider value={value}>
      {children}
    </FaultlineBridgeContext.Provider>
  );
}

export function useFaultlineBridge(): FaultlineBridgeValue {
  const ctx = useContext(FaultlineBridgeContext);
  if (!ctx) {
    throw new Error("useFaultlineBridge must be used within FaultlineProvider");
  }
  return ctx;
}
