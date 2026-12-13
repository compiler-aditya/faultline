import type { ElementNode, ParseResult } from "@openuidev/lang-core";
import { parseFaultMask, simulateTopology } from "@/engine/physics";
import type {
  DataKind,
  EdgeProtocol,
  FaultType,
  RetryPolicy,
  ServiceKind,
  SimulationResult,
  TopologyEdge,
  TopologyGraph,
  TopologyNode,
} from "@/engine/types";

const SERVICE_KINDS = new Set<string>([
  "cdn",
  "gateway",
  "api",
  "worker",
  "llm",
  "auth",
  "external",
]);
const DATA_KINDS = new Set<string>(["postgres", "redis", "kafka", "s3", "vector_db"]);
const PROTOCOLS = new Set<string>(["http", "grpc", "sql", "tcp", "async", "stream"]);
const RETRIES = new Set<string>(["none", "fixed", "exp_backoff"]);

let currentGraph: TopologyGraph = {
  title: "FAULTLINE",
  subtitle: "Awaiting topology",
  nodes: [],
  edges: [],
};

let currentCanvasFaults: Record<string, FaultType> = {};
let currentCanvasReplicas: Record<string, number> = {};

export function setActiveGraph(graph: TopologyGraph) {
  currentGraph = graph;
}

export function getActiveGraph(): TopologyGraph {
  return currentGraph;
}

export function setActiveCanvasOverrides(
  faults: Record<string, FaultType>,
  replicas: Record<string, number>
) {
  currentCanvasFaults = faults;
  currentCanvasReplicas = replicas;
}

export function getActiveCanvasOverrides() {
  return {
    faults: currentCanvasFaults,
    replicas: currentCanvasReplicas,
  };
}

function resolvePropValue(val: unknown, vars: Record<string, unknown>): unknown {
  if (
    val &&
    typeof val === "object" &&
    "k" in val &&
    (val as { k?: string }).k === "StateRef" &&
    "n" in val
  ) {
    const varName = (val as { n: string }).n;
    return varName in vars ? vars[varName] : undefined;
  }
  return val;
}

function toNum(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function extractGraphFromElements(
  title: unknown,
  subtitle: unknown,
  nodeElements: unknown,
  edgeElements: unknown,
  vars: Record<string, unknown> = {}
): TopologyGraph {
  const nodes: TopologyNode[] = [];
  const edges: TopologyEdge[] = [];

  const rawNodes = Array.isArray(nodeElements) ? nodeElements : [];
  for (const item of rawNodes) {
    if (!item || typeof item !== "object") continue;
    const el = item as ElementNode;
    if (el.type !== "element") continue;
    const p = el.props ?? {};

    const id = String(resolvePropValue(p.id, vars) ?? "").trim();
    if (!id) continue;

    if (el.typeName === "ServiceNode") {
      const kindRaw = String(resolvePropValue(p.kind, vars) ?? "api");
      const kind: ServiceKind = SERVICE_KINDS.has(kindRaw)
        ? (kindRaw as ServiceKind)
        : "api";
      nodes.push({
        id,
        label: String(resolvePropValue(p.label, vars) ?? id),
        kind,
        category: "service",
        replicas: Math.max(1, Math.round(toNum(resolvePropValue(p.replicas, vars), 1))),
        capacityRps: Math.max(50, toNum(resolvePropValue(p.capacityRps, vars), 5000)),
        baseLatencyMs: Math.max(1, toNum(resolvePropValue(p.baseLatencyMs, vars), 15)),
        costPerUnit: Math.max(0, toNum(resolvePropValue(p.costPerUnit, vars), 150)),
        hitRate: kind === "cdn" ? 0.65 : 0,
        region: p.region ? String(resolvePropValue(p.region, vars)) : undefined,
      });
    } else if (el.typeName === "DataNode") {
      const kindRaw = String(resolvePropValue(p.kind, vars) ?? "postgres");
      const kind: DataKind = DATA_KINDS.has(kindRaw)
        ? (kindRaw as DataKind)
        : "postgres";
      const defaultHit = kind === "redis" ? 0.85 : 0;
      const hitRaw = resolvePropValue(p.hitRate, vars);
      nodes.push({
        id,
        label: String(resolvePropValue(p.label, vars) ?? id),
        kind,
        category: "data",
        replicas: Math.max(1, Math.round(toNum(resolvePropValue(p.replicas, vars), 1))),
        capacityRps: Math.max(50, toNum(resolvePropValue(p.capacityRps, vars), 8000)),
        baseLatencyMs: Math.max(1, toNum(resolvePropValue(p.baseLatencyMs, vars), 12)),
        hitRate: Math.max(0, Math.min(0.99, toNum(hitRaw, defaultHit))),
        costPerUnit: Math.max(0, toNum(resolvePropValue(p.costPerUnit, vars), 400)),
      });
    }
  }

  const rawEdges = Array.isArray(edgeElements) ? edgeElements : [];
  for (const item of rawEdges) {
    if (!item || typeof item !== "object") continue;
    const el = item as ElementNode;
    if (el.type !== "element" || el.typeName !== "Edge") continue;
    const p = el.props ?? {};
    const from = String(resolvePropValue(p.from, vars) ?? "").trim();
    const to = String(resolvePropValue(p.to, vars) ?? "").trim();
    if (!from || !to) continue;

    const protoRaw = String(resolvePropValue(p.protocol, vars) ?? "http");
    const protocol: EdgeProtocol = PROTOCOLS.has(protoRaw)
      ? (protoRaw as EdgeProtocol)
      : "http";
    const retryRaw = String(resolvePropValue(p.retryPolicy, vars) ?? "none");
    const retryPolicy: RetryPolicy = RETRIES.has(retryRaw)
      ? (retryRaw as RetryPolicy)
      : "none";

    edges.push({
      from,
      to,
      protocol,
      trafficPct: Math.max(0.05, Math.min(1, toNum(resolvePropValue(p.trafficPct, vars), 1))),
      retryPolicy,
      circuitBreaker: Boolean(resolvePropValue(p.circuitBreaker, vars)),
    });
  }

  return {
    title: String(resolvePropValue(title, vars) ?? "Untitled Architecture"),
    subtitle: String(resolvePropValue(subtitle, vars) ?? "Live Simulation"),
    nodes,
    edges,
  };
}

export function extractGraphFromParseResult(
  result: ParseResult | null,
  stateOverrides: Record<string, unknown> = {}
): TopologyGraph | null {
  if (!result?.root || result.root.typeName !== "Topology") return null;
  const vars: Record<string, unknown> = {
    ...(result.stateDeclarations ?? {}),
    ...stateOverrides,
  };
  const p = result.root.props ?? {};
  return extractGraphFromElements(p.title, p.subtitle, p.nodes, p.edges, vars);
}

/** Merge OpenUI faultMask + any canvas-injected faults and run deterministic simulation. */
export function runMergedSimulation(
  rps: number,
  faultMask: string
): SimulationResult {
  const parsedFaults = parseFaultMask(faultMask);
  const mergedFaults: Record<string, FaultType> = {
    ...parsedFaults,
    ...currentCanvasFaults,
  };
  return simulateTopology(currentGraph, {
    rps,
    faults: mergedFaults,
    replicaOverrides: currentCanvasReplicas,
  });
}
