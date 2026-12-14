"use client";

import React, { useState } from "react";
import { Gauge, Loader2, SlidersHorizontal, X } from "lucide-react";
import { LIVE_CHECK_SAMPLES, type LiveCheckResult } from "@/lib/liveCheck";
import { getAccentTokens, getMoodTokens, type StudioConfig } from "@/lib/studioThemes";

function timeAgo(ts: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * Measures the deployed site with a few ordinary requests and shows the result next to
 * what the model predicts. This is the only measured data in Fault Line.
 */
export function LiveCheckModal({
  studio,
  initialUrl,
  result,
  modelMedianMs,
  todayRps,
  onMeasured,
  onCalibrate,
  onClose,
}: {
  studio: StudioConfig;
  initialUrl: string;
  result: LiveCheckResult | null;
  /** The model's typical response time at today's traffic, or null when there is no model. */
  modelMedianMs: number | null;
  todayRps: number;
  onMeasured: (result: LiveCheckResult, url: string) => void;
  /** Scales the model so its typical response time matches the measurement. */
  onCalibrate: () => void;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(initialUrl || result?.url || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mood = getMoodTokens(studio.mood);
  const accent = getAccentTokens(studio.accent);

  const measure = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await res.json()) as LiveCheckResult & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "The live check failed.");
        return;
      }
      onMeasured(data, url.trim());
      if (data.error) setError(data.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  };

  const measured = result && result.medianMs != null ? result : null;
  const slowest = measured?.slowestMs ?? 1;
  const ratio =
    measured?.medianMs && modelMedianMs && modelMedianMs > 0
      ? measured.medianMs / modelMedianMs
      : null;
  const worthCalibrating = ratio != null && (ratio > 1.15 || ratio < 0.85);

  const statusText = !measured
    ? ""
    : measured.ok
      ? `Answered ${measured.status ?? ""}`.trim()
      : measured.failures > 0 && measured.samplesMs.length === 0
        ? "Not reachable"
        : measured.status != null && measured.status >= 500
          ? `Erroring (${measured.status})`
          : measured.status === 401 || measured.status === 403
            ? `Refused (${measured.status})`
            : `Answered ${measured.status ?? "with errors"}`;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-xl overflow-hidden rounded-2xl border shadow-2xl ${mood.popoverCls}`}
      >
        <div className={`flex items-center justify-between border-b px-5 py-4 ${mood.subtleBorderCls}`}>
          <div className="flex items-center gap-3">
            <div
              style={{ backgroundColor: accent.glowRgba }}
              className="flex h-10 w-10 items-center justify-center rounded-xl"
            >
              <Gauge className="h-5 w-5" style={{ color: accent.hex }} />
            </div>
            <div>
              <div className="text-[11px] font-bold tracking-wider uppercase" style={{ color: accent.hex }}>
                Measured, not modelled
              </div>
              <h3 className="text-[16px] font-bold tracking-tight">Live check</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close live check"
            className={`rounded-xl p-2 transition ${mood.pillHoverCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[78vh] space-y-4 overflow-y-auto p-5">
          <p className={`text-[12px] leading-relaxed ${mood.mutedTextCls}`}>
            Fault Line opens your live site {LIVE_CHECK_SAMPLES} times, one after another, and times
            each visit. That is about what one person browsing does, so it cannot overload anything.
            The canvas shows a model; this shows what really happened.
          </p>

          <form onSubmit={measure} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://your-site.com or https://your-site.com/api/health"
              aria-label="Address of your live site"
              className={`min-w-0 flex-1 rounded-xl border px-3.5 py-2.5 font-mono text-[13px] outline-none ${mood.innerSurfaceCls}`}
            />
            <button
              type="submit"
              disabled={loading || !url.trim()}
              style={{ backgroundColor: accent.hex }}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? "Measuring" : measured ? "Measure again" : "Measure now"}
            </button>
          </form>

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/12 px-3.5 py-2.5 text-[12px] font-semibold text-red-500">
              {error}
            </div>
          )}

          {measured && (
            <div className={`rounded-xl border p-4 ${mood.innerSurfaceCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-mono text-[12px] font-semibold">
                    {measured.finalUrl}
                  </div>
                  <div className={`mt-0.5 text-[11px] ${mood.mutedTextCls}`}>
                    Measured {timeAgo(measured.measuredAt)}
                    {measured.server ? ` · served by ${measured.server}` : ""}
                    {measured.cache ? ` · edge cache ${measured.cache}` : ""}
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                    measured.ok
                      ? mood.isDark
                        ? "border-emerald-500/40 bg-emerald-500/18 text-emerald-300"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : mood.isDark
                        ? "border-red-500/40 bg-red-500/18 text-red-300"
                        : "border-red-200 bg-red-50 text-red-700"
                  }`}
                >
                  {statusText}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  { label: "Typical", value: measured.medianMs },
                  { label: "Fastest", value: measured.fastestMs },
                  { label: "Slowest", value: measured.slowestMs },
                ].map((item) => (
                  <div key={item.label} className={`rounded-lg border px-3 py-2 ${mood.subtleBorderCls}`}>
                    <div className={`text-[11px] font-semibold ${mood.mutedTextCls}`}>{item.label}</div>
                    <div className="font-mono text-[18px] font-bold">
                      {item.value != null ? item.value.toLocaleString() : "–"}
                      <span className={`ml-1 text-[11px] font-semibold ${mood.mutedTextCls}`}>ms</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-3">
                <div className={`mb-1 text-[11px] font-semibold ${mood.mutedTextCls}`}>
                  Each visit, in order
                  {measured.failures > 0
                    ? ` · ${measured.failures} got no answer`
                    : ""}
                </div>
                <div className="flex h-14 items-end gap-1.5">
                  {measured.samplesMs.map((ms, i) => (
                    <div key={i} className="flex h-full flex-1 flex-col justify-end">
                      <div
                        title={`Visit ${i + 1}: ${ms.toLocaleString()} ms`}
                        style={{
                          height: `${Math.max(8, Math.round((ms / slowest) * 100))}%`,
                          backgroundColor: accent.hex,
                          opacity: i === 0 ? 0.55 : 1,
                        }}
                        className="w-full rounded-t"
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex gap-1.5">
                  {measured.samplesMs.map((ms, i) => (
                    <div key={i} className={`flex-1 text-center font-mono text-[10px] ${mood.mutedTextCls}`}>
                      {ms.toLocaleString()}
                    </div>
                  ))}
                </div>
                <p className={`mt-1.5 text-[11px] ${mood.mutedTextCls}`}>
                  The first visit is often slower: it includes the connection setup and any redirect.
                </p>
              </div>
            </div>
          )}

          {measured && measured.medianMs != null && modelMedianMs != null && (
            <div className={`rounded-xl border p-4 ${mood.innerSurfaceCls}`}>
              <div className="text-[13px] font-bold">Measurement against the model</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div className={`rounded-lg border px-3 py-2 ${mood.subtleBorderCls}`}>
                  <div className={`text-[11px] font-semibold ${mood.mutedTextCls}`}>Measured (real)</div>
                  <div className="font-mono text-[16px] font-bold">
                    {measured.medianMs.toLocaleString()} ms
                  </div>
                </div>
                <div className={`rounded-lg border px-3 py-2 ${mood.subtleBorderCls}`}>
                  <div className={`text-[11px] font-semibold ${mood.mutedTextCls}`}>
                    Model at {todayRps.toLocaleString()} req/s
                  </div>
                  <div className="font-mono text-[16px] font-bold">
                    {Math.round(modelMedianMs).toLocaleString()} ms
                  </div>
                </div>
              </div>
              <p className={`mt-2 text-[12px] leading-relaxed ${mood.mutedTextCls}`}>
                {measured.calibrated
                  ? "The model has been matched to this measurement, so its timings now start from a real number. If a part now shows as slow on the canvas, that reflects the speed that was measured."
                  : worthCalibrating
                    ? `The model is ${ratio! > 1 ? "too optimistic" : "too pessimistic"}: the real site is about ${
                        ratio! > 1
                          ? `${(Math.round(ratio! * 10) / 10).toLocaleString()}× slower`
                          : `${(Math.round((1 / ratio!) * 10) / 10).toLocaleString()}× faster`
                      } than it assumes. Matching scales every part's speed so the model's typical response equals the measured one. It is most accurate when the address you measured uses the whole system (for example an API route, not a cached home page).`
                    : "The model is already close to what was measured."}
              </p>
              {worthCalibrating && !measured.calibrated && (
                <button
                  type="button"
                  onClick={onCalibrate}
                  style={{ backgroundColor: accent.hex }}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-bold text-white shadow-sm transition hover:opacity-95"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Match the model to this measurement
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
