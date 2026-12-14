import { lookup } from "node:dns/promises";
import { NextRequest } from "next/server";
import {
  LIVE_CHECK_SAMPLES,
  isPrivateAddress,
  parseProbeUrl,
  summariseSamples,
  type LiveCheckResult,
} from "@/lib/liveCheck";

export const runtime = "nodejs";

/**
 * Times a deployed site with a few ordinary GET requests, about what one visitor makes.
 * It is a measurement, never a load test: six requests, one after another.
 */

const REQUEST_TIMEOUT_MS = 8000;
const TOTAL_BUDGET_MS = 22000;
const GAP_MS = 200;
const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 1_500_000;

const RATE_LIMIT_MAX = 12;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const rateBuckets = new Map<string, number[]>();

function allowRequest(ip: string): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  return true;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Refuses hosts that resolve to this machine or a private network. */
async function assertPublicHost(hostname: string, checked: Set<string>): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (checked.has(host)) return;
  const addresses = await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error("That address is not on the public internet.");
  }
  checked.add(host);
}

interface TimedResponse {
  ms: number;
  status: number;
  finalUrl: URL;
  server: string | null;
  cache: string | null;
}

/** One GET, following a few redirects by hand so every hop is checked before it is contacted. */
async function timedGet(start: URL, checked: Set<string>): Promise<TimedResponse> {
  let current = start;
  const began = performance.now();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(current.hostname, checked);
    const res = await fetch(current, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      headers: {
        "user-agent": "FaultLine-LiveCheck/1.0",
        accept: "text/html,application/json;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location && hop < MAX_REDIRECTS) {
      await res.body?.cancel().catch(() => undefined);
      const next = parseProbeUrl(new URL(location, current).toString());
      if (!next.ok) throw new Error("The site redirected to an address that cannot be measured.");
      current = next.url;
      continue;
    }

    // Read the response (up to a cap) so the time covers the whole page, not only the headers.
    if (res.body) {
      const reader = res.body.getReader();
      let received = 0;
      while (received < MAX_BODY_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value?.byteLength ?? 0;
      }
      await reader.cancel().catch(() => undefined);
    }

    return {
      ms: performance.now() - began,
      status: res.status,
      finalUrl: current,
      server: res.headers.get("server") ?? res.headers.get("x-powered-by"),
      cache:
        res.headers.get("cf-cache-status") ??
        res.headers.get("x-vercel-cache") ??
        res.headers.get("x-cache"),
    };
  }
  throw new Error("The site redirected too many times.");
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const body = (await req.json().catch(() => ({}))) as { url?: string };

    const parsed = parseProbeUrl(body.url ?? "");
    if (!parsed.ok) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }
    if (!allowRequest(ip)) {
      return Response.json(
        { error: "Too many live checks in a row. Try again in a few minutes." },
        { status: 429 }
      );
    }

    const checked = new Set<string>();
    const samplesMs: number[] = [];
    const statuses: number[] = [];
    let failures = 0;
    let target = parsed.url;
    let last: TimedResponse | null = null;
    let firstError = "";
    const began = Date.now();

    for (let i = 0; i < LIVE_CHECK_SAMPLES; i++) {
      if (Date.now() - began > TOTAL_BUDGET_MS) break;
      try {
        const res = await timedGet(target, checked);
        samplesMs.push(res.ms);
        statuses.push(res.status);
        last = res;
        // Later requests go straight to the final page, so they time the page and not the redirect.
        target = res.finalUrl;
      } catch (err) {
        failures += 1;
        if (!firstError) {
          firstError =
            err instanceof Error && err.name === "TimeoutError"
              ? "The site did not answer within 8 seconds."
              : err instanceof Error && /public internet|cannot be measured|too many times/.test(err.message)
                ? err.message
                : "Could not connect to the site.";
        }
        // A refused or unreachable site will not start answering mid-check.
        if (samplesMs.length === 0 && failures >= 2) break;
      }
      if (i < LIVE_CHECK_SAMPLES - 1) await sleep(GAP_MS);
    }

    const result: LiveCheckResult = summariseSamples(
      {
        url: parsed.url.toString(),
        finalUrl: (last?.finalUrl ?? parsed.url).toString(),
        status: last?.status ?? null,
        server: last?.server ?? null,
        cache: last?.cache ?? null,
      },
      samplesMs,
      statuses,
      failures
    );
    if (samplesMs.length === 0) {
      result.error = firstError || "Could not reach the site.";
    }
    return Response.json(result);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Live check failed." },
      { status: 500 }
    );
  }
}
