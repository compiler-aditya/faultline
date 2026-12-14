/**
 * Live check: a handful of ordinary GET requests to a deployed URL, timed.
 * It is the one place Fault Line holds MEASURED numbers; everything else is modelled.
 * This file is pure (no network) so the URL rules can be unit-tested.
 */

export interface LiveCheckResult {
  /** What the user asked to measure. */
  url: string;
  /** Where it ended up after redirects. */
  finalUrl: string;
  /** True when every request got an answer below HTTP 400. */
  ok: boolean;
  /** Status of the last answered request, or null when nothing answered. */
  status: number | null;
  /** One entry per answered request: milliseconds until the full response arrived. */
  samplesMs: number[];
  /** Requests that timed out or could not connect. */
  failures: number;
  medianMs: number | null;
  fastestMs: number | null;
  slowestMs: number | null;
  /** Hosting hint from response headers, such as "cloudflare" or "Vercel". */
  server: string | null;
  /** Edge cache header, such as "HIT" or "MISS", when the host sends one. */
  cache: string | null;
  measuredAt: number;
  /** Set when nothing could be measured. */
  error?: string;
  /** True once the model's latencies were scaled to this measurement. */
  calibrated?: boolean;
}

export const LIVE_CHECK_SAMPLES = 6;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** True for addresses that must never be probed: loopback, private ranges, link-local, metadata. */
export function isPrivateAddress(address: string): boolean {
  const ip = address.trim().toLowerCase().replace(/^\[|\]$/g, "");

  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local and cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
    if (a >= 224) return true; // multicast and reserved
    return false;
  }

  if (ip.includes(":")) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) return true; // fe80::/10
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // fc00::/7
    const mapped = ip.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return false;
  }

  return true; // not an address we understand: refuse
}

const BLOCKED_HOST_SUFFIXES = [".local", ".localhost", ".internal", ".lan", ".home", ".corp"];

/**
 * Checks a user-supplied URL before any request is made.
 * Only public http(s) sites on the standard ports are allowed.
 */
export function parseProbeUrl(
  input: string
): { ok: true; url: URL } | { ok: false; error: string } {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Enter the address of your live site." };

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { ok: false, error: "That does not look like a web address." };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, error: "Only http and https addresses can be measured." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "Remove the username and password from the address." };
  }
  if (url.port && url.port !== "80" && url.port !== "443") {
    return { ok: false, error: "Only the standard web ports can be measured." };
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const isIpLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[") || host.includes(":");
  if (isIpLiteral) {
    return isPrivateAddress(host)
      ? { ok: false, error: "That address is private. Enter your public site address." }
      : { ok: true, url };
  }
  if (
    host === "localhost" ||
    !host.includes(".") ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    return {
      ok: false,
      error: "That address is not on the public internet. Enter your deployed site address.",
    };
  }

  return { ok: true, url };
}

/** Summarises raw timings into the result shape (shared by the server route and tests). */
export function summariseSamples(
  base: Pick<LiveCheckResult, "url" | "finalUrl" | "status" | "server" | "cache">,
  samplesMs: number[],
  statuses: number[],
  failures: number
): LiveCheckResult {
  const rounded = samplesMs.map((ms) => Math.max(1, Math.round(ms)));
  return {
    ...base,
    ok: failures === 0 && statuses.length > 0 && statuses.every((s) => s < 400),
    samplesMs: rounded,
    failures,
    medianMs: median(rounded),
    fastestMs: rounded.length ? Math.min(...rounded) : null,
    slowestMs: rounded.length ? Math.max(...rounded) : null,
    measuredAt: Date.now(),
  };
}
