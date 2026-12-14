"use client";

import React, { useEffect, useMemo, useState } from "react";
import { FileCode2, Loader2, Lock, LogOut, Search, X } from "lucide-react";
import { getAccentTokens, getMoodTokens, type StudioConfig } from "@/lib/studioThemes";

/** Rough peak traffic levels. The repo shows the shape of a system, never how busy it is. */
const TRAFFIC_LEVELS: Array<{ value: string; label: string; hint: string }> = [
  { value: "", label: "I don't know", hint: "Fault Line will estimate and label it as an estimate." },
  { value: "1", label: "Side project", hint: "About 1 request a second at peak." },
  { value: "20", label: "Small product", hint: "About 20 requests a second at peak." },
  { value: "200", label: "Growing product", hint: "About 200 requests a second at peak." },
  { value: "2000", label: "Large product", hint: "About 2,000 requests a second at peak." },
  { value: "custom", label: "I know the number", hint: "Enter your peak requests per second." },
];

interface AuthState {
  /** False when the server has no GitHub OAuth app set up: sign-in is then not offered. */
  configured: boolean;
  signedIn: boolean;
  login: string | null;
  avatarUrl: string | null;
  privateAccess: boolean;
}

interface RepoSummary {
  fullName: string;
  private: boolean;
  description: string | null;
  language: string | null;
}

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
    trafficSource?: "user" | "estimate";
    /** The website the repo lists on GitHub, if any. */
    homepage?: string | null;
    sourceKind: "github" | "paste";
  }) => void;
  onClose: () => void;
}) {
  const [repoUrl, setRepoUrl] = useState("https://github.com/thesysdev/openui");
  const [composeText, setComposeText] = useState("");
  const [mode, setMode] = useState<"github" | "paste">("github");
  const [trafficLevel, setTrafficLevel] = useState("");
  const [customRps, setCustomRps] = useState("");

  // GitHub sign-in: who is signed in, and their repositories to pick from.
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [repos, setRepos] = useState<RepoSummary[] | null>(null);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [repoQuery, setRepoQuery] = useState("");
  const [includePrivate, setIncludePrivate] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = (await (await fetch("/api/auth/me")).json()) as AuthState;
        if (cancelled) return;
        setAuth(me);
        if (!me.signedIn) return;
        const res = await fetch("/api/github/repos");
        const data = (await res.json()) as { repos?: RepoSummary[]; error?: string };
        if (cancelled) return;
        if (!res.ok || !data.repos) {
          setRepoError(data.error ?? "Could not load your repositories.");
          if (res.status === 401) setAuth({ ...me, signedIn: false, login: null });
          return;
        }
        setRepos(data.repos);
        if (data.repos[0]) setRepoUrl(`https://github.com/${data.repos[0].fullName}`);
      } catch {
        if (!cancelled) setAuth((prev) => prev ?? { configured: false, signedIn: false, login: null, avatarUrl: null, privateAccess: false });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleRepos = useMemo(() => {
    const q = repoQuery.trim().toLowerCase();
    const list = repos ?? [];
    return q ? list.filter((r) => r.fullName.toLowerCase().includes(q)) : list;
  }, [repos, repoQuery]);

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setAuth((prev) => (prev ? { ...prev, signedIn: false, login: null, avatarUrl: null, privateAccess: false } : prev));
    setRepos(null);
    setRepoError(null);
  };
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
        body: JSON.stringify({
          ...(mode === "github" ? { repoUrl } : { composeText }),
          realRps:
            trafficLevel === "custom"
              ? Number(customRps) || undefined
              : trafficLevel
                ? Number(trafficLevel)
                : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setError(data.error ?? "Failed to import repository.");
        return;
      }
      onImported({ ...data, sourceKind: mode });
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

          {mode === "github" && auth?.configured && !auth.signedIn && (
            <div className={`rounded-xl border p-3 ${mood.innerSurfaceCls}`}>
              <div className="text-[12px] font-bold">Pick from your own repositories</div>
              <p className={`mt-0.5 text-[11px] ${mood.mutedTextCls}`}>
                Sign in with GitHub to choose a repo from a list instead of pasting an address.
                Fault Line only reads config files; it never changes a repository.
              </p>
              <label className="mt-2 flex items-start gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={includePrivate}
                  onChange={(e) => setIncludePrivate(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-semibold">Include private repos.</span>{" "}
                  <span className={mood.mutedTextCls}>
                    GitHub has no read-only option for private repos, so its consent screen will
                    say this also allows changes. Leave it off to share public repos only.
                  </span>
                </span>
              </label>
              <a
                href={`/api/auth/github/login${includePrivate ? "?private=1" : ""}`}
                className="mt-2.5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-[12px] font-bold text-white shadow-sm transition hover:bg-slate-800"
              >
                <GitHubIcon className="h-4 w-4" />
                Sign in with GitHub
              </a>
            </div>
          )}

          {mode === "github" && auth?.signedIn && (
            <div className={`rounded-xl border p-3 ${mood.innerSurfaceCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {auth.avatarUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={auth.avatarUrl} alt="" className="h-6 w-6 rounded-full" />
                  )}
                  <span className="truncate text-[12px] font-bold">Signed in as {auth.login}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${mood.subtleBorderCls} ${mood.mutedTextCls}`}>
                    {auth.privateAccess ? "private repos included" : "public repos only"}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {!auth.privateAccess && (
                    <a
                      href="/api/auth/github/login?private=1"
                      style={{ color: accent.hex }}
                      className="rounded-lg px-2 py-1 text-[11px] font-bold underline-offset-2 hover:underline"
                    >
                      Add private repos
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${mood.pillHoverCls}`}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              </div>

              {repoError && (
                <p className="mt-2 text-[12px] font-semibold text-red-500">{repoError}</p>
              )}
              {!repos && !repoError && (
                <p className={`mt-2 flex items-center gap-2 text-[12px] ${mood.mutedTextCls}`}>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading your repositories
                </p>
              )}
              {repos && (
                <>
                  <div className={`mt-2.5 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${mood.subtleBorderCls}`}>
                    <Search className={`h-3.5 w-3.5 shrink-0 ${mood.mutedTextCls}`} />
                    <input
                      type="text"
                      value={repoQuery}
                      onChange={(e) => setRepoQuery(e.target.value)}
                      placeholder={`Search ${repos.length} repositories`}
                      aria-label="Search your repositories"
                      className="w-full bg-transparent text-[12px] outline-none"
                    />
                  </div>
                  <div className="mt-1.5 flex max-h-[168px] flex-col gap-0.5 overflow-y-auto">
                    {visibleRepos.length === 0 && (
                      <p className={`px-1 py-2 text-[12px] ${mood.mutedTextCls}`}>
                        No repository matches that search.
                      </p>
                    )}
                    {visibleRepos.map((r) => {
                      const selected = repoUrl === `https://github.com/${r.fullName}`;
                      return (
                        <button
                          key={r.fullName}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setRepoUrl(`https://github.com/${r.fullName}`)}
                          style={
                            selected
                              ? { borderColor: accent.hex, backgroundColor: accent.glowRgba }
                              : undefined
                          }
                          className={`flex items-center justify-between gap-2 rounded-lg border border-transparent px-2.5 py-1.5 text-left transition ${
                            selected ? "" : mood.pillHoverCls
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            {r.private && (
                              <Lock className={`h-3 w-3 shrink-0 ${mood.mutedTextCls}`} aria-label="Private" />
                            )}
                            <span className="truncate font-mono text-[12px] font-semibold">
                              {r.fullName}
                            </span>
                          </span>
                          {r.language && (
                            <span className={`shrink-0 text-[10px] ${mood.mutedTextCls}`}>
                              {r.language}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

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

          <div className={`rounded-xl border p-3 ${mood.innerSurfaceCls}`}>
            <label
              htmlFor="import-traffic-level"
              className="block text-[12px] font-bold"
            >
              How busy is it today?
            </label>
            <p className={`mt-0.5 text-[11px] ${mood.mutedTextCls}`}>
              A repo shows how the system is built, not how much traffic it gets. Your answer sets
              the starting load and the size of every stress test.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select
                id="import-traffic-level"
                value={trafficLevel}
                onChange={(e) => setTrafficLevel(e.target.value)}
                className={`rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold outline-none ${mood.innerSurfaceCls}`}
              >
                {TRAFFIC_LEVELS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              {trafficLevel === "custom" && (
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={customRps}
                  onChange={(e) => setCustomRps(e.target.value)}
                  placeholder="e.g. 35"
                  aria-label="Peak requests per second"
                  className={`w-28 rounded-lg border px-2.5 py-1.5 font-mono text-[12px] outline-none ${mood.innerSurfaceCls}`}
                />
              )}
              <span className={`text-[11px] ${mood.mutedTextCls}`}>
                {TRAFFIC_LEVELS.find((t) => t.value === trafficLevel)?.hint}
              </span>
            </div>
          </div>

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
              Import and keep
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
