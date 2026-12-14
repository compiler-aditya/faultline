"use client";

import React, { useState } from "react";
import {
  Check,
  ChevronDown,
  Code2,
  Download,
  FolderGit2,
  KeyRound,
  MoreHorizontal,
  Palette,
  Share2,
  Sparkles,
  Trash2,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { FAULTLINE_PRESETS } from "@/lib/openui/presets";
import type { SavedSystem } from "@/lib/savedSystems";
import {
  getAccentTokens,
  getMoodTokens,
  STUDIO_ACCENTS,
  STUDIO_MOODS,
  type AccentId,
  type CardStyle,
  type StudioConfig,
  type StudioMood,
} from "@/lib/studioThemes";

function GitHubLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11.1 11.1 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

export function TopBar({
  activePresetId,
  onSelectPreset,
  savedSystems,
  activeSystemId,
  onSelectSystem,
  onDeleteSystem,
  onOpenImport,
  onRunGauntlet,
  onOpenExport,
  onCopyShare,
  shareCopied,
  showInspector,
  onToggleInspector,
  canUndo,
  onUndo,
  studio,
  onChangeStudio,
  sfxEnabled,
  onToggleSfx,
  providerLabel,
  onOpenByok,
}: {
  activePresetId: string;
  onSelectPreset: (id: string) => void;
  savedSystems: SavedSystem[];
  activeSystemId: string | null;
  onSelectSystem: (id: string) => void;
  onDeleteSystem: (id: string) => void;
  onOpenImport: () => void;
  onRunGauntlet: () => void;
  onOpenExport: () => void;
  onCopyShare: () => void;
  shareCopied: boolean;
  showInspector: boolean;
  onToggleInspector: () => void;
  canUndo: boolean;
  onUndo: () => void;
  studio: StudioConfig;
  onChangeStudio: React.Dispatch<React.SetStateAction<StudioConfig>>;
  sfxEnabled: boolean;
  onToggleSfx: () => void;
  providerLabel: string;
  onOpenByok: () => void;
}) {
  const [openMenu, setOpenMenu] = useState<"scenarios" | "style" | "more" | null>(
    null
  );

  const mood = getMoodTokens(studio.mood);
  const accent = getAccentTokens(studio.accent);

  const activePreset = FAULTLINE_PRESETS.find((p) => p.id === activePresetId);
  const activeSystem = savedSystems.find((sys) => sys.id === activeSystemId);
  const currentTitle =
    activeSystem?.name ??
    activePreset?.name ??
    (activePresetId === "custom" ? "Shared system" : FAULTLINE_PRESETS[0].name);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const toggleMenu = (name: "scenarios" | "style" | "more") => {
    setOpenMenu((prev) => (prev === name ? null : name));
  };

  return (
    <>
      {/* Transparent backdrop to dismiss any open header popover */}
      {openMenu && (
        <div
          className="fixed inset-0 z-20"
          onClick={() => setOpenMenu(null)}
          aria-hidden="true"
        />
      )}

      <header className="pointer-events-none absolute inset-x-4 top-4 z-30 flex items-start justify-between gap-3">
        {/* Top-Left Island: Brand + Scenario Switcher */}
        <div className="pointer-events-auto relative">
          <div
            className={`flex items-center gap-2 rounded-2xl border px-2.5 py-1.5 transition-all ${mood.islandCls}`}
          >
            <div className="flex items-center gap-2 pr-0.5">
              <span
                style={{ backgroundColor: accent.hex }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl font-mono text-[11px] font-extrabold text-white shadow-sm"
              >
                FL
              </span>
              <span className="text-[14px] font-extrabold tracking-tight">
                FAULTLINE
              </span>
            </div>

            <div className={`h-5 w-px ${mood.isDark ? "bg-white/12" : "bg-slate-200"}`} />

            <button
              type="button"
              onClick={() => toggleMenu("scenarios")}
              className={`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[13px] font-semibold transition ${mood.pillHoverCls}`}
            >
              <span className="max-w-[150px] truncate">{currentTitle}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  openMenu === "scenarios" ? "rotate-180" : ""
                } ${mood.mutedTextCls}`}
              />
            </button>

            <div className={`h-5 w-px ${mood.isDark ? "bg-white/12" : "bg-slate-200"}`} />

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onOpenImport();
              }}
              aria-label="Import from GitHub Repo"
              title="Import architecture from GitHub repository"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition ${mood.pillHoverCls}`}
            >
              <GitHubLogo className="h-4.5 w-4.5 shrink-0" />
            </button>
          </div>

          {/* Scenario Switcher Popover */}
          {openMenu === "scenarios" && (
            <div
              className={`absolute top-full left-0 mt-2.5 w-[356px] rounded-2xl border p-2.5 ${mood.popoverCls}`}
            >
              <div className={`px-2.5 pb-2 text-[11px] font-semibold tracking-wider uppercase ${mood.mutedTextCls}`}>
                Your systems
              </div>
              {savedSystems.length === 0 ? (
                <p className={`px-2.5 pb-2 text-[12px] ${mood.mutedTextCls}`}>
                  Nothing saved yet. Import a GitHub repo and it stays here until you delete it.
                </p>
              ) : (
                <div className="mb-1 flex max-h-[220px] flex-col gap-1 overflow-y-auto">
                  {savedSystems.map((sys) => {
                    const selected = sys.id === activeSystemId;
                    const confirming = confirmDeleteId === sys.id;
                    return (
                      <div
                        key={sys.id}
                        style={
                          selected
                            ? {
                                borderColor: accent.hex,
                                backgroundColor: accent.glowRgba,
                              }
                            : undefined
                        }
                        className={`flex items-center gap-1 rounded-xl border border-transparent pr-1.5 transition ${
                          selected ? "" : mood.pillHoverCls
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSystem(sys.id);
                            setConfirmDeleteId(null);
                            setOpenMenu(null);
                          }}
                          className="min-w-0 flex-1 px-3 py-2 text-left"
                        >
                          <div className="truncate text-[13px] font-bold">{sys.name}</div>
                          <div className={`truncate text-[11px] ${mood.mutedTextCls}`}>
                            {sys.source === "github"
                              ? "GitHub repo"
                              : sys.source === "paste"
                                ? "Pasted config"
                                : "Designed with AI"}
                            {" · saved "}
                            {new Date(sys.updatedAt).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                            })}
                          </div>
                        </button>
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteSystem(sys.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-bold text-white transition hover:bg-red-500"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${mood.pillHoverCls}`}
                            >
                              Keep
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(sys.id)}
                            aria-label={`Delete ${sys.name}`}
                            title="Delete this saved system"
                            className={`rounded-lg p-1.5 transition ${mood.pillHoverCls} ${mood.mutedTextCls}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <div className={`mt-1 border-t px-2.5 pt-2.5 pb-2 text-[11px] font-semibold tracking-wider uppercase ${mood.subtleBorderCls} ${mood.mutedTextCls}`}>
                Example systems
              </div>
              <div className="flex flex-col gap-1">
                {FAULTLINE_PRESETS.map((preset) => {
                  const selected = !activeSystemId && preset.id === activePresetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onSelectPreset(preset.id);
                        setOpenMenu(null);
                      }}
                      style={
                        selected
                          ? {
                              borderColor: accent.hex,
                              backgroundColor: accent.glowRgba,
                            }
                          : undefined
                      }
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border border-transparent px-3 py-2 text-left transition ${
                        selected ? "" : mood.pillHoverCls
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold">{preset.name}</div>
                        <div className={`truncate text-[11px] ${mood.mutedTextCls}`}>
                          {preset.badge}
                        </div>
                      </div>
                      {selected && (
                        <Check
                          className="h-4 w-4 shrink-0"
                          style={{ color: accent.hex }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className={`mt-2 border-t pt-2 ${mood.subtleBorderCls}`}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenImport();
                  }}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-semibold transition ${mood.innerSurfaceCls} ${mood.pillHoverCls}`}
                >
                  <FolderGit2 className="h-4 w-4" style={{ color: accent.hex }} />
                  Import from GitHub Repo
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Top-Right Island: Creative Style Studio + Gauntlet + More Tools */}
        <div className="pointer-events-auto relative">
          <div
            className={`flex items-center gap-1 rounded-2xl border px-2 py-1.5 transition-all ${mood.islandCls}`}
          >
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onToggleInspector();
              }}
              style={
                showInspector
                  ? {
                      backgroundColor: accent.glowRgba,
                      color: accent.hex,
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] font-semibold transition ${
                showInspector ? "" : mood.pillHoverCls
              }`}
              title="Inspect & live-edit OpenUI Lang 1.0 AST (I)"
            >
              <Code2 className="h-4 w-4" style={{ color: accent.hex }} />
              <span className="hidden sm:inline">OpenUI</span>
            </button>

            <button
              type="button"
              onClick={() => toggleMenu("style")}
              className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-[13px] font-semibold transition ${mood.pillHoverCls}`}
              title="Customize canvas mood, accent color & card finish"
            >
              <Palette className="h-4 w-4" style={{ color: accent.hex }} />
              <span>Style</span>
              <span
                style={{ backgroundColor: accent.hex }}
                className="h-2.5 w-2.5 rounded-full ring-2 ring-white/50"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onRunGauntlet();
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-semibold transition ${mood.pillHoverCls}`}
              title="Run 5-stage stress test & earn an architecture grade"
            >
              <Trophy className="h-4 w-4 text-amber-500" />
              <span className="hidden sm:inline">Gauntlet</span>
            </button>

            <button
              type="button"
              onClick={() => toggleMenu("more")}
              className={`inline-flex items-center justify-center rounded-xl p-2 transition ${mood.pillHoverCls}`}
              aria-label="More workspace tools"
              title="Export, Share & Settings"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>

          {/* Creative Style Studio Popover */}
          {openMenu === "style" && (
            <div
              className={`absolute top-full right-0 mt-2.5 w-[356px] rounded-2xl border p-4 ${mood.popoverCls}`}
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" style={{ color: accent.hex }} />
                  <span className="text-[14px] font-bold">Studio Theme & Colors</span>
                </div>
                <span className={`text-[11px] font-medium ${mood.mutedTextCls}`}>
                  Live preview
                </span>
              </div>

              {/* Mood Picker (2x2 Grid) */}
              <div className={`mb-2 text-[11px] font-semibold tracking-wider uppercase ${mood.mutedTextCls}`}>
                Canvas Mood
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(STUDIO_MOODS) as StudioMood[]).map((moodKey) => {
                  const m = STUDIO_MOODS[moodKey];
                  const active = studio.mood === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onChangeStudio((prev) => ({ ...prev, mood: m.id }))
                      }
                      style={
                        active
                          ? {
                              borderColor: accent.hex,
                              boxShadow: `0 0 0 2px ${accent.glowRgba}`,
                            }
                          : undefined
                      }
                      className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                        active ? "" : mood.innerSurfaceCls
                      }`}
                    >
                      <span
                        style={{
                          backgroundColor: m.swatchHex,
                          borderColor: m.swatchRingHex,
                        }}
                        className="h-7 w-7 shrink-0 rounded-lg border-2 shadow-inner"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-[12px] font-bold">{m.name}</div>
                        <div className={`truncate text-[10px] ${mood.mutedTextCls}`}>
                          {m.tagline}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Accent Swatches */}
              <div className={`mt-4 mb-2 text-[11px] font-semibold tracking-wider uppercase ${mood.mutedTextCls}`}>
                Accent Color · {accent.name}
              </div>
              <div className="flex items-center justify-between gap-2">
                {(Object.keys(STUDIO_ACCENTS) as AccentId[]).map((accKey) => {
                  const a = STUDIO_ACCENTS[accKey];
                  const active = studio.accent === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() =>
                        onChangeStudio((prev) => ({ ...prev, accent: a.id }))
                      }
                      title={a.name}
                      aria-label={`Select accent color ${a.name}`}
                      style={{ backgroundColor: a.hex }}
                      className={`flex h-9 w-9 items-center justify-center rounded-full transition-transform hover:scale-105 ${
                        active ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-slate-900/40" : ""
                      }`}
                    >
                      {active && <Check className="h-4 w-4 text-white" />}
                    </button>
                  );
                })}
              </div>

              {/* Card Style */}
              <div className={`mt-4 mb-2 text-[11px] font-semibold tracking-wider uppercase ${mood.mutedTextCls}`}>
                Card Finish
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "elevated", label: "Soft Elevated", desc: "Clean solid depth" },
                    { id: "glass", label: "Glass Prism", desc: "Frosted translucent" },
                  ] as { id: CardStyle; label: string; desc: string }[]
                ).map((cs) => {
                  const active = studio.cardStyle === cs.id;
                  return (
                    <button
                      key={cs.id}
                      type="button"
                      onClick={() =>
                        onChangeStudio((prev) => ({ ...prev, cardStyle: cs.id }))
                      }
                      style={
                        active
                          ? {
                              borderColor: accent.hex,
                              backgroundColor: accent.glowRgba,
                            }
                          : undefined
                      }
                      className={`rounded-xl border px-3 py-2 text-left transition ${
                        active ? "" : mood.innerSurfaceCls
                      }`}
                    >
                      <div className="text-[12px] font-bold">{cs.label}</div>
                      <div className={`text-[10px] ${mood.mutedTextCls}`}>{cs.desc}</div>
                    </button>
                  );
                })}
              </div>

              {/* Canvas Display Toggles */}
              <div className={`mt-4 mb-2 text-[11px] font-semibold tracking-wider uppercase ${mood.mutedTextCls}`}>
                Canvas Display
              </div>
              <div className="space-y-1.5">
                {(
                  [
                    { key: "compactCards", label: "Compact Cards" },
                    { key: "showEdgePills", label: "Edge Throughput Pills" },
                    { key: "animateTraffic", label: "Animated Traffic Pulses" },
                  ] as const
                ).map((item) => {
                  const enabled = studio[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        onChangeStudio((prev) => ({
                          ...prev,
                          [item.key]: !prev[item.key],
                        }))
                      }
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-[12px] font-semibold transition ${mood.innerSurfaceCls} ${mood.pillHoverCls}`}
                    >
                      <span>{item.label}</span>
                      <span
                        style={enabled ? { backgroundColor: accent.hex } : undefined}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          enabled
                            ? ""
                            : mood.isDark
                            ? "bg-white/15"
                            : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                            enabled ? "translate-x-4.5" : "translate-x-0.5"
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* More Tools Popover */}
          {openMenu === "more" && (
            <div
              className={`absolute top-full right-0 mt-2.5 w-[256px] rounded-2xl border p-2 ${mood.popoverCls}`}
            >
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenExport();
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${mood.pillHoverCls}`}
              >
                <Download className="h-4 w-4 text-emerald-500" />
                Export & Scorecard
              </button>

              <button
                type="button"
                onClick={() => {
                  onCopyShare();
                  setOpenMenu(null);
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${mood.pillHoverCls}`}
              >
                <Share2 className="h-4 w-4 text-sky-500" />
                {shareCopied ? "Share Link Copied!" : "Copy Share Link"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onToggleInspector();
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] font-semibold transition ${mood.pillHoverCls}`}
              >
                <span className="flex items-center gap-2.5">
                  <Code2 className="h-4 w-4" style={{ color: accent.hex }} />
                  OpenUI AST Inspector
                </span>
                {showInspector && <Check className="h-4 w-4" style={{ color: accent.hex }} />}
              </button>

              {canUndo && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onUndo();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${mood.pillHoverCls}`}
                >
                  <Undo2 className="h-4 w-4" />
                  Undo Last Change
                </button>
              )}

              <div className={`my-1.5 border-t ${mood.subtleBorderCls}`} />

              <button
                type="button"
                onClick={onToggleSfx}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] font-semibold transition ${mood.pillHoverCls}`}
              >
                <span className="flex items-center gap-2.5">
                  {sfxEnabled ? (
                    <Volume2 className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <VolumeX className={`h-4 w-4 ${mood.mutedTextCls}`} />
                  )}
                  Sound Effects
                </span>
                <span className={`text-[11px] font-bold ${sfxEnabled ? "text-emerald-500" : mood.mutedTextCls}`}>
                  {sfxEnabled ? "ON" : "OFF"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenByok();
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-semibold transition ${mood.pillHoverCls}`}
              >
                <KeyRound className="h-4 w-4 shrink-0" style={{ color: accent.hex }} />
                <span className="truncate">{providerLabel}</span>
              </button>
            </div>
          )}
        </div>
      </header>
    </>
  );
}
