"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, Loader2, MessageSquare, X } from "lucide-react";
import {
  compileToAdr,
  compileToDockerCompose,
  compileToTerraform,
} from "@/engine/compilers";
import { runChaosGauntlet } from "@/engine/gauntlet";
import { renderScorecardPng } from "@/engine/scorecard";
import type { TopologyGraph } from "@/engine/types";
import { getAccentTokens, getMoodTokens, type StudioConfig } from "@/lib/studioThemes";

type ExportTab = "scorecard" | "terraform" | "compose" | "adr" | "channels";

export function ExportModal({
  graph,
  rps,
  replicaOverrides,
  studio,
  initialTab = "scorecard",
  onClose,
}: {
  graph: TopologyGraph;
  rps: number;
  replicaOverrides: Record<string, number>;
  studio: StudioConfig;
  initialTab?: ExportTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<ExportTab>(initialTab);
  const [copied, setCopied] = useState(false);
  const [channelData, setChannelData] = useState<{
    program: string;
    slack: { blocks: unknown[]; text: string };
    discord: { message: unknown; text: string };
  } | null>(null);
  const [channelLoading, setChannelLoading] = useState(false);
  const [channelPlatform, setChannelPlatform] = useState<"slack" | "discord">("slack");

  const mood = getMoodTokens(studio.mood);
  const accent = getAccentTokens(studio.accent);

  const terraform = useMemo(
    () => compileToTerraform(graph, replicaOverrides),
    [graph, replicaOverrides]
  );
  const compose = useMemo(
    () => compileToDockerCompose(graph, replicaOverrides),
    [graph, replicaOverrides]
  );
  const adr = useMemo(
    () => compileToAdr(graph, rps, replicaOverrides),
    [graph, rps, replicaOverrides]
  );
  const gauntletReport = useMemo(
    () => runChaosGauntlet(graph, rps, replicaOverrides),
    [graph, rps, replicaOverrides]
  );
  const scorecardUrl = useMemo(
    () => (typeof document !== "undefined" ? renderScorecardPng(graph, gauntletReport) : ""),
    [graph, gauntletReport]
  );

  useEffect(() => {
    if (tab !== "channels" || channelData) return;
    setChannelLoading(true);
    fetch("/api/channel-card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ graph, rps, replicaOverrides }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (!data.error) setChannelData(data);
      })
      .catch(() => {})
      .finally(() => setChannelLoading(false));
  }, [tab, channelData, graph, rps, replicaOverrides]);

  const activeText =
    tab === "terraform"
      ? terraform
      : tab === "compose"
      ? compose
      : tab === "adr"
      ? adr
      : tab === "channels" && channelData
      ? JSON.stringify(
          channelPlatform === "slack"
            ? channelData.slack.blocks
            : channelData.discord.message,
          null,
          2
        )
      : "";

  const handleCopy = async () => {
    if (!activeText) return;
    await navigator.clipboard.writeText(activeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${mood.popoverCls}`}
      >
        <div className={`flex items-center justify-between border-b px-5 py-4 ${mood.subtleBorderCls}`}>
          <div>
            <div className="text-[11px] font-bold tracking-wider uppercase" style={{ color: accent.hex }}>
              Deterministic AST Exports & @openuidev/channels
            </div>
            <h3 className="text-[17px] font-bold tracking-tight">{graph.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Export Modal"
            className={`rounded-xl p-2 transition ${mood.pillHoverCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Clean Studio Pill Tabs */}
        <div className={`flex flex-wrap gap-1.5 border-b px-5 py-3 ${mood.subtleBorderCls}`}>
          {(
            [
              ["scorecard", "1200×630 PNG Scorecard"],
              ["terraform", "terraform.tf"],
              ["compose", "docker-compose.yml"],
              ["adr", "ADR.md"],
              ["channels", "Slack & Discord (@openuidev/channels)"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={
                tab === id
                  ? { backgroundColor: accent.hex, color: "#FFFFFF" }
                  : undefined
              }
              className={`rounded-xl px-3.5 py-1.5 text-[12px] font-bold transition ${
                tab === id ? "shadow-sm" : `${mood.innerSurfaceCls} ${mood.pillHoverCls}`
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-auto p-5">
          {tab === "scorecard" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className={`text-[13px] ${mood.mutedTextCls}`}>
                  Shareable 1200×630 Chaos Scorecard compiled from your live simulation & 5-stage Gauntlet ({gauntletReport.grade} · {gauntletReport.score}/100).
                </p>
                {scorecardUrl && (
                  <a
                    href={scorecardUrl}
                    download={`faultline-${graph.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`}
                    style={{ backgroundColor: accent.hex }}
                    className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[12px] font-bold text-white shadow-sm transition hover:opacity-95"
                  >
                    <Download className="h-4 w-4" />
                    Download 1200×630 PNG
                  </a>
                )}
              </div>
              {scorecardUrl && (
                <img
                  src={scorecardUrl}
                  alt="FAULTLINE 1200x630 Chaos Scorecard"
                  className={`w-full rounded-2xl border shadow-lg ${mood.subtleBorderCls}`}
                />
              )}
            </div>
          )}

          {tab === "channels" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-semibold">
                  <MessageSquare className="h-4 w-4 text-sky-500" />
                  <span>Compiled server-side via @openuidev/channels</span>
                </div>
                <div className={`inline-flex rounded-xl border p-1 ${mood.innerSurfaceCls}`}>
                  <button
                    type="button"
                    onClick={() => setChannelPlatform("slack")}
                    style={
                      channelPlatform === "slack"
                        ? { backgroundColor: accent.hex, color: "#FFFFFF" }
                        : undefined
                    }
                    className="rounded-lg px-3 py-1 text-[12px] font-bold transition"
                  >
                    Slack Block Kit
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannelPlatform("discord")}
                    style={
                      channelPlatform === "discord"
                        ? { backgroundColor: accent.hex, color: "#FFFFFF" }
                        : undefined
                    }
                    className="rounded-lg px-3 py-1 text-[12px] font-bold transition"
                  >
                    Discord Components V2
                  </button>
                </div>
              </div>

              {channelLoading && (
                <div className={`flex items-center gap-2 py-8 text-[13px] ${mood.mutedTextCls}`}>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Compiling OpenUI Lang via @openuidev/channels...
                </div>
              )}

              {channelData && (
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-emerald-500/25 bg-[#0D1117] p-3.5 text-slate-100">
                    <div className="mb-2 font-mono text-[11px] font-bold text-emerald-400 uppercase">
                      OpenUI Channels Source Program
                    </div>
                    <pre className="max-h-72 overflow-auto font-mono text-[11px] text-slate-300">
                      {channelData.program}
                    </pre>
                  </div>
                  <div className="rounded-xl border border-sky-500/25 bg-[#0D1117] p-3.5 text-slate-100">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold text-sky-400 uppercase">
                        {channelPlatform === "slack"
                          ? "Compiled Slack Block Kit JSON"
                          : "Compiled Discord Components V2 JSON"}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 font-mono text-[10px] hover:bg-white/10"
                      >
                        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copied ? "Copied" : "Copy Payload"}
                      </button>
                    </div>
                    <pre className="max-h-72 overflow-auto font-mono text-[11px] text-amber-200/90">
                      {activeText}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          )}

          {(tab === "terraform" || tab === "compose" || tab === "adr") && (
            <div className="space-y-3">
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12px] font-semibold transition ${mood.innerSurfaceCls} ${mood.pillHoverCls}`}
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  style={{ backgroundColor: accent.hex }}
                  onClick={() =>
                    downloadFile(
                      tab === "terraform"
                        ? "terraform.tf"
                        : tab === "compose"
                        ? "docker-compose.yml"
                        : "ADR.md",
                      activeText
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12px] font-bold text-white shadow-sm transition hover:opacity-95"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>
              <pre className="max-h-[55vh] overflow-auto rounded-2xl border border-white/10 bg-[#0D1117] p-4 font-mono text-xs leading-relaxed text-emerald-200/90">
                {activeText}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
