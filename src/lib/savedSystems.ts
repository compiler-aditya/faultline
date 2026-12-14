import type { ImportRepoMeta } from "@/lib/openui/bridge";
import type { LiveCheckResult } from "@/lib/liveCheck";

/**
 * A system the user brought in (GitHub repo, pasted manifest, or AI-designed).
 * Saved in this browser until the user deletes it, so a refresh never loses it.
 */
export interface SavedSystem {
  id: string;
  name: string;
  source: "github" | "paste" | "ai";
  /** "owner/repo" for GitHub imports; re-importing the same repo updates the entry. */
  repo?: string;
  program: string;
  state: Record<string, unknown>;
  importMeta: ImportRepoMeta | null;
  /** Peak requests per second the user told us this system really gets. */
  realRps?: number;
  /** Address of the deployed site (from the repo's GitHub "Website" field or typed by the user). */
  liveUrl?: string;
  /** The latest measurement of that address. */
  live?: LiveCheckResult | null;
  createdAt: number;
  updatedAt: number;
}

const SYSTEMS_KEY = "faultline-systems-v1";
const ACTIVE_KEY = "faultline-active-v1";
const MAX_SYSTEMS = 30;

/** What was on screen last: a saved system or one of the built-in examples. */
export type ActiveRef =
  | { type: "system"; id: string }
  | { type: "preset"; id: string };

function isSavedSystem(value: unknown): value is SavedSystem {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.name === "string" &&
    typeof v.program === "string" &&
    v.program.trim().length > 0
  );
}

export function loadSavedSystems(): SavedSystem[] {
  try {
    const raw = window.localStorage.getItem(SYSTEMS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSavedSystem).map((s) => ({
      ...s,
      state: s.state && typeof s.state === "object" ? s.state : {},
      importMeta: s.importMeta ?? null,
    }));
  } catch {
    return [];
  }
}

export function persistSavedSystems(systems: SavedSystem[]): void {
  try {
    window.localStorage.setItem(
      SYSTEMS_KEY,
      JSON.stringify(systems.slice(0, MAX_SYSTEMS))
    );
  } catch {
    // Storage full or blocked: the system still works for this visit.
  }
}

export function loadActiveRef(): ActiveRef | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveRef>;
    if (
      (parsed.type === "system" || parsed.type === "preset") &&
      typeof parsed.id === "string"
    ) {
      return { type: parsed.type, id: parsed.id };
    }
    return null;
  } catch {
    return null;
  }
}

export function persistActiveRef(ref: ActiveRef): void {
  try {
    window.localStorage.setItem(ACTIVE_KEY, JSON.stringify(ref));
  } catch {
    // Ignore storage errors
  }
}

export function newSystemId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sys-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Newest first; a GitHub repo that is imported again replaces its old entry. */
export function upsertSystem(
  systems: SavedSystem[],
  next: SavedSystem
): SavedSystem[] {
  const rest = systems.filter(
    (s) => s.id !== next.id && !(next.repo && s.repo === next.repo)
  );
  return [next, ...rest].slice(0, MAX_SYSTEMS);
}
