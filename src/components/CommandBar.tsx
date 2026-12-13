"use client";

import React, { useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import type { ThemeMode } from "@/lib/openui/bridge";

const STARTER_CHIPS = [
  {
    mode: "patch" as const,
    label: "+ Redis & Circuit Breaker",
    text: "Add a Redis read-through cache, a Postgres read replica, and enable circuit breakers",
  },
  {
    mode: "create" as const,
    label: "Netflix Streaming",
    text: "Netflix video streaming backend with Anycast CDN, auth, recommendation LLM, Redis, and S3 media chunks",
  },
];

export function CommandBar({
  theme,
  isGenerating,
  onSubmitPrompt,
  onQuickAutoHarden: _onQuickAutoHarden,
}: {
  theme: ThemeMode;
  isGenerating: boolean;
  onSubmitPrompt: (prompt: string, mode: "create" | "patch") => void;
  onQuickAutoHarden?: () => void;
}) {
  void _onQuickAutoHarden;
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"patch" | "create">("patch");
  const isGraphite = theme === "graphite";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned || isGenerating) return;
    onSubmitPrompt(cleaned, mode);
    setText("");
  };

  return (
    <div
      className={`shrink-0 border-t py-2 pr-4 pl-14 ${
        isGraphite
          ? "border-[#242933] bg-[#14171C] text-slate-100"
          : "border-[#D8D3C8] bg-white text-[#14171D]"
      }`}
    >
      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
        <div
          className={`flex shrink-0 rounded-lg border p-0.5 font-mono text-[10px] font-bold ${
            isGraphite
              ? "border-[#2B313D] bg-[#111316]"
              : "border-[#D6D0C4] bg-[#F2EFE8]"
          }`}
        >
          <button
            type="button"
            onClick={() => setMode("patch")}
            className={`rounded-md px-2.5 py-1 whitespace-nowrap transition ${
              mode === "patch"
                ? "bg-[#EA431F] text-white"
                : "opacity-65 hover:opacity-100"
            }`}
          >
            Patch Live
          </button>
          <button
            type="button"
            onClick={() => setMode("create")}
            className={`rounded-md px-2.5 py-1 whitespace-nowrap transition ${
              mode === "create"
                ? "bg-teal-700 text-white"
                : "opacity-65 hover:opacity-100"
            }`}
          >
            New System
          </button>
        </div>

        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={isGenerating}
          placeholder={
            mode === "patch"
              ? 'Ask OpenUI to modify this system live (e.g. "Add Kafka queue + Redis cache")...'
              : 'Describe any backend to simulate (e.g. "Discord voice & message pipeline at 80k RPS")...'
          }
          className={`min-w-[200px] flex-1 rounded-lg border px-3 py-1.5 font-mono text-xs outline-none focus:border-[#EA431F] ${
            isGraphite
              ? "border-[#2B313D] bg-[#181B20] text-slate-100 placeholder:text-slate-500"
              : "border-[#D6D0C4] bg-[#F7F5F0] text-[#14171D] placeholder:text-slate-500"
          }`}
        />

        <button
          type="submit"
          disabled={isGenerating || !text.trim()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#EA431F] px-3.5 py-1.5 font-mono text-xs font-bold text-white shadow-xs transition hover:bg-orange-600 disabled:opacity-50"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Applying...
            </>
          ) : (
            <>
              <Send className="h-3.5 w-3.5" />
              Apply
            </>
          )}
        </button>

        {/* Concise Quick Chips on the same row */}
        <div className="hidden items-center gap-1.5 xl:flex">
          <span className="flex items-center gap-1 font-mono text-[10px] font-semibold opacity-45">
            <Sparkles className="h-3 w-3" />
          </span>
          {STARTER_CHIPS.map((q) => (
            <button
              key={q.label}
              type="button"
              disabled={isGenerating}
              onClick={() => onSubmitPrompt(q.text, q.mode)}
              className={`rounded-md border px-2 py-1 font-mono text-[10px] font-semibold whitespace-nowrap transition hover:border-[#EA431F] disabled:opacity-50 ${
                isGraphite
                  ? "border-[#2B313D] bg-[#181B20] text-slate-300"
                  : "border-[#D8D3C8] bg-[#F7F5F0] text-slate-700"
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
