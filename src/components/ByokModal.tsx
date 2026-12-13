"use client";

import React, { useState } from "react";
import { KeyRound, X } from "lucide-react";
import { getAccentTokens, getMoodTokens, type StudioConfig } from "@/lib/studioThemes";

export interface ByokConfig {
  provider: "auto" | "nebius";
  thesysKey: string;
  nebiusKey: string;
  openaiKey: string;
}

export function ByokModal({
  config,
  studio,
  onSave,
  onClose,
}: {
  config: ByokConfig;
  studio: StudioConfig;
  onSave: (next: ByokConfig) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ByokConfig>(config);
  const mood = getMoodTokens(studio.mood);
  const accent = getAccentTokens(studio.accent);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl ${mood.popoverCls}`}
      >
        <div className={`flex items-center justify-between border-b px-5 py-4 ${mood.subtleBorderCls}`}>
          <div className="flex items-center gap-3">
            <div
              style={{ backgroundColor: accent.glowRgba }}
              className="flex h-10 w-10 items-center justify-center rounded-xl"
            >
              <KeyRound className="h-5 w-5" style={{ color: accent.hex }} />
            </div>
            <div>
              <div className="text-[11px] font-bold tracking-wider uppercase" style={{ color: accent.hex }}>
                Inference Routing & BYOK
              </div>
              <h3 className="text-[16px] font-bold tracking-tight">
                AI Model Provider & Keys
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Provider Settings"
            className={`rounded-xl p-2 transition ${mood.pillHoverCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5">
          <div>
            <label className={`mb-1.5 block text-[11px] font-semibold uppercase ${mood.mutedTextCls}`}>
              Preferred Primary Route
            </label>
            <select
              value={draft.provider}
              onChange={(e) =>
                setDraft({ ...draft, provider: e.target.value as "auto" | "nebius" })
              }
              className={`w-full rounded-xl border px-3 py-2.5 text-[13px] font-medium outline-none ${mood.innerSurfaceCls}`}
            >
              <option value="auto">OpenUI Gateway (Gemini 3.7 Flash → Nebius Failover)</option>
              <option value="nebius">Nebius Token Factory First (DeepSeek V4.1 Flash)</option>
            </select>
          </div>

          <div>
            <label className={`mb-1.5 block text-[11px] font-semibold uppercase ${mood.mutedTextCls}`}>
              OpenUI Gateway Key (Optional override, memory-only)
            </label>
            <input
              type="password"
              value={draft.thesysKey}
              onChange={(e) => setDraft({ ...draft, thesysKey: e.target.value })}
              placeholder="THESYS_API_KEY..."
              className={`w-full rounded-xl border px-3 py-2 font-mono text-[12px] outline-none ${mood.innerSurfaceCls}`}
            />
          </div>

          <div>
            <label className={`mb-1.5 block text-[11px] font-semibold uppercase ${mood.mutedTextCls}`}>
              Nebius Token Factory Key (Optional)
            </label>
            <input
              type="password"
              value={draft.nebiusKey}
              onChange={(e) => setDraft({ ...draft, nebiusKey: e.target.value })}
              placeholder="NEBIUS_API_KEY..."
              className={`w-full rounded-xl border px-3 py-2 font-mono text-[12px] outline-none ${mood.innerSurfaceCls}`}
            />
          </div>

          <div>
            <label className={`mb-1.5 block text-[11px] font-semibold uppercase ${mood.mutedTextCls}`}>
              OpenAI Key (Optional)
            </label>
            <input
              type="password"
              value={draft.openaiKey}
              onChange={(e) => setDraft({ ...draft, openaiKey: e.target.value })}
              placeholder="sk-..."
              className={`w-full rounded-xl border px-3 py-2 font-mono text-[12px] outline-none ${mood.innerSurfaceCls}`}
            />
          </div>

          <p className={`text-[11px] leading-relaxed ${mood.mutedTextCls}`}>
            Keys stay strictly in browser memory for your session and are never persisted. Presets, chaos switches, Gauntlet, and exports run free with zero API calls.
          </p>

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
              style={{ backgroundColor: accent.hex }}
              className="rounded-xl px-4 py-2 text-[13px] font-bold text-white shadow-sm transition hover:opacity-95"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
