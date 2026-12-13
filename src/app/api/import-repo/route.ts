import { NextRequest } from "next/server";
import { validateOpenUIProgram } from "@/lib/openui/guard";

export const runtime = "nodejs";

interface RepoCacheEntry {
  ts: number;
  payload: unknown;
}

const repoCache = new Map<string, RepoCacheEntry>();
const CACHE_TTL_MS = 15 * 60 * 1000;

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

async function fetchRawFile(owner: string, repo: string, filePath: string): Promise<string | null> {
  const branches = ["main", "master"];
  const headers: Record<string, string> = { "User-Agent": "faultline-openui" };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  for (const branch of branches) {
    try {
      const url = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        return await res.text();
      }
    } catch {
      // Try next branch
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
  hitRate?: number;
  costPerUnit: number;
}

function buildProgramFromManifests(
  repoName: string,
  blobs: Array<{ file: string; text: string }>
): { program: string; detectedSummary: string[]; filesScanned: string[] } {
  const combined = blobs.map((b) => b.text.toLowerCase()).join("\n");
  const filesScanned = blobs.map((b) => b.file);
  const detectedSummary: string[] = [];

  const nodes: DetectedNode[] = [
    {
      id: "gw",
      label: "Edge Ingress",
      kind: combined.includes("cloudflare") || combined.includes("vercel") ? "cdn" : "gateway",
      category: "service",
      replicas: 2,
      capacityRps: 45000,
      baseLatencyMs: 9,
      costPerUnit: 160,
    },
    {
      id: "app",
      label: `${repoName.slice(0, 18)} App`,
      kind: "api",
      category: "service",
      replicas: 2,
      capacityRps: 5500,
      baseLatencyMs: 22,
      costPerUnit: 180,
    },
  ];

  if (combined.includes("next") || combined.includes("react")) {
    detectedSummary.push("Next.js / React App");
  } else if (combined.includes("fastapi") || combined.includes("flask") || combined.includes("django")) {
    detectedSummary.push("Python Web Backend");
  } else if (combined.includes("express") || combined.includes("hono") || combined.includes("fastify")) {
    detectedSummary.push("Node API Server");
  } else {
    detectedSummary.push("Application Service");
  }

  const edges: Array<{ from: string; to: string; proto: string; pct: number; cb: boolean }> = [
    { from: "gw", to: "app", proto: "http", pct: 1.0, cb: false },
  ];

  if (
    combined.includes("redis") ||
    combined.includes("upstash") ||
    combined.includes("ioredis")
  ) {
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
    edges.push({ from: "app", to: "redis", proto: "tcp", pct: 0.85, cb: true });
  }

  if (
    combined.includes("kafka") ||
    combined.includes("bullmq") ||
    combined.includes("rabbitmq") ||
    combined.includes("celery")
  ) {
    detectedSummary.push("Async Queue / Worker");
    nodes.push({
      id: "queue",
      label: "Async Job Queue",
      kind: "kafka",
      category: "data",
      replicas: 2,
      capacityRps: 80000,
      baseLatencyMs: 6,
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
      costPerUnit: 140,
    });
    edges.push({ from: "app", to: "queue", proto: "async", pct: 0.45, cb: false });
    edges.push({ from: "queue", to: "worker", proto: "stream", pct: 1.0, cb: false });
  }

  if (
    combined.includes("postgres") ||
    combined.includes("prisma") ||
    combined.includes("drizzle") ||
    combined.includes("supabase") ||
    combined.includes("mysql") ||
    combined.includes("sqlite")
  ) {
    detectedSummary.push("Relational Database");
    nodes.push({
      id: "db",
      label: "Primary Database",
      kind: "postgres",
      category: "data",
      replicas: 1,
      capacityRps: 9000,
      baseLatencyMs: 16,
      costPerUnit: 520,
    });
    const sourceForDb = nodes.some((n) => n.id === "redis") ? "redis" : "app";
    edges.push({
      from: sourceForDb,
      to: "db",
      proto: "sql",
      pct: sourceForDb === "redis" ? 1.0 : 0.9,
      cb: false,
    });
  }

  if (
    combined.includes("openai") ||
    combined.includes("openui") ||
    combined.includes("thesys") ||
    combined.includes("anthropic") ||
    combined.includes("nebius") ||
    combined.includes("langchain")
  ) {
    detectedSummary.push("LLM / OpenUI Inference");
    nodes.push({
      id: "llm",
      label: "LLM / OpenUI Gateway",
      kind: "llm",
      category: "service",
      replicas: 2,
      capacityRps: 1800,
      baseLatencyMs: 185,
      costPerUnit: 650,
    });
    edges.push({ from: "app", to: "llm", proto: "stream", pct: 0.5, cb: false });
  }

  if (combined.includes("qdrant") || combined.includes("pinecone") || combined.includes("pgvector")) {
    detectedSummary.push("Vector Store");
    nodes.push({
      id: "vec",
      label: "Vector Index",
      kind: "vector_db",
      category: "data",
      replicas: 1,
      capacityRps: 12000,
      baseLatencyMs: 18,
      costPerUnit: 350,
    });
    edges.push({ from: "app", to: "vec", proto: "grpc", pct: 0.4, cb: false });
  }

  if (combined.includes("stripe") || combined.includes("twilio") || combined.includes("resend")) {
    detectedSummary.push("External SaaS API");
    nodes.push({
      id: "ext",
      label: "External Webhook/API",
      kind: "external",
      category: "service",
      replicas: 1,
      capacityRps: 14000,
      baseLatencyMs: 110,
      costPerUnit: 0,
    });
    edges.push({ from: "app", to: "ext", proto: "http", pct: 0.25, cb: false });
  }

  // Ensure at least a fallback datastore if repo is frontend/library only
  if (nodes.length === 2) {
    detectedSummary.push("Static Asset Store / API");
    nodes.push({
      id: "s3",
      label: "Asset & Registry Store",
      kind: "s3",
      category: "data",
      replicas: 1,
      capacityRps: 90000,
      baseLatencyMs: 18,
      costPerUnit: 120,
    });
    edges.push({ from: "app", to: "s3", proto: "http", pct: 0.7, cb: true });
  }

  const faultTarget =
    nodes.find((n) => n.kind === "postgres") ??
    nodes.find((n) => n.kind === "llm") ??
    nodes[nodes.length - 1];
  const secondaryTarget =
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
    return `${n.id} = DataNode(${JSON.stringify(n.id)}, ${JSON.stringify(n.label)}, ${JSON.stringify(n.kind)}, ${n.replicas}, ${n.capacityRps}, ${n.baseLatencyMs}, ${n.hitRate ?? 0}, ${n.costPerUnit})`;
  });

  const edgeLines = edges.map(
    (e, i) =>
      `e${i + 1} = Edge(${JSON.stringify(e.from)}, ${JSON.stringify(e.to)}, ${JSON.stringify(e.proto)}, ${e.pct}, "exp_backoff", ${e.cb})`
  );

  const brk2Type = secondaryTarget.kind === "redis" ? "cache_flush" : "latency";
  const brk2Label =
    secondaryTarget.kind === "redis"
      ? `Flush ${secondaryTarget.label}`
      : `${secondaryTarget.label} +1.8s Lag`;

  const program = `root = Topology(${JSON.stringify(`Repo: ${repoName}`)}, ${JSON.stringify(`Scanned ${filesScanned.join(", ") || "manifest"}`)}, [${nodeRefs.join(", ")}], [${edgeRefs.join(", ")}], [dial, repApp, brkMain, brkSec], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
$rps = 8000
$repApp = 2
$killMain = false
$lagSec = false
${nodeLines.join("\n")}
${edgeLines.join("\n")}
dial = TrafficDial("rps", "Repo Traffic Load (RPS)", 500, 100000, 500, $rps)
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
alert = err > 1 || p99 > 600 ? FaultCallout("danger", "Bottleneck on " + @BottleneckNode($rps, mask), "Repo stack saturation detected.", "⚡ Auto-Harden Stack", @ToAssistant("Harden the saturated bottleneck in this repository architecture with caching, read replicas, or circuit breakers", {rps: $rps})) : null
btnGauntlet = FixButton("Run 5-Stage Chaos Gauntlet", "primary", @RunGauntlet())`;

  return { program, detectedSummary, filesScanned };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      repoUrl?: string;
      composeText?: string;
    };

    const blobs: Array<{ file: string; text: string }> = [];
    let titleName = "Custom Stack";

    if (body.composeText?.trim()) {
      blobs.push({ file: "pasted-manifest", text: body.composeText.trim() });
      titleName = "Imported Compose / Package";
    } else if (body.repoUrl?.trim()) {
      const slug = parseGitHubSlug(body.repoUrl);
      if (!slug) {
        return Response.json(
          { error: "Enter a valid GitHub repo URL (e.g. https://github.com/thesysdev/openui) or owner/repo." },
          { status: 400 }
        );
      }
      const key = `${slug.owner}/${slug.repo}`.toLowerCase();
      const cached = repoCache.get(key);
      if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
        return Response.json(cached.payload);
      }

      titleName = `${slug.owner}/${slug.repo}`;
      const candidateFiles = [
        "docker-compose.yml",
        "docker-compose.yaml",
        "compose.yml",
        "package.json",
        "requirements.txt",
        "pyproject.toml",
        "go.mod",
        "Cargo.toml",
        "wrangler.jsonc",
        "prisma/schema.prisma",
      ];

      const fetched = await Promise.all(
        candidateFiles.map(async (f) => ({
          file: f,
          text: await fetchRawFile(slug.owner, slug.repo, f),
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
            error: `Could not read public manifest files from ${titleName}. Verify the repository is public or paste your docker-compose.yml / package.json directly.`,
          },
          { status: 404 }
        );
      }

      const built = buildProgramFromManifests(titleName, blobs);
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
      };
      repoCache.set(key, { ts: Date.now(), payload });
      return Response.json(payload);
    } else {
      return Response.json(
        { error: "Provide either a GitHub repo URL or manifest text." },
        { status: 400 }
      );
    }

    const built = buildProgramFromManifests(titleName, blobs);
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
