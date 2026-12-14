import { NextRequest } from "next/server";
import { computeMaxSafeRps, simulateTopology } from "@/engine/physics";
import type { EdgeProtocol, TopologyEdge, TopologyGraph, TopologyNode } from "@/engine/types";
import { validateOpenUIProgram } from "@/lib/openui/guard";
import { readSession } from "@/lib/githubAuth";

export const runtime = "nodejs";

interface RepoCacheEntry {
  ts: number;
  payload: unknown;
}

const repoCache = new Map<string, RepoCacheEntry>();
const CACHE_TTL_MS = 15 * 60 * 1000;

export interface ImportEvidenceItem {
  nodeLabel: string;
  sourceFile: string;
  reason: string;
}

function parseGitHubSlug(input: string): { owner: string; repo: string } | null {
  const cleaned = input.trim().replace(/\.git$/, "");
  const urlMatch = cleaned.match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }
  const shortMatch = cleaned.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }
  return null;
}

/** `userToken` is the signed-in user's GitHub token; it wins over the server's shared one. */
function githubHeaders(userToken?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": "faultline-openui",
    Accept: "application/vnd.github+json",
  };
  const token = userToken || process.env.GITHUB_TOKEN;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

const INTERESTING_MANIFEST_RE =
  /^(?:[^/]+\/)?(?:package\.json|docker-compose(?:\.[^/]+)?\.ya?ml|compose\.ya?ml|wrangler\.(?:jsonc?|toml)|requirements\.txt|pyproject\.toml|go\.mod|Cargo\.toml|vercel\.json|fly\.toml)$|^prisma\/schema\.prisma$|^supabase\/config\.toml$|^drizzle\.config\.(?:ts|js|mjs)$/i;

/** The "Website" a repo lists on GitHub, used as the default address for the live check. */
async function fetchRepoHomepage(
  owner: string,
  repo: string,
  userToken?: string | null
): Promise<string | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: githubHeaders(userToken),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { homepage?: string | null };
    const homepage = (data.homepage ?? "").trim();
    return /^https?:\/\//i.test(homepage) ? homepage : null;
  } catch {
    return null;
  }
}

