"use client";

import React, { useEffect, useState } from "react";
import { Image as ImageIcon, Trophy, X, Zap } from "lucide-react";
import type { GauntletReport } from "@/engine/types";
import { getAccentTokens, getMoodTokens, type StudioConfig } from "@/lib/studioThemes";

export function GauntletOverlay({
  report,
  studio,
  onClose,
  onOpenScorecard,
  onAutoHarden,
}: {
  report: GauntletReport;
  studio: StudioConfig;
  onClose: () => void;
  onOpenScorecard: () => void;
  onAutoHarden: () => void;
}) {
  const [revealedCount, setRevealedCount] = useState(0);
  const mood = getMoodTokens(studio.mood);
  const accent = getAccentTokens(studio.accent);

  useEffect(() => {
    setRevealedCount(0);
    const id = setInterval(() => {
      setRevealedCount((c) => {
        if (c >= report.stages.length) {
          clearInterval(id);
          return c;
        }
        return c + 1;
      });
    }, 280);
    return () => clearInterval(id);
  }, [report]);

  const done = revealedCount >= report.stages.length;
  const gradeColor = report.grade.startsWith("A")
    ? "text-emerald-500 border-emerald-500/45 bg-emerald-500/10"
    : report.grade === "B"
    ? "text-amber-500 border-amber-500/45 bg-amber-500/10"
    : "text-red-500 border-red-500/45 bg-red-500/10";

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl overflow-hidden rounded-2xl border shadow-2xl ${mood.popoverCls}`}
      >
        <div className={`flex items-center justify-between border-b px-5 py-4 ${mood.subtleBorderCls}`}>
          <div className="flex items-center gap-3">
            <div
              style={{ backgroundColor: accent.glowRgba }}
              className="flex h-10 w-10 items-center justify-center rounded-xl"
            >
              <Trophy className="h-5 w-5 text-amber-500" />
            </div>
            <div>
              <div className="text-[11px] font-bold tracking-wider uppercase" style={{ color: accent.hex }}>
                5-Stage Chaos Stress Test
              </div>
              <h3 className="text-[17px] font-bold tracking-tight">{report.title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Chaos Gauntlet"
            className={`rounded-xl p-2 transition ${mood.pillHoverCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[78vh] space-y-2.5 overflow-y-auto p-5">
          {report.stages.map((st, idx) => {
            const visible = idx < revealedCount;
            const badgeCls =
              st.outcome === "PASS"
                ? mood.isDark
                  ? "bg-emerald-500/18 text-emerald-300 border-emerald-500/40"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
                : st.outcome === "WARN"
                ? mood.isDark
                  ? "bg-amber-500/18 text-amber-300 border-amber-500/40"
                  : "bg-amber-50 text-amber-800 border-amber-200"
                : mood.isDark
                ? "bg-red-500/18 text-red-300 border-red-500/40"
                : "bg-red-50 text-red-700 border-red-200";

            return (
              <div
                key={st.id}
                className={`rounded-xl border p-3.5 transition-opacity duration-300 ${mood.innerSurfaceCls} ${
                  visible ? "opacity-100" : "opacity-35"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-bold">
                      {idx + 1}. {st.name}
                    </div>
                    <div className={`mt-0.5 font-mono text-[11px] ${mood.mutedTextCls}`}>
                      {st.injectedRps.toLocaleString()} RPS · {st.faultSummary}
                    </div>
                  </div>
                  {visible ? (
                    <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${badgeCls}`}>
                      {st.outcome} · {Math.round(st.p99Ms)}ms · {st.errorRatePct}% err
                    </span>
                  ) : (
                    <span className={`font-mono text-[11px] ${mood.mutedTextCls}`}>
                      Running...
                    </span>
                  )}
                </div>
                {visible && (
                  <p className={`mt-1.5 text-[12px] leading-relaxed ${mood.mutedTextCls}`}>
                    {st.diagnosis}
                  </p>
                )}
              </div>
            );
          })}

          {done && (
            <div className={`mt-3 flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${mood.innerSurfaceCls}`}>
              <div className="flex items-center gap-4">
                <div
                  className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 font-mono text-3xl font-black ${gradeColor}`}
                >
                  {report.grade}
                </div>
                <div>
                  <div className="text-[14px] font-extrabold">
                    Resilience Score: {report.score}/100
                  </div>
                  <div className={`mt-0.5 text-[12px] ${mood.mutedTextCls}`}>
                    {report.summary}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {report.score < 85 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onAutoHarden();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12px] font-bold text-white shadow-sm transition hover:bg-emerald-500"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Auto-Harden & Re-Test
                  </button>
                )}
                <button
                  type="button"
                  style={{ backgroundColor: accent.hex }}
                  onClick={() => {
                    onClose();
                    onOpenScorecard();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-bold text-white shadow-sm transition hover:opacity-95"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  1200×630 Share Scorecard
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
