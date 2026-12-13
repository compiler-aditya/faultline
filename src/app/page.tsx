"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { mergeStatements } from "@openuidev/lang-core";
import {
  BuiltinActionType,
  Renderer,
  type LibraryActionEvent,
} from "@openuidev/react-lang";
import { AlertCircle, X } from "lucide-react";
import { telemetryAudio } from "@/engine/audio";
import { runChaosGauntlet } from "@/engine/gauntlet";
import { simulateTopology } from "@/engine/physics";
import type { GauntletReport, NodeKind } from "@/engine/types";
import {
  getActiveCanvasOverrides,
  setActiveGraph,
  extractGraphFromParseResult,
} from "@/lib/openui/activeGraph";
import {
  FaultlineProvider,
  type ImportRepoMeta,
  type PatchImpactSummary,
  type ThemeMode,
} from "@/lib/openui/bridge";
import {
  buildAddNodePatch,
  buildDynamicHardenPatch,
} from "@/lib/openui/patchBuilder";
import {
  DEFAULT_STUDIO_CONFIG,
  getAccentTokens,
  getMoodTokens,
  type StudioConfig,
} from "@/lib/studioThemes";
import { validateOpenUIProgram } from "@/lib/openui/guard";
import { faultlineLibrary } from "@/lib/openui/library";
import { FAULTLINE_PRESETS } from "@/lib/openui/presets";
import { decodeShareHash, encodeShareHash } from "@/lib/openui/share";
import { ByokModal, type ByokConfig } from "@/components/ByokModal";
import { ExportModal } from "@/components/ExportModal";
import { GauntletOverlay } from "@/components/GauntletOverlay";
import { ImportModal } from "@/components/ImportModal";
import { InspectorDrawer } from "@/components/InspectorDrawer";
import { TopBar } from "@/components/TopBar";

interface HistoryEntry {
  program: string;
  presetId: string;
}

