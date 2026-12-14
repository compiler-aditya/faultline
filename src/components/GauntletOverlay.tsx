"use client";

import React, { useEffect, useState } from "react";
import { Image as ImageIcon, Trophy, X, Zap } from "lucide-react";
import type { GauntletReport } from "@/engine/types";
import type { LiveCheckResult } from "@/lib/liveCheck";
import { getAccentTokens, getMoodTokens, type StudioConfig } from "@/lib/studioThemes";

export function GauntletOverlay({
  report,
  live,
  studio,
  onClose,
  onOpenScorecard,
  onAutoHarden,
}: {
  report: GauntletReport;
  /** Latest measurement of the deployed site, shown beside the modelled baseline. */
  live?: LiveCheckResult | null;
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
                What-if stress test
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
          <div className={`rounded-xl border p-3.5 ${mood.innerSurfaceCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[13px] font-bold">
                Today, at {report.baseline.rps.toLocaleString()} request
                {report.baseline.rps === 1 ? "" : "s"} a second
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                  report.baseline.status === "healthy"
                    ? mood.isDark
                      ? "border-emerald-500/40 bg-emerald-500/18 text-emerald-300"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : mood.isDark
                      ? "border-amber-500/40 bg-amber-500/18 text-amber-300"
                      : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                {report.baseline.status === "healthy" ? "HEALTHY" : "UNDER STRAIN"} ·{" "}
                {report.baseline.p99Ms.toLocaleString()}ms · {report.baseline.errorRatePct}% err
              </span>
            </div>
            {live?.medianMs != null && (
              <p className="mt-1.5 text-[12px] leading-relaxed font-semibold">
                Measured on your live site: {live.medianMs.toLocaleString()} ms typical
                {live.ok ? "" : ", but it answered with errors"}
                {live.calibrated ? ". The model is matched to this." : "."}
              </p>
            )}
            <p className={`mt-1.5 text-[12px] leading-relaxed ${mood.mutedTextCls}`}>
              The tests below do not touch or measure your live system. Each one asks what this
              design would do on a bad day, sized from today&apos;s traffic. A low grade means
              &quot;would not survive that day&quot;, not &quot;broken now&quot;.
            </p>
          </div>

          {report.stages.map((st, idx) => {
            const visible = idx < revealedCount;
            const badgeCls =
              st.outcome === "SKIP"
                ? mood.isDark
                  ? "bg-white/8 text-slate-300 border-white/15"
                  : "bg-slate-50 text-slate-600 border-slate-200"
                : st.outcome === "PASS"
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
                      {st.outcome === "SKIP"
                        ? "Not applicable"
                        : `${st.injectedRps.toLocaleString()} req/s${
                            st.loadMultiple === 1 ? " (today's traffic)" : ""
                          } · ${st.faultSummary}`}
                    </div>
                  </div>
                  {visible ? (
                    <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${badgeCls}`}>
                      {st.outcome === "SKIP"
                        ? "SKIPPED"
                        : `${st.outcome} · ${Math.round(st.p99Ms).toLocaleString()}ms · ${st.errorRatePct}% err`}
                    </span>
                  ) : (
                    <span className={`font-mono text-[11px] ${mood.mutedTextCls}`}>
                      Running...
                    </span>
                  )}
                </div>
                <p className={`mt-1.5 text-[12px] leading-relaxed ${mood.mutedTextCls}`}>
                  {st.description}
                </p>
                {visible && (
                  <p className="mt-1 text-[12px] leading-relaxed font-semibold">
                    {st.diagnosis}
                  </p>
                )}
                {visible && st.fix && (
                  <p className={`mt-1 text-[12px] leading-relaxed ${mood.mutedTextCls}`}>
                    <span className="font-bold" style={{ color: accent.hex }}>
                      Fix:
                    </span>{" "}
                    {st.fix}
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
                    Resilience score: {report.score}/100
                    {report.baseline.status === "healthy" ? " · healthy today" : ""}
                  </div>
                  <div className="mt-1 text-[13px] leading-snug font-semibold">
                    {report.verdict}
                  </div>
                  <div className={`mt-1 text-[12px] ${mood.mutedTextCls}`}>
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
                    Apply fixes and re-test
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
                  Share scorecard
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