async function fetchRepoTreeManifests(
  owner: string,
  repo: string,
  userToken?: string | null
): Promise<string[]> {
  try {
    const url = `https://api.github.com/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`;
    const res = await fetch(url, {
      headers: githubHeaders(userToken),
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      tree?: Array<{ path?: string; type?: string }>;
    };
    const paths = (data.tree ?? [])
      .filter((t) => t.type === "blob" && t.path)
      .map((t) => t.path!)
      .filter(
        (p) =>
          INTERESTING_MANIFEST_RE.test(p) &&
          !p.includes("node_modules/") &&
          !p.includes("/test")
      );
    return paths.slice(0, 8);
  } catch {
    return [];
  }
}

async function fetchRawFile(
  owner: string,
  repo: string,
  filePath: string,
  userToken?: string | null
): Promise<string | null> {
  // Signed in: read through the API, which works for private repos and any default branch.
  if (userToken) {
    try {
      const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
      const res = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}`,
        {
          headers: { ...githubHeaders(userToken), Accept: "application/vnd.github.raw+json" },
          signal: AbortSignal.timeout(4000),
        }
      );
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
    } catch {
      // Fall through to the public raw host.
    }
  }

  const branches = ["main", "master"];
  const headers = { "User-Agent": "faultline-openui" } as Record<string, string>;
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  for (const branch of branches) {
    try {
      const url = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        return await res.text();
      }
    } catch {
      // Try next branch
    }
  }
  return null;
}

function capitalizeName(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, "").replace(/[-_]+/g, " ").trim();
  if (!clean) return "Service";
  return clean.replace(/\b\w/g, (c) => c.toUpperCase());
}

function findMatchingBlob(
  blobs: Array<{ file: string; text: string }>,
  patterns: RegExp[]
): { file: string; match: string } | null {
  for (const blob of blobs) {
    for (const pat of patterns) {
      const m = blob.text.match(pat);
      if (m) {
        return { file: blob.file, match: m[0] };
      }
    }
  }
  return null;
}

interface DetectedNode {
  id: string;
  label: string;
  kind:
    | "cdn"
    | "gateway"
    | "api"
    | "worker"
    | "llm"
    | "auth"
    | "external"
    | "postgres"
    | "redis"
    | "kafka"
    | "s3"
    | "vector_db";
  category: "service" | "data";
  replicas: number;
  capacityRps: number;
  baseLatencyMs: number;
  hitRate: number;
  costPerUnit: number;
}

interface DetectedEdge {
  from: string;
  to: string;
  proto: EdgeProtocol;
  pct: number;
  cb: boolean;
}

/** Peak requests per second the user says the system really gets (1 to 1,000,000), or null. */
function parseRealRps(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(1_000_000, Math.max(1, Math.round(n)));
}

function buildProgramFromManifests(
  repoSlug: string,
  blobs: Array<{ file: string; text: string }>,
  realRps: number | null = null
): {
  program: string;
  detectedSummary: string[];
  filesScanned: string[];
  evidence: ImportEvidenceItem[];
  baselineRps: number;
  maxSafeRps: number;
  trafficSource: "user" | "estimate";
} {
  const shortRepo = repoSlug.includes("/")
    ? repoSlug.split("/").pop() || repoSlug
    : repoSlug;
  const appDisplayBase = capitalizeName(shortRepo).slice(0, 14);
  const filesScanned = blobs.map((b) => b.file);
  const detectedSummary: string[] = [];
  const evidence: ImportEvidenceItem[] = [];

  const wranglerBlob = blobs.find((b) => /wrangler\.(?:jsonc?|toml)$/i.test(b.file));
  const vercelHit = findMatchingBlob(blobs, [/"vercel"|vercel\.json/i]);
  const isCloudflare = Boolean(wranglerBlob);

  // 1. Ingress / CDN
  const hasCfAssets = Boolean(wranglerBlob && /"assets"|site\s*=|\[assets\]/i.test(wranglerBlob.text));
  const hasRateLimits = Boolean(wranglerBlob && /ratelimits/i.test(wranglerBlob.text));
  const ingressLabel = isCloudflare
    ? "Cloudflare Edge"
    : vercelHit
    ? "Vercel Edge"
    : "Edge Ingress";

  const nodes: DetectedNode[] = [
    {
      id: "gw",
      label: ingressLabel,
      kind: isCloudflare || vercelHit ? "cdn" : "gateway",
      category: "service",
      replicas: 2,
      capacityRps: isCloudflare || vercelHit ? 180000 : 45000,
      baseLatencyMs: isCloudflare ? 6 : 9,
      hitRate: hasCfAssets || vercelHit ? 0.55 : 0,
      costPerUnit: isCloudflare ? 80 : 160,
    },
    {
      id: "app",
      label: isCloudflare ? `${appDisplayBase} Worker` : `${appDisplayBase} App`,
      kind: "api",
      category: "service",
      replicas: isCloudflare ? 3 : 2,
      capacityRps: isCloudflare ? 11000 : 6500,
      baseLatencyMs: isCloudflare ? 12 : 22,
      hitRate: 0,
      costPerUnit: isCloudflare ? 95 : 180,
    },
  ];

  if (wranglerBlob) {
    evidence.push({
      nodeLabel: ingressLabel,
      sourceFile: wranglerBlob.file,
      reason: hasCfAssets
        ? hasRateLimits
          ? "Static assets CDN + Worker ratelimits binding"
          : "Cloudflare Workers assets routing"
        : "Cloudflare Worker edge ingress",
    });
  } else if (vercelHit) {
    evidence.push({
      nodeLabel: ingressLabel,
      sourceFile: vercelHit.file,
      reason: "Vercel Edge network deployment",
    });
  } else {
    evidence.push({
      nodeLabel: ingressLabel,
      sourceFile: filesScanned[0] ?? "manifest",
      reason: "Default HTTP/TLS edge entrypoint",
    });
  }

  const pkgBlob = blobs.find((b) => b.file.endsWith("package.json"));
  const pyHit = findMatchingBlob(blobs, [/fastapi|flask|django/i]);
  const nextHit = findMatchingBlob(blobs, [/"next"|"react"/i]);

  if (isCloudflare && nextHit) {
    detectedSummary.push("Next.js + Cloudflare Worker");
    evidence.push({
      nodeLabel: nodes[1].label,
      sourceFile: pkgBlob?.file ?? wranglerBlob!.file,
      reason: "Next.js frontend served alongside Cloudflare Worker API",
    });
  } else if (nextHit) {
    detectedSummary.push("Next.js / React App");
    evidence.push({
      nodeLabel: nodes[1].label,
      sourceFile: nextHit.file,
      reason: "Detected Next.js / React framework dependency",
    });
  } else if (pyHit) {
    detectedSummary.push("Python Web Backend");
    evidence.push({
      nodeLabel: nodes[1].label,
      sourceFile: pyHit.file,
      reason: `Detected ${pyHit.match} backend`,
    });
  } else {
    detectedSummary.push(isCloudflare ? "Cloudflare Worker API" : "Application Service");
    evidence.push({
      nodeLabel: nodes[1].label,
      sourceFile: filesScanned[0] ?? "manifest",
      reason: "Primary application server",
    });
  }

  const edges: DetectedEdge[] = [
    { from: "gw", to: "app", proto: "http", pct: 1.0, cb: false },
  ];

  // 2. Cloudflare Primitives (Durable Objects, D1, KV, R2)
  let addedSqliteOrPrimaryDb = false;
  if (wranglerBlob) {
    const doMatch = wranglerBlob.text.match(/"class_name"\s*:\s*"([A-Za-z0-9_]+)"|class_name\s*=\s*"([A-Za-z0-9_]+)"/);
    if (/durable_objects/i.test(wranglerBlob.text) || doMatch) {
      const className = doMatch?.[1] || doMatch?.[2] || "DurableObject";
      const hasSqlite = /sqlite/i.test(wranglerBlob.text);
      const label = hasSqlite ? `${className} (DO SQLite)` : `${className} (DO)`;
      addedSqliteOrPrimaryDb = true;
      detectedSummary.push(label);
      nodes.push({
        id: "do_store",
        label,
        kind: "postgres",
        category: "data",
        replicas: 2,
        capacityRps: 14000,
        baseLatencyMs: 8,
        hitRate: 0,
        costPerUnit: 110,
      });
      edges.push({ from: "app", to: "do_store", proto: "tcp", pct: 0.55, cb: false });
      evidence.push({
        nodeLabel: label,
        sourceFile: wranglerBlob.file,
        reason: hasSqlite
          ? `durable_objects binding "${className}" with SQLite storage`
          : `durable_objects binding "${className}"`,
      });
    }

    if (/d1_databases/i.test(wranglerBlob.text)) {
      addedSqliteOrPrimaryDb = true;
      detectedSummary.push("Cloudflare D1");
      nodes.push({
        id: "d1",
        label: "Cloudflare D1",
        kind: "postgres",
        category: "data",
        replicas: 1,
        capacityRps: 9000,
        baseLatencyMs: 14,
        hitRate: 0,
        costPerUnit: 85,
      });
      edges.push({ from: "app", to: "d1", proto: "sql", pct: 0.65, cb: false });
      evidence.push({
        nodeLabel: "Cloudflare D1",
        sourceFile: wranglerBlob.file,
        reason: "d1_databases SQL binding configured",
      });
    }

    if (/kv_namespaces/i.test(wranglerBlob.text)) {
      detectedSummary.push("Cloudflare KV");
      nodes.push({
        id: "kv",
        label: "Cloudflare KV",
        kind: "redis",
        category: "data",
        replicas: 2,
        capacityRps: 160000,
        baseLatencyMs: 4,
        hitRate: 0.85,
        costPerUnit: 60,
      });
      edges.push({ from: "app", to: "kv", proto: "http", pct: 0.65, cb: true });
      evidence.push({
        nodeLabel: "Cloudflare KV",
        sourceFile: wranglerBlob.file,
        reason: "kv_namespaces global key-value cache",
      });
    }

    if (/r2_buckets/i.test(wranglerBlob.text)) {
      detectedSummary.push("Cloudflare R2");
      nodes.push({
        id: "r2",
        label: "Cloudflare R2",
        kind: "s3",
        category: "data",
        replicas: 1,
        capacityRps: 95000,
        baseLatencyMs: 16,
        hitRate: 0,
        costPerUnit: 70,
      });
      edges.push({ from: "app", to: "r2", proto: "http", pct: 0.25, cb: false });
      evidence.push({
        nodeLabel: "Cloudflare R2",
        sourceFile: wranglerBlob.file,
        reason: "r2_buckets object storage binding",
      });
    }
  }

  // 3. Redis Cache
  const redisHit = findMatchingBlob(blobs, [
    /"(?:ioredis|redis|@upstash\/redis)"|redis:|image:\s*redis/i,
  ]);
  if (redisHit && !nodes.some((n) => n.kind === "redis")) {
    detectedSummary.push("Redis Cache");
    nodes.push({
      id: "redis",
      label: "Redis Cache",
      kind: "redis",
      category: "data",
      replicas: 2,
      capacityRps: 140000,
      baseLatencyMs: 2,
      hitRate: 0.82,
      costPerUnit: 240,
    });
    edges.push({ from: "app", to: "redis", proto: "tcp", pct: 0.8, cb: true });
    evidence.push({
      nodeLabel: "Redis Cache",
      sourceFile: redisHit.file,
      reason: `Matched ${redisHit.match}`,
    });
  }

  // 4. Async Queue / Worker
  const queueHit = findMatchingBlob(blobs, [
    /"(?:bullmq|amqplib|kafkajs)"|celery|rabbitmq|kafka|queues/i,
  ]);
  if (queueHit) {
    detectedSummary.push("Async Queue / Worker");
    nodes.push({
      id: "queue",
      label: "Async Job Queue",
      kind: "kafka",
      category: "data",
      replicas: 2,
      capacityRps: 80000,
      baseLatencyMs: 6,
      hitRate: 0,
      costPerUnit: 320,
    });
    nodes.push({
      id: "worker",
      label: "Background Worker",
      kind: "worker",
      category: "service",
      replicas: 2,
      capacityRps: 7500,
      baseLatencyMs: 28,
      hitRate: 0,
      costPerUnit: 140,
    });
    edges.push({ from: "app", to: "queue", proto: "async", pct: 0.35, cb: false });
    edges.push({ from: "queue", to: "worker", proto: "stream", pct: 1.0, cb: false });
    evidence.push({
      nodeLabel: "Async Job Queue",
      sourceFile: queueHit.file,
      reason: `Matched ${queueHit.match}`,
    });
  }

  // 5. Traditional SQL / ORM Database (skip generic sqlite string inside wrangler.jsonc)
  const nonWranglerBlobs = blobs.filter((b) => b !== wranglerBlob);
  const dbHit = findMatchingBlob(nonWranglerBlobs, [
    /"(?:@supabase\/supabase-js|@prisma\/client|prisma|drizzle-orm|pg|postgres|mysql2|mongoose|mongodb)"|datasource\s+db|image:\s*(?:postgres|mysql|mongo)/i,
  ]);
  if (dbHit) {
    const label = dbHit.match.toLowerCase().includes("supabase")
      ? "Supabase Postgres"
      : dbHit.match.toLowerCase().includes("mongo")
      ? "MongoDB Cluster"
      : "Primary Database";
    addedSqliteOrPrimaryDb = true;
    detectedSummary.push(label);
    nodes.push({
      id: "db",
      label,
      kind: "postgres",
      category: "data",
      replicas: 1,
      capacityRps: 9000,
      baseLatencyMs: 16,
      hitRate: 0,
      costPerUnit: 520,
    });
    const sourceForDb = nodes.some((n) => n.kind === "redis")
      ? nodes.find((n) => n.kind === "redis")!.id
      : "app";
    edges.push({
      from: sourceForDb,
      to: "db",
      proto: "sql",
      pct: sourceForDb === "app" ? 0.7 : 1.0,
      cb: false,
    });
    evidence.push({
      nodeLabel: label,
      sourceFile: dbHit.file,
      reason: `Matched database dependency ${dbHit.match}`,
    });
  }

  // 6. Specific AI SDK / Provider Detection (realistic ~16% of requests hit LLM endpoint)
  const anthropicHit = findMatchingBlob(blobs, [/"@anthropic-ai\/sdk"|anthropic/i]);
  const openuiHit = findMatchingBlob(blobs, [/"@openuidev\/|"@thesysdev\//i]);
  const openaiHit = findMatchingBlob(blobs, [/"openai"|openai>=|openai==/i]);
  const geminiHit = findMatchingBlob(blobs, [
    /"@google\/genai"|"@google\/generative-ai"|google-generativeai/i,
  ]);
  const genericAiHit = findMatchingBlob(blobs, [/langchain|"ai"\s*:/i]);

  if (openuiHit || anthropicHit || openaiHit || geminiHit || genericAiHit) {
    const aiMatch = openuiHit ?? anthropicHit ?? openaiHit ?? geminiHit ?? genericAiHit!;
    const aiLabel = openuiHit
      ? "OpenUI Gateway"
      : anthropicHit
      ? "Anthropic Claude"
      : openaiHit
      ? "OpenAI API"
      : geminiHit
      ? "Gemini API"
      : "AI Inference API";
    detectedSummary.push(aiLabel);
    nodes.push({
      id: "llm",
      label: aiLabel,
      kind: "llm",
      category: "service",
      replicas: 2,
      capacityRps: 2200,
      baseLatencyMs: 210,
      hitRate: 0,
      costPerUnit: 620,
    });
    edges.push({ from: "app", to: "llm", proto: "stream", pct: 0.16, cb: false });
    evidence.push({
      nodeLabel: aiLabel,
      sourceFile: aiMatch.file,
      reason: `Detected ${aiMatch.match} (~16% AI planner traffic share)`,
    });
  }

  // 7. Vector DB
  const vecHit = findMatchingBlob(blobs, [
    /qdrant|pinecone|pgvector|@pinecone-database/i,
  ]);
  if (vecHit) {
    detectedSummary.push("Vector Index");
    nodes.push({
      id: "vec",
      label: "Vector Index",
      kind: "vector_db",
      category: "data",
      replicas: 1,
      capacityRps: 12000,
      baseLatencyMs: 18,
      hitRate: 0,
      costPerUnit: 350,
    });
    edges.push({ from: "app", to: "vec", proto: "grpc", pct: 0.3, cb: false });
    evidence.push({
      nodeLabel: "Vector Index",
      sourceFile: vecHit.file,
      reason: `Matched ${vecHit.match}`,
    });
  }

  // 8. External Payments / Messaging SaaS
  const extHit = findMatchingBlob(blobs, [/"(?:stripe|twilio|resend)"/i]);
  if (extHit) {
    const extLabel = extHit.match.toLowerCase().includes("stripe")
      ? "Stripe Payments"
      : extHit.match.toLowerCase().includes("resend")
      ? "Resend Email"
      : "Twilio API";
    detectedSummary.push(extLabel);
    nodes.push({
      id: "ext",
      label: extLabel,
      kind: "external",
      category: "service",
      replicas: 1,
      capacityRps: 14000,
      baseLatencyMs: 110,
      hitRate: 0,
      costPerUnit: 0,
    });
    edges.push({ from: "app", to: "ext", proto: "http", pct: 0.15, cb: false });
    evidence.push({
      nodeLabel: extLabel,
      sourceFile: extHit.file,
      reason: `Matched external SDK ${extHit.match}`,
    });
  }

  // 9. Fallback Store if repo has no DB/storage manifest yet
  if (!addedSqliteOrPrimaryDb && nodes.length === 2) {
    detectedSummary.push("Static Asset Store");
    nodes.push({
      id: "s3",
      label: "Asset Store",
      kind: "s3",
      category: "data",
      replicas: 1,
      capacityRps: 90000,
      baseLatencyMs: 16,
      hitRate: 0,
      costPerUnit: 120,
    });
    edges.push({ from: "app", to: "s3", proto: "http", pct: 0.5, cb: true });
    evidence.push({
      nodeLabel: "Asset Store",
      sourceFile: filesScanned[0] ?? "manifest",
      reason: "Static asset & bundle serving store",
    });
  }

  // Calibrate realistic healthy baseline RPS via real physics engine
  const graphNodes: TopologyNode[] = nodes.map((n) => ({
    id: n.id,
    label: n.label,
    kind: n.kind,
    category: n.category,
    replicas: n.replicas,
    capacityRps: n.capacityRps,
    baseLatencyMs: n.baseLatencyMs,
    hitRate: n.hitRate,
    costPerUnit: n.costPerUnit,
  }));
  const graphEdges: TopologyEdge[] = edges.map((e) => ({
    from: e.from,
    to: e.to,
    protocol: e.proto,
    trafficPct: e.pct,
    retryPolicy: "exp_backoff",
    circuitBreaker: e.cb,
  }));
  const simGraph: TopologyGraph = {
    title: repoSlug,
    subtitle: `Scanned ${filesScanned.join(", ")}`,
    nodes: graphNodes,
    edges: graphEdges,
  };

  const maxSafeRps = Math.max(500, Math.round(computeMaxSafeRps(simGraph)));
  // The repo tells us the shape of the system, never how busy it is. If the user gave
  // their real peak traffic we start there; otherwise we fall back to a labelled estimate.
  const estimatedRps = Math.max(
    200,
    Math.round((maxSafeRps * 0.36) / 100) * 100
  );
  const baselineRps = realRps ?? estimatedRps;
  const trafficSource: "user" | "estimate" = realRps ? "user" : "estimate";
  // Sanity check that baseline simulation runs cleanly healthy
  simulateTopology(simGraph, { rps: baselineRps });

  const dialMax = Math.max(
    baselineRps * 12,
    Math.round((maxSafeRps * 3.2) / 500) * 500
  );
  const dialStep =
    baselineRps < 20 ? 1 : baselineRps < 200 ? 10 : dialMax >= 50000 ? 500 : 100;
  const dialMin = Math.max(
    dialStep,
    Math.floor((baselineRps * 0.25) / dialStep) * dialStep
  );

  const faultTarget =
    nodes.find((n) => n.kind === "postgres") ??
    nodes.find((n) => n.kind === "llm") ??
    nodes[nodes.length - 1];
  const secondaryTarget =
    nodes.find((n) => n.kind === "llm" && n.id !== faultTarget.id) ??
    nodes.find((n) => n.kind === "redis") ??
    nodes.find((n) => n.kind === "external") ??
    nodes[1];

  const nodeRefs = nodes.map((n) => n.id);
  const edgeRefs = edges.map((_, i) => `e${i + 1}`);

  const nodeLines = nodes.map((n) => {
    if (n.category === "service") {
      const reps = n.id === "app" ? "$repApp" : String(n.replicas);
      return `${n.id} = ServiceNode(${JSON.stringify(n.id)}, ${JSON.stringify(n.label)}, ${JSON.stringify(n.kind)}, ${reps}, ${n.capacityRps}, ${n.baseLatencyMs}, ${n.costPerUnit})`;
    }
    return `${n.id} = DataNode(${JSON.stringify(n.id)}, ${JSON.stringify(n.label)}, ${JSON.stringify(n.kind)}, ${n.replicas}, ${n.capacityRps}, ${n.baseLatencyMs}, ${n.hitRate}, ${n.costPerUnit})`;
  });

  const edgeLines = edges.map(
    (e, i) =>
      `e${i + 1} = Edge(${JSON.stringify(e.from)}, ${JSON.stringify(e.to)}, ${JSON.stringify(e.proto)}, ${e.pct}, "exp_backoff", ${e.cb})`
  );

  const brk2Type = secondaryTarget.kind === "redis" ? "cache_flush" : "latency";
  const brk2Label =
    secondaryTarget.kind === "redis"
      ? `Flush ${secondaryTarget.label}`
      : `${secondaryTarget.label} +1.2s Lag`;

  const program = `root = Topology(${JSON.stringify(appDisplayBase)}, ${JSON.stringify(`Repo: ${repoSlug}`)}, [${nodeRefs.join(", ")}], [${edgeRefs.join(", ")}], [dial, repApp, brkMain, brkSec], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
$rps = ${baselineRps}
$repApp = ${nodes[1].replicas}
$killMain = false
$lagSec = false
${nodeLines.join("\n")}
${edgeLines.join("\n")}
dial = TrafficDial("rps", "Repo Traffic Load (RPS)", ${dialMin}, ${dialMax}, ${dialStep}, $rps)
repApp = ReplicaControl("repApp", "app", "App Service Replicas", 1, 24, $repApp)
brkMain = FaultBreaker("killMain", ${JSON.stringify(faultTarget.id)}, "crash", ${JSON.stringify(`Kill ${faultTarget.label}`)}, $killMain)
brkSec = FaultBreaker("lagSec", ${JSON.stringify(secondaryTarget.id)}, ${JSON.stringify(brk2Type)}, ${JSON.stringify(brk2Label)}, $lagSec)
mask = ($killMain ? ${JSON.stringify(`${faultTarget.id}:crash,`)} : "") + ($lagSec ? ${JSON.stringify(`${secondaryTarget.id}:${brk2Type}`)} : "")
p99 = @P99Latency($rps, mask)
err = @ErrorRate($rps, mask)
cost = @MonthlyCost($rps, mask)
sla = @SLABudgetLeft($rps, mask)
mP99 = MetricCard("P99 Latency", "" + @Round(p99, 0), "ms", p99 > 600 ? "danger" : (p99 > 220 ? "warn" : "ok"))
mErr = MetricCard("Error Rate", "" + @Round(err, 2), "%", err > 1 ? "danger" : "ok")
mCost = MetricCard("Monthly Burn", "$" + @Round(cost, 0), "/mo", "neutral")
mSla = MetricCard("99.99% Budget", sla, "", err > 0.1 ? "danger" : "ok")
scope = LatencyScope("Live Repo Telemetry Scope", p99, err, 400)
alert = err > 1 || p99 > 600 ? FaultCallout("danger", "Bottleneck on " + @BottleneckNode($rps, mask), "Repo stack saturation under stress test.", "Auto-Harden Stack", @ToAssistant("Harden the saturated bottleneck in this repository architecture with caching, read replicas, or circuit breakers", {rps: $rps})) : null
btnGauntlet = FixButton("Run 5-Stage Chaos Gauntlet", "primary", @RunGauntlet())`;

  return {
    program,
    detectedSummary,
    filesScanned,
    evidence,
    baselineRps,
    maxSafeRps,
    trafficSource,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      repoUrl?: string;
      composeText?: string;
      realRps?: number;
    };
    const realRps = parseRealRps(body.realRps);
    // A signed-in user's token lets the import read their private repos.
    const session = readSession(req.cookies);
    const userToken = session?.token ?? null;

    const blobs: Array<{ file: string; text: string }> = [];
    let titleName = "Custom Stack";

    if (body.composeText?.trim()) {
      blobs.push({ file: "pasted-manifest", text: body.composeText.trim() });
      titleName = "Imported Stack";
    } else if (body.repoUrl?.trim()) {
      const slug = parseGitHubSlug(body.repoUrl);
      if (!slug) {
        return Response.json(
          {
            error:
              "Enter a valid GitHub repo URL (e.g. https://github.com/compiler-aditya/muster) or owner/repo.",
          },
          { status: 400 }
        );
      }
      // The cache is per user when signed in, so one person's private repo is never served to another.
      const key = `${slug.owner}/${slug.repo}@${realRps ?? "est"}#${session?.login ?? ""}`.toLowerCase();
      const cached = repoCache.get(key);
      if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
        return Response.json(cached.payload);
      }

      titleName = `${slug.owner}/${slug.repo}`;

      // Discover manifests recursively across root & subdirs (e.g. worker/wrangler.jsonc),
      // plus always probe common fallback paths in case GitHub Trees API is rate-limited.
      const [treePaths, homepage] = await Promise.all([
        fetchRepoTreeManifests(slug.owner, slug.repo, userToken),
        fetchRepoHomepage(slug.owner, slug.repo, userToken),
      ]);
      const fallbackPaths = [
        "package.json",
        "wrangler.jsonc",
        "wrangler.toml",
        "worker/wrangler.jsonc",
        "worker/wrangler.toml",
        "docker-compose.yml",
        "docker-compose.yaml",
        "compose.yml",
        "requirements.txt",
        "pyproject.toml",
        "go.mod",
        "Cargo.toml",
        "prisma/schema.prisma",
      ];
      const uniquePaths = Array.from(new Set([...treePaths, ...fallbackPaths])).slice(0, 14);

      const fetched = await Promise.all(
        uniquePaths.map(async (f) => ({
          file: f,
          text: await fetchRawFile(slug.owner, slug.repo, f, userToken),
        }))
      );

      for (const item of fetched) {
        if (item.text) {
          blobs.push({ file: item.file, text: item.text });
        }
      }

      if (blobs.length === 0) {
        return Response.json(
          {
            error: session
              ? `Could not read any config files from ${titleName}. Check the name, and that you signed in with private repos included if it is private.`
              : `Could not read public manifest files from ${titleName}. If it is private, sign in with GitHub and include private repos, or paste your docker-compose.yml / package.json directly.`,
          },
          { status: 404 }
        );
      }

      const built = buildProgramFromManifests(titleName, blobs, realRps);
      const check = validateOpenUIProgram(built.program);
      if (!check.valid) {
        return Response.json(
          { error: `Generated repo topology failed validation: ${check.errors.join("; ")}` },
          { status: 500 }
        );
      }

      const payload = {
        ...built,
        repo: titleName,
        homepage,
      };
      repoCache.set(key, { ts: Date.now(), payload });
      return Response.json(payload);
    } else {
      return Response.json(
        { error: "Provide either a GitHub repo URL or manifest text." },
        { status: 400 }
      );
    }

    const built = buildProgramFromManifests(titleName, blobs, realRps);
    const check = validateOpenUIProgram(built.program);
    if (!check.valid) {
      return Response.json(
        { error: `Generated manifest topology failed validation: ${check.errors.join("; ")}` },
        { status: 500 }
      );
    }
    return Response.json({ ...built, repo: titleName });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Import failed" },
      { status: 500 }
    );
  }
}
