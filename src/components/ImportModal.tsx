"use client";

import React, { useState } from "react";
import { FileCode2, Loader2, X } from "lucide-react";
import { getAccentTokens, getMoodTokens, type StudioConfig } from "@/lib/studioThemes";

const SAMPLE_REPOS = [
  "https://github.com/compiler-aditya/muster",
  "https://github.com/thesysdev/openui",
  "https://github.com/vercel/next.js",
];

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11.1 11.1 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

export function ImportModal({
  studio,
  onImported,
  onClose,
}: {
  studio: StudioConfig;
  onImported: (data: {
    program: string;
    repo: string;
    detectedSummary: string[];
    filesScanned?: string[];
    evidence?: Array<{ nodeLabel: string; sourceFile: string; reason: string }>;
    baselineRps?: number;
    maxSafeRps?: number;
  }) => void;
  onClose: () => void;
}) {
  const [repoUrl, setRepoUrl] = useState("https://github.com/thesysdev/openui");
  const [composeText, setComposeText] = useState("");
  const [mode, setMode] = useState<"github" | "paste">("github");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mood = getMoodTokens(studio.mood);
  const accent = getAccentTokens(studio.accent);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/import-repo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "github" ? { repoUrl } : { composeText }
        ),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setError(data.error ?? "Failed to import repository.");
        return;
      }
      onImported(data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  };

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
              <GitHubIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold tracking-wider uppercase" style={{ color: accent.hex }}>
                Real Stack Ingestion
              </div>
              <h3 className="text-[16px] font-bold tracking-tight">
                Import GitHub Repo or Stack Config
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub Import"
            className={`rounded-xl p-2 transition ${mood.pillHoverCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleImport} className="space-y-4 p-5">
          <div className={`inline-flex rounded-xl border p-1 ${mood.innerSurfaceCls}`}>
            <button
              type="button"
              onClick={() => setMode("github")}
              style={
                mode === "github"
                  ? { backgroundColor: accent.hex, color: "#FFFFFF" }
                  : undefined
              }
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12px] font-bold transition"
            >
              <GitHubIcon className="h-3.5 w-3.5" />
              GitHub Repo URL
            </button>
            <button
              type="button"
              onClick={() => setMode("paste")}
              style={
                mode === "paste"
                  ? { backgroundColor: accent.hex, color: "#FFFFFF" }
                  : undefined
              }
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12px] font-bold transition"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Paste docker-compose / package.json
            </button>
          </div>

          {mode === "github" ? (
            <div className="space-y-2.5">
              <input
                type="text"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-[13px] outline-none ${mood.innerSurfaceCls}`}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`text-[11px] font-semibold ${mood.mutedTextCls}`}>
                  Sample repos:
                </span>
                {SAMPLE_REPOS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRepoUrl(r)}
                    className={`rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium transition ${mood.innerSurfaceCls} ${mood.pillHoverCls}`}
                  >
                    {r.replace("https://github.com/", "")}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <textarea
              rows={7}
              value={composeText}
              onChange={(e) => setComposeText(e.target.value)}
              placeholder="Paste your docker-compose.yml, package.json, or requirements.txt..."
              className={`w-full rounded-xl border p-3.5 font-mono text-[12px] outline-none ${mood.innerSurfaceCls}`}
            />
          )}

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/12 px-3.5 py-2.5 text-[12px] font-semibold text-red-500">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className={`rounded-xl border px-4 py-2 text-[13px] font-semibold transition ${mood.innerSurfaceCls} ${mood.pillHoverCls}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              style={{ backgroundColor: accent.hex }}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Compile & Stress-Test Stack
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