export default function FaultlinePage() {
  const defaultPreset = FAULTLINE_PRESETS[0];

  const [program, setProgram] = useState<string>(defaultPreset.program);
  const [previousProgram, setPreviousProgram] = useState<string | null>(null);
  const [lastPatch, setLastPatch] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [activePresetId, setActivePresetId] = useState<string>(defaultPreset.id);

  const [initialState, setInitialState] = useState<Record<string, unknown> | undefined>(
    undefined
  );
  const [liveState, setLiveState] = useState<Record<string, unknown>>({});
  const [rendererKey, setRendererKey] = useState(0);

  const [studio, setStudio] = useState<StudioConfig>(DEFAULT_STUDIO_CONFIG);
  const moodTokens = getMoodTokens(studio.mood);
  const accentTokens = getAccentTokens(studio.accent);
  const theme: ThemeMode = moodTokens.isDark ? "graphite" : "ceramic";
  const setTheme = useCallback(
    (next: ThemeMode) => {
      setStudio((prev) => ({
        ...prev,
        mood: next === "graphite" ? "midnight" : "light",
      }));
    },
    []
  );

  // Hydrate studio theme preferences safely on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("faultline-studio-v2");
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<StudioConfig>;
        setStudio((prev) => ({ ...prev, ...parsed }));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem("faultline-studio-v2", JSON.stringify(studio));
    } catch {
      // Ignore storage errors
    }
  }, [studio]);
  const [sfxEnabled, setSfxEnabled] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showByok, setShowByok] = useState(false);
  const [exportState, setExportState] = useState<{
    open: boolean;
    tab: "scorecard" | "terraform" | "compose" | "adr" | "channels";
  }>({ open: false, tab: "scorecard" });

  const [gauntletReport, setGauntletReport] = useState<GauntletReport | null>(null);
  const [patchImpact, setPatchImpact] = useState<PatchImpactSummary | null>(null);
  const [importMeta, setImportMeta] = useState<ImportRepoMeta | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [patchFlashIds, setPatchFlashIds] = useState<string[]>([]);
  const [shareCopied, setShareCopied] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [providerLabel, setProviderLabel] = useState("Gateway · Gemini 3.7 Flash");

  const [byok, setByok] = useState<ByokConfig>({
    provider: "auto",
    thesysKey: "",
    nebiusKey: "",
    openaiKey: "",
  });

  // Synchronously parse & update activeGraph BEFORE Renderer evaluates @Functions
  const parsedSnapshot = useMemo(() => {
    const check = validateOpenUIProgram(program);
    const graph = extractGraphFromParseResult(check.parseResult, liveState);
    if (graph) {
      setActiveGraph(graph);
    }
    return { check, graph };
  }, [program, liveState]);

  useEffect(() => {
    setParseErrors(parsedSnapshot.check.errors);
  }, [parsedSnapshot.check.errors]);

  // Hydrate from stateless #arch= share hash on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash;
    if (!hash || !hash.includes("arch=")) return;
    const decoded = decodeShareHash(hash);
    if (decoded) {
      const check = validateOpenUIProgram(decoded.program);
      if (check.valid) {
        setProgram(decoded.program);
        setActivePresetId("custom");
        setInitialState(decoded.state);
        setLiveState(decoded.state);
        setRendererKey((k) => k + 1);
      }
    }
  }, []);

  const currentRps = useMemo(() => {
    if (typeof liveState.$rps === "number") return liveState.$rps;
    for (const [k, v] of Object.entries(liveState)) {
      if (k.toLowerCase().includes("rps") && typeof v === "number") return v;
    }
    return 14000;
  }, [liveState]);

  const commitNewProgram = useCallback(
    (
      nextProgram: string,
      opts: {
        presetId?: string;
        patchText?: string | null;
        preserveState?: boolean;
      } = {}
    ) => {
      const oldGraph = parsedSnapshot.graph;
      const nextCheck = validateOpenUIProgram(nextProgram);
      const nextGraph = extractGraphFromParseResult(
        nextCheck.parseResult,
        opts.preserveState ? liveState : {}
      );

      if (oldGraph && nextGraph) {
        const oldIds = new Set(oldGraph.nodes.map((n) => n.id));
        const newIds = nextGraph.nodes
          .filter((n) => !oldIds.has(n.id))
          .map((n) => n.id);
        setPatchFlashIds(
          newIds.length > 0 ? newIds : nextGraph.nodes.map((n) => n.id)
        );
      }

      setUndoStack((s) => [...s.slice(-14), { program, presetId: activePresetId }]);
      setPreviousProgram(program);
      setLastPatch(opts.patchText ?? null);
      setProgram(nextProgram);
      if (opts.presetId) setActivePresetId(opts.presetId);

      if (!opts.preserveState) {
        setInitialState(undefined);
        setLiveState({});
        setRendererKey((k) => k + 1);
      }
    },
    [program, activePresetId, liveState, parsedSnapshot.graph]
  );

  const handleSelectPreset = useCallback(
    (id: string) => {
      const found = FAULTLINE_PRESETS.find((p) => p.id === id);
      if (!found) return;
      setBannerError(null);
      setImportMeta(null);
      setPatchImpact(null);
      telemetryAudio.playClick(true);
      commitNewProgram(found.program, { presetId: found.id, preserveState: false });
    },
    [commitNewProgram]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const prev = stack[stack.length - 1];
      setProgram(prev.program);
      setActivePresetId(prev.presetId);
      setPreviousProgram(null);
      setLastPatch(null);
      setInitialState(undefined);
      setLiveState({});
      setRendererKey((k) => k + 1);
      return stack.slice(0, -1);
    });
  }, []);

  const computePatchImpact = useCallback(
    (oldProg: string, nextProg: string, label: string) => {
      const oldCheck = validateOpenUIProgram(oldProg);
      const nextCheck = validateOpenUIProgram(nextProg);
      const oldGraph = extractGraphFromParseResult(oldCheck.parseResult, liveState);
      const nextGraph = extractGraphFromParseResult(nextCheck.parseResult, liveState);
      if (!oldGraph || !nextGraph) return;
      const overrides = getActiveCanvasOverrides();
      const before = simulateTopology(oldGraph, {
        rps: currentRps,
        faults: overrides.faults,
        replicaOverrides: overrides.replicas,
      });
      const after = simulateTopology(nextGraph, {
        rps: currentRps,
        faults: overrides.faults,
        replicaOverrides: overrides.replicas,
      });
      setPatchImpact({
        beforeP99: before.p99Ms,
        afterP99: after.p99Ms,
        beforeErr: before.errorRatePct,
        afterErr: after.errorRatePct,
        label,
      });
    },
    [liveState, currentRps]
  );

  const handleInstantAutoHarden = useCallback(() => {
    // On custom/imported architectures, synthesize a bottleneck-specific OpenUI patch
    if (activePresetId === "custom" && parsedSnapshot.graph) {
      const overrides = getActiveCanvasOverrides();
      const currentSim = simulateTopology(parsedSnapshot.graph, {
        rps: currentRps,
        faults: overrides.faults,
        replicaOverrides: overrides.replicas,
      });
      const dyn = buildDynamicHardenPatch(program, parsedSnapshot.graph, currentSim);
      if (dyn) {
        const merged = mergeStatements(program, dyn.patch);
        const check = validateOpenUIProgram(merged);
        if (check.valid) {
          telemetryAudio.playPatchHeal();
          computePatchImpact(program, merged, dyn.label);
          commitNewProgram(merged, {
            presetId: activePresetId,
            patchText: dyn.patch,
            preserveState: true,
          });
          return;
        }
      }
    }

    const preset =
      FAULTLINE_PRESETS.find((p) => p.id === activePresetId) ?? FAULTLINE_PRESETS[0];
    const merged = mergeStatements(program, preset.hardenPatch);
    const check = validateOpenUIProgram(merged);
    if (check.valid) {
      telemetryAudio.playPatchHeal();
      computePatchImpact(program, merged, "Auto-Harden Patch");
      commitNewProgram(merged, {
        presetId: activePresetId,
        patchText: preset.hardenPatch,
        preserveState: true,
      });
    }
  }, [
    activePresetId,
    parsedSnapshot.graph,
    currentRps,
    program,
    commitNewProgram,
    computePatchImpact,
  ]);

  const handleAddNodePatch = useCallback(
    (
      kind: NodeKind,
      label: string,
      category: "service" | "data",
      attachFromId: string
    ) => {
      const patch = buildAddNodePatch(program, {
        kind,
        label,
        category,
        attachFromId,
      });
      if (!patch) return;
      const merged = mergeStatements(program, patch);
      const check = validateOpenUIProgram(merged);
      if (!check.valid) {
        setBannerError(`AST Guard rejected add-node patch: ${check.errors.join("; ")}`);
        return;
      }
      telemetryAudio.playPatchHeal();
      computePatchImpact(program, merged, `+ ${label}`);
      commitNewProgram(merged, {
        presetId: activePresetId,
        patchText: patch,
        preserveState: true,
      });
    },
    [program, activePresetId, commitNewProgram, computePatchImpact]
  );

  const handleApplyDirectOpenUI = useCallback(
    (nextSource: string): string | null => {
      const check = validateOpenUIProgram(nextSource);
      if (!check.valid) {
        return check.errors.join("; ");
      }
      telemetryAudio.playPatchHeal();
      computePatchImpact(program, nextSource, "Live OpenUI Edit");
      commitNewProgram(nextSource, {
        presetId: activePresetId,
        patchText: nextSource,
        preserveState: true,
      });
      return null;
    },
    [program, activePresetId, commitNewProgram, computePatchImpact]
  );

  const handleArchitectPrompt = useCallback(
    async (promptText: string, mode: "create" | "patch") => {
      setIsGenerating(true);
      setBannerError(null);
      try {
        const res = await fetch("/api/architect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: promptText,
            mode,
            currentProgram: mode === "patch" ? program : undefined,
            currentState: mode === "patch" ? liveState : undefined,
            provider: byok.provider,
            byok:
              byok.thesysKey || byok.nebiusKey || byok.openaiKey
                ? {
                    thesysKey: byok.thesysKey,
                    nebiusKey: byok.nebiusKey,
                    openaiKey: byok.openaiKey,
                  }
                : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          // Graceful fallback if patch fails & we're on a preset
          if (mode === "patch" && activePresetId !== "custom") {
            setBannerError(
              `${data.error ?? "Live AI unavailable"} — Applied instant deterministic Auto-Harden patch instead.`
            );
            handleInstantAutoHarden();
            return;
          }
          setBannerError(data.error ?? "Failed to generate OpenUI Lang program.");
          return;
        }

        const code = String(data.code ?? "");
        const nextProgram =
          mode === "patch" ? mergeStatements(program, code) : code;
        const check = validateOpenUIProgram(nextProgram);
        if (!check.valid) {
          setBannerError(`AST Guard rejected output: ${check.errors.join("; ")}`);
          return;
        }

        if (data.provider && data.model) {
          const shortModel = String(data.model).split("/").pop();
          setProviderLabel(`${data.provider === "Nebius Token Factory" ? "Nebius" : "Gateway"} · ${shortModel}`);
        }

        telemetryAudio.playPatchHeal();
        if (mode === "patch") {
          computePatchImpact(program, nextProgram, "AI Live Patch");
        } else {
          setPatchImpact(null);
        }
        commitNewProgram(nextProgram, {
          presetId: mode === "create" ? "custom" : activePresetId,
          patchText: mode === "patch" ? code : null,
          preserveState: mode === "patch",
        });
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : "Network error");
      } finally {
        setIsGenerating(false);
      }
    },
    [program, liveState, byok, activePresetId, commitNewProgram, handleInstantAutoHarden, computePatchImpact]
  );

  const handleAutoHardenNode = useCallback(
    (nodeId: string, label: string) => {
      void handleArchitectPrompt(
        `Harden bottleneck node "${label}" (id: ${nodeId}) with caching, read replicas, async queue, or circuit breakers while keeping existing $variables.`,
        "patch"
      );
    },
    [handleArchitectPrompt]
  );

  const handleRunGauntlet = useCallback(() => {
    const graph = parsedSnapshot.graph;
    if (!graph) return;
    telemetryAudio.playClick(true);
    const { replicas } = getActiveCanvasOverrides();
    const report = runChaosGauntlet(graph, currentRps, replicas);
    setGauntletReport(report);
  }, [parsedSnapshot.graph, currentRps]);

  const handleCopyShare = useCallback(async () => {
    const hash = encodeShareHash(program, liveState);
    const url = `${window.location.origin}${window.location.pathname}#${hash}`;
    window.history.replaceState(null, "", `#${hash}`);
    await navigator.clipboard.writeText(url);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2000);
  }, [program, liveState]);

  const handleAction = useCallback(
    (event: LibraryActionEvent<typeof faultlineLibrary>) => {
      if (event.type === BuiltinActionType.ContinueConversation) {
        void handleArchitectPrompt(event.humanFriendlyMessage, "patch");
        return;
      }
      if (event.type === BuiltinActionType.OpenUrl && event.params?.url) {
        window.open(String(event.params.url), "_blank", "noopener,noreferrer");
        return;
      }
      if (event.type === "RunGauntlet") {
        handleRunGauntlet();
        return;
      }
      if (event.type === "ExportArtifact") {
        const fmt = event.params.format;
        setExportState({ open: true, tab: fmt });
        return;
      }
      if (event.type === "PreviewChannelCard") {
        setExportState({ open: true, tab: "channels" });
        return;
      }
      if (event.type === "CopyShareLink") {
        void handleCopyShare();
      }
    },
    [handleArchitectPrompt, handleRunGauntlet, handleCopyShare]
  );

  // Global keyboard shortcuts: I (Inspector), Cmd/Ctrl+Z (Undo), Esc (close modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");

      if (e.key === "Escape") {
        setShowImport(false);
        setShowByok(false);
        setExportState((s) => ({ ...s, open: false }));
        setGauntletReport(null);
        return;
      }

      if (!inInput && (e.key === "i" || e.key === "I") && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setShowInspector((s) => !s);
      }

      if (!inInput && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo]);

  const toggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabled(next);
    telemetryAudio.setEnabled(next);
  };

  return (
    <div
      style={
        {
          "--studio-accent": accentTokens.hex,
          "--studio-accent-glow": accentTokens.glowRgba,
        } as React.CSSProperties
      }
      className={`relative h-screen w-screen overflow-hidden ${moodTokens.rootBgClass}`}
    >
      <TopBar
        activePresetId={activePresetId}
        onSelectPreset={handleSelectPreset}
        onOpenImport={() => setShowImport(true)}
        onRunGauntlet={handleRunGauntlet}
        onOpenExport={() => setExportState({ open: true, tab: "scorecard" })}
        onCopyShare={() => void handleCopyShare()}
        shareCopied={shareCopied}
        showInspector={showInspector}
        onToggleInspector={() => setShowInspector((s) => !s)}
        canUndo={undoStack.length > 0}
        onUndo={handleUndo}
        studio={studio}
        onChangeStudio={setStudio}
        sfxEnabled={sfxEnabled}
        onToggleSfx={toggleSfx}
        providerLabel={providerLabel}
        onOpenByok={() => setShowByok(true)}
      />

      {bannerError && (
        <div className="fixed top-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-amber-500/40 bg-amber-950/90 px-4 py-2 font-mono text-xs text-amber-100 shadow-xl backdrop-blur-lg">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>{bannerError}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="rounded-full p-1 hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Full-Bleed Architectural Studio Stage driven 100% by OpenUI <Renderer> */}
      <main className="h-full w-full overflow-hidden">
        <FaultlineProvider
          theme={theme}
          setTheme={setTheme}
          studio={studio}
          setStudio={setStudio}
          isPatching={isGenerating}
          patchFlashIds={patchFlashIds}
          onAutoHardenNode={handleAutoHardenNode}
          onRunGauntlet={handleRunGauntlet}
          onQuickAutoHarden={handleInstantAutoHarden}
          onSubmitAiPrompt={(p, mode) => void handleArchitectPrompt(p, mode)}
          onAddNodePatch={handleAddNodePatch}
          onOpenInspector={() => setShowInspector(true)}
          patchImpact={patchImpact}
          clearPatchImpact={() => setPatchImpact(null)}
          importMeta={importMeta}
          clearImportMeta={() => setImportMeta(null)}
        >
          <Renderer.Root
            key={rendererKey}
            library={faultlineLibrary}
            response={program}
            isStreaming={isGenerating}
            initialState={initialState}
            onStateUpdate={setLiveState}
            onAction={handleAction}
            onError={(errs) => {
              const fatal = errs
                .filter((e) => e.severity !== "warning")
                .map((e) => `${e.code}: ${e.message}`);
              if (fatal.length > 0) setParseErrors(fatal);
            }}
          >
            <Renderer.Content className="h-full w-full" />
          </Renderer.Root>
        </FaultlineProvider>
      </main>

      {showInspector && (
        <InspectorDrawer
          program={program}
          previousProgram={previousProgram}
          lastPatch={lastPatch}
          liveState={liveState}
          parseErrors={parseErrors}
          studio={studio}
          onApplySource={handleApplyDirectOpenUI}
          onClose={() => setShowInspector(false)}
        />
      )}

      {showImport && (
        <ImportModal
          studio={studio}
          onImported={(data) => {
            telemetryAudio.playPatchHeal();
            setPatchImpact(null);
            if (data.filesScanned && data.evidence) {
              setImportMeta({
                repo: data.repo,
                filesScanned: data.filesScanned,
                evidence: data.evidence,
                baselineRps: data.baselineRps ?? 2000,
                maxSafeRps: data.maxSafeRps ?? 6000,
              });
            } else {
              setImportMeta(null);
            }
            commitNewProgram(data.program, {
              presetId: "custom",
              preserveState: false,
            });
          }}
          onClose={() => setShowImport(false)}
        />
      )}

      {exportState.open && parsedSnapshot.graph && (
        <ExportModal
          graph={parsedSnapshot.graph}
          rps={currentRps}
          replicaOverrides={getActiveCanvasOverrides().replicas}
          studio={studio}
          initialTab={exportState.tab}
          onClose={() => setExportState((s) => ({ ...s, open: false }))}
        />
      )}

      {gauntletReport && (
        <GauntletOverlay
          report={gauntletReport}
          studio={studio}
          onClose={() => setGauntletReport(null)}
          onOpenScorecard={() => setExportState({ open: true, tab: "scorecard" })}
          onAutoHarden={handleInstantAutoHarden}
        />
      )}

      {showByok && (
        <ByokModal
          config={byok}
          studio={studio}
          onSave={(next) => {
            setByok(next);
            setProviderLabel(
              next.provider === "nebius"
                ? "Nebius · DeepSeek V4.1 Flash"
                : "Gateway · Gemini 3.7 Flash"
            );
          }}
          onClose={() => setShowByok(false)}
        />
      )}
    </div>
  );
}
