"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Code2, Copy, Play, Sparkles, X } from "lucide-react";
import { computeLineDiff } from "@/lib/openui/guard";
import { getAccentTokens, getMoodTokens, type StudioConfig } from "@/lib/studioThemes";

export function InspectorDrawer({
  program,
  previousProgram,
  lastPatch,
  liveState,
  parseErrors,
  studio,
  onApplySource,
  onClose,
}: {
  program: string;
  previousProgram: string | null;
  lastPatch: string | null;
  liveState: Record<string, unknown>;
  parseErrors: string[];
  studio: StudioConfig;
  onApplySource: (nextProgram: string) => string | null;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"source" | "diff" | "state">(
    lastPatch ? "diff" : "source"
  );
  const [draft, setDraft] = useState(program);
  const [editError, setEditError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const mood = getMoodTokens(studio.mood);
  const accent = getAccentTokens(studio.accent);

  useEffect(() => {
    setDraft(program);
    setEditError(null);
  }, [program]);

  useEffect(() => {
    if (lastPatch) setTab("diff");
  }, [lastPatch]);

  const diffLines = useMemo(() => {
    if (!previousProgram) return [];
    return computeLineDiff(previousProgram, program);
  }, [previousProgram, program]);

  const isDirty = draft.trim() !== program.trim();

  const copySource = async () => {
    await navigator.clipboard.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleApply = () => {
    const err = onApplySource(draft);
    setEditError(err);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`fixed inset-x-4 bottom-20 z-40 mx-auto flex h-[390px] max-w-5xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${mood.popoverCls}`}
    >
      {/* Header */}
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 ${mood.subtleBorderCls}`}>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4" style={{ color: accent.hex }} />
            <span className="text-[14px] font-bold">OpenUI Live Workbench</span>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              parseErrors.length === 0
                ? "bg-emerald-500/15 text-emerald-500"
                : "bg-red-500/15 text-red-500"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {parseErrors.length === 0
              ? "0 AST Errors"
              : `${parseErrors.length} AST Errors`}
          </span>

          <div className={`flex rounded-xl border p-0.5 text-[11px] font-bold ${mood.innerSurfaceCls}`}>
            {(["source", "diff", "state"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                style={
                  tab === t
                    ? { backgroundColor: accent.hex, color: "#FFFFFF" }
                    : undefined
                }
                className="rounded-lg px-2.5 py-1 transition"
              >
                {t === "diff"
                  ? "mergeStatements() Diff"
                  : t === "state"
                  ? "$State & Architecture"
                  : "Editable Source"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {tab === "source" && isDirty && (
            <button
              type="button"
              onClick={handleApply}
              style={{ backgroundColor: accent.hex }}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-bold text-white shadow-sm transition hover:opacity-95"
            >
              <Play className="h-3.5 w-3.5" />
              Apply Live AST
            </button>
          )}
          <button
            type="button"
            onClick={copySource}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-semibold transition ${mood.innerSurfaceCls} ${mood.pillHoverCls}`}
          >
            <Copy className="h-3.5 w-3.5" />
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`rounded-xl p-1.5 transition ${mood.pillHoverCls}`}
            aria-label="Close OpenUI Inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Live AST validation feedback when editing source */}
      {editError && (
        <div className="border-b border-red-500/30 bg-red-500/12 px-4 py-2 text-[12px] font-semibold text-red-500">
          AST Guard: {editError}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-auto bg-[#0C1016] p-4 font-mono text-[12px] leading-relaxed text-slate-100">
        {tab === "source" && (
          <textarea
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (editError) setEditError(null);
            }}
            spellCheck={false}
            aria-label="Editable OpenUI Lang 1.0 Source"
            className="h-full w-full resize-none bg-transparent text-emerald-300 outline-none"
          />
        )}

        {tab === "diff" && (
          <div className="space-y-0.5">
            {diffLines.length === 0 ? (
              <div className="text-slate-400">
                No live patch applied yet. Click &ldquo;Auto-Fix&rdquo;, add a node via &ldquo;+ Add&rdquo;, or prompt &ldquo;Ask AI&rdquo; to inspect exact statement-level OpenUI diffs.
              </div>
            ) : (
              diffLines.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.kind === "added"
                      ? "rounded bg-emerald-500/15 px-2 text-emerald-300"
                      : line.kind === "removed"
                      ? "rounded bg-red-500/15 px-2 text-red-300 line-through"
                      : "px-2 opacity-60"
                  }
                >
                  {line.kind === "added" ? "+ " : line.kind === "removed" ? "- " : "  "}
                  {line.text}
                </div>
              ))
            )}
          </div>
        )}

        {tab === "state" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/12 bg-white/5 p-3.5 text-slate-200">
              <div className="mb-1.5 flex items-center gap-2 font-sans text-[13px] font-bold text-white">
                <Sparkles className="h-4 w-4 text-violet-400" />
                How OpenUI Powers FAULTLINE
              </div>
              <p className="font-sans text-[12px] leading-relaxed text-slate-300">
                Every node, edge, slider, replica stepper, fault switch, KPI tile, and oscilloscope on this page is compiled directly from the OpenUI Lang 1.0 AST above using 11 custom Zod components, 6 deterministic telemetry @Functions, 5 interactive @Actions, live <code className="text-emerald-300">mergeStatements()</code> AST patching, and server-side Slack/Discord export via <code className="text-sky-300">@openuidev/channels</code>.
              </p>
            </div>

            <div>
              <div className="mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Live Reactive $State Variables
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                {Object.entries(liveState).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3 py-2"
                  >
                    <span className="text-amber-400">{k}</span>
                    <span className="font-bold text-emerald-300">{JSON.stringify(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
