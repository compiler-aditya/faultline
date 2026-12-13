import type {
  EdgeMetrics,
  FaultType,
  HealthStatus,
  NodeMetrics,
  SimulationInput,
  SimulationResult,
  TopologyEdge,
  TopologyGraph,
  TopologyNode,
} from "./types";

const SLA_MONTHLY_BUDGET_MIN = 4.32; // 99.99% of 30 days = 4.32 minutes
const MAX_SIM_LATENCY_MS = 12000;

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(clamp(n, 0, 1e9) * 100) / 100;
}

/** Parse compact faultMask strings like "db:crash,stripe:latency" or "none". */
export function parseFaultMask(mask: string | undefined | null): Record<string, FaultType> {
  if (!mask || mask === "none") return {};
  const result: Record<string, FaultType> = {};
  for (const part of mask.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [id, faultRaw] = trimmed.split(":").map((s) => s.trim());
    if (!id || !faultRaw || faultRaw === "none") continue;
    if (
      faultRaw === "crash" ||
      faultRaw === "latency" ||
      faultRaw === "packet_loss" ||
      faultRaw === "cache_flush" ||
      faultRaw === "rate_limit"
    ) {
      result[id] = faultRaw;
    }
  }
  return result;
}

/** Cycle-safe Kahn's topological ordering. Unreachable/cyclic nodes are appended deterministically. */
export function topologicalOrder(nodes: TopologyNode[], edges: TopologyEdge[]): {
  order: string[];
  safeEdges: TopologyEdge[];
  ingressIds: string[];
} {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const validEdges = edges.filter((e) => nodeIds.has(e.from) && nodeIds.has(e.to) && e.from !== e.to);

  const inDegree = new Map<string, number>();
  const adj = new Map<string, TopologyEdge[]>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of validEdges) {
    inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    adj.get(e.from)?.push(e);
  }

  const ingressIds = nodes
    .filter((n) => (inDegree.get(n.id) ?? 0) === 0)
    .map((n) => n.id);

  if (ingressIds.length === 0 && nodes.length > 0) {
    const preferred = nodes.find((n) => n.kind === "cdn" || n.kind === "gateway") ?? nodes[0];
    ingressIds.push(preferred.id);
  }

  const queue: string[] = [...ingressIds];
  const visited = new Set<string>();
  const order: string[] = [];

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    order.push(id);
    for (const edge of adj.get(id) ?? []) {
      const nextDeg = (inDegree.get(edge.to) ?? 0) - 1;
      inDegree.set(edge.to, nextDeg);
      if (nextDeg <= 0 && !visited.has(edge.to)) {
        queue.push(edge.to);
      }
    }
  }

  // Append any remaining nodes involved in cycles
  for (const n of nodes) {
    if (!visited.has(n.id)) {
      order.push(n.id);
    }
  }

  const position = new Map<string, number>();
  order.forEach((id, idx) => position.set(id, idx));

  // Drop back-edges so downstream propagation & critical-path DP remain strictly acyclic
  const safeEdges = validEdges.filter((e) => (position.get(e.from) ?? 0) < (position.get(e.to) ?? 0));

  return { order, safeEdges, ingressIds };
}

function computeNodePhysics(
  node: TopologyNode,
  incomingRps: number,
  replicas: number,
  fault: FaultType
): NodeMetrics {
  const safeReplicas = Math.max(1, Math.round(replicas));
  const baseCap = Math.max(1, node.capacityRps) * safeReplicas;
  const effectiveCap =
    fault === "crash" ? 0 : fault === "rate_limit" ? baseCap * 0.35 : baseCap;

  const rho = effectiveCap > 0 ? incomingRps / effectiveCap : incomingRps > 0 ? 4.0 : 0;

  let latencyMs = Math.max(1, node.baseLatencyMs);
  if (fault === "crash") {
    latencyMs = MAX_SIM_LATENCY_MS;
  } else if (rho < 0.7) {
    latencyMs = node.baseLatencyMs * (1 + 0.35 * rho);
  } else if (rho < 0.98) {
    // Erlang-C / M/M/c hockey-stick queue growth as utilization nears 1.0
    latencyMs = node.baseLatencyMs * (1 + Math.pow(rho, 3) / Math.max(0.025, 1 - rho));
  } else {
    latencyMs = Math.min(
      MAX_SIM_LATENCY_MS,
      node.baseLatencyMs * (1 + 28 * Math.min(rho, 3.0))
    );
  }

  if (fault === "latency" && fault !== ("crash" as FaultType)) {
    latencyMs += 1800;
  }
  latencyMs = clamp(latencyMs, 1, MAX_SIM_LATENCY_MS);

  let errorFrac = 0;
  if (fault === "crash") {
    errorFrac = 1.0;
  } else {
    if (rho > 0.98 && effectiveCap > 0) {
      const overflowFrac = (incomingRps - effectiveCap * 0.98) / Math.max(1, incomingRps);
      errorFrac = clamp(overflowFrac, 0.02, 0.96);
    }
    if (fault === "packet_loss") {
      errorFrac = clamp(errorFrac + 0.35 * (1 - errorFrac), 0, 1);
    }
    if (fault === "latency" && rho > 0.75) {
      // Timeout-induced drops when latency spikes under load
      errorFrac = clamp(errorFrac + 0.12, 0, 1);
    }
  }

  const droppedRps = incomingRps * errorFrac;
  const errorRatePct = errorFrac * 100;

  // Queue depth via Little's Law (L = lambda * W)
  const queueDepth =
    fault === "crash"
      ? incomingRps * 2
      : Math.max(0, (incomingRps * Math.max(0, latencyMs - node.baseLatencyMs)) / 1000);

  // Cost: infra units + LLM token burn if node.kind === "llm"
  let monthlyCostUsd = safeReplicas * Math.max(0, node.costPerUnit);
  if (node.kind === "llm" && incomingRps > 0) {
    // ~0.00018 USD per request blended token cost (scaled to 30d) -> kept readable for architectures
    monthlyCostUsd += incomingRps * 0.085;
  }

  let status: HealthStatus = "healthy";
  if (fault === "crash" || rho >= 0.95 || errorRatePct >= 3) {
    status = "critical";
  } else if (rho >= 0.72 || errorRatePct >= 0.5 || latencyMs > 350) {
    status = "degraded";
  }

  return {
    id: node.id,
    replicas: safeReplicas,
    incomingRps: round2(incomingRps),
    effectiveCapacityRps: round2(effectiveCap),
    utilization: round2(rho),
    queueDepth: Math.round(clamp(queueDepth, 0, 1e8)),
    latencyMs: round2(latencyMs),
    errorRatePct: round2(errorRatePct),
    droppedRps: round2(droppedRps),
    monthlyCostUsd: round2(monthlyCostUsd),
    fault,
    status,
  };
}

function evaluateCore(graph: TopologyGraph, input: SimulationInput): Omit<SimulationResult, "maxSafeRps"> {
  const rps = clamp(input.rps, 0, 10_000_000);
  const faults = input.faults ?? {};
  const replicaOverrides = input.replicaOverrides ?? {};

  if (graph.nodes.length === 0) {
    return {
      rps,
      p50Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
      errorRatePct: 0,
      totalDroppedRps: 0,
      monthlyCostUsd: 0,
      slaBudgetRemainingMin: SLA_MONTHLY_BUDGET_MIN,
      slaLabel: "4.32m left",
      bottleneckNodeId: null,
      overallStatus: "healthy",
      nodeMetrics: {},
      edgeMetrics: [],
    };
  }

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const { order, safeEdges, ingressIds } = topologicalOrder(graph.nodes, graph.edges);

  const outgoingByNode = new Map<string, TopologyEdge[]>();
  for (const n of graph.nodes) outgoingByNode.set(n.id, []);
  for (const e of safeEdges) outgoingByNode.get(e.from)?.push(e);

  // Pass 1: Forward traffic propagation
  const incomingRpsMap = new Map<string, number>();
  for (const id of order) incomingRpsMap.set(id, 0);
  const perIngress = rps / Math.max(1, ingressIds.length);
  for (const id of ingressIds) incomingRpsMap.set(id, perIngress);

  for (const id of order) {
    const node = nodeMap.get(id)!;
    const fault = faults[id] ?? "none";
    const incoming = incomingRpsMap.get(id) ?? 0;

    // Cache/CDN absorption
    const isCacheLike = node.kind === "redis" || node.kind === "cdn";
    const effectiveHitRate =
      fault === "cache_flush" || fault === "crash"
        ? 0
        : isCacheLike
          ? clamp(node.hitRate, 0, 0.99)
          : 0;
    const passThroughRps = fault === "crash" ? 0 : incoming * (1 - effectiveHitRate);

    for (const edge of outgoingByNode.get(id) ?? []) {
      const target = nodeMap.get(edge.to);
      if (!target) continue;
      // If node is cache/CDN and edge leads to downstream, pass miss traffic; if API/gateway, pass full trafficPct
      const baseForward = isCacheLike ? passThroughRps : fault === "crash" ? 0 : incoming;
      const edgeRps = baseForward * clamp(edge.trafficPct, 0, 1);
      incomingRpsMap.set(edge.to, (incomingRpsMap.get(edge.to) ?? 0) + edgeRps);
    }
  }

  // Pass 2: Evaluate nodes & retry amplification back-propagation (bounded single feedback pass)
  const retryExtraByNode = new Map<string, number>();
  for (const id of order) retryExtraByNode.set(id, 0);

  // First pass metrics to detect failing downstreams
  const initialMetrics = new Map<string, NodeMetrics>();
  for (const id of order) {
    const node = nodeMap.get(id)!;
    const reps = replicaOverrides[id] ?? node.replicas;
    const fault = faults[id] ?? "none";
    initialMetrics.set(id, computeNodePhysics(node, incomingRpsMap.get(id) ?? 0, reps, fault));
  }

  for (const edge of safeEdges) {
    const toM = initialMetrics.get(edge.to);
    if (!toM) continue;
    // Retry storm when downstream fails and edge retries WITHOUT a circuit breaker
    if (toM.errorRatePct > 2 && edge.retryPolicy !== "none" && !edge.circuitBreaker) {
      const ampFactor = clamp((toM.errorRatePct / 100) * (edge.retryPolicy === "exp_backoff" ? 1.4 : 2.2), 0, 2.5);
      const fromIncoming = incomingRpsMap.get(edge.from) ?? 0;
      const extraToTarget = fromIncoming * clamp(edge.trafficPct, 0, 1) * ampFactor;
      retryExtraByNode.set(edge.to, (retryExtraByNode.get(edge.to) ?? 0) + extraToTarget);
      // Upstream also endures retry load
      retryExtraByNode.set(edge.from, (retryExtraByNode.get(edge.from) ?? 0) + extraToTarget * 0.4);
    }
  }

  // Final node metrics with retry amplification included
  const nodeMetrics: Record<string, NodeMetrics> = {};
  for (const id of order) {
    const node = nodeMap.get(id)!;
    const reps = replicaOverrides[id] ?? node.replicas;
    const fault = faults[id] ?? "none";
    const totalIn = (incomingRpsMap.get(id) ?? 0) + (retryExtraByNode.get(id) ?? 0);
    nodeMetrics[id] = computeNodePhysics(node, totalIn, reps, fault);
  }

  // Circuit breaker upstream protection & Edge metrics
  const edgeMetrics: EdgeMetrics[] = [];
  const cbFailFastRps = new Map<string, number>();
  for (const edge of safeEdges) {
    const fromM = nodeMetrics[edge.from];
    const toM = nodeMetrics[edge.to];
    const fromNode = nodeMap.get(edge.from)!;
    const isCacheLike = fromNode.kind === "redis" || fromNode.kind === "cdn";
    const fromFault = faults[edge.from] ?? "none";
    const effectiveHitRate =
      fromFault === "cache_flush" || fromFault === "crash"
        ? 0
        : isCacheLike
          ? clamp(fromNode.hitRate, 0, 0.99)
          : 0;
    const baseOut = isCacheLike ? fromM.incomingRps * (1 - effectiveHitRate) : fromM.incomingRps;
    const edgeRps = fromFault === "crash" ? 0 : baseOut * clamp(edge.trafficPct, 0, 1);

    const downstreamTripped = toM.fault === "crash" || toM.utilization >= 0.96 || toM.errorRatePct >= 15;
    const circuitOpen = Boolean(edge.circuitBreaker && downstreamTripped);
    const retryAmplified = Boolean(!edge.circuitBreaker && edge.retryPolicy !== "none" && toM.errorRatePct > 2);

    const droppedOnEdge = circuitOpen ? edgeRps * 0.08 : edgeRps * (toM.errorRatePct / 100);
    if (circuitOpen) {
      cbFailFastRps.set(edge.from, (cbFailFastRps.get(edge.from) ?? 0) + droppedOnEdge);
    }

    let edgeStatus: HealthStatus = "healthy";
    if (circuitOpen) {
      edgeStatus = "degraded";
    } else if (toM.status === "critical" || retryAmplified) {
      edgeStatus = "critical";
    } else if (toM.status === "degraded") {
      edgeStatus = "degraded";
    }

    edgeMetrics.push({
      from: edge.from,
      to: edge.to,
      rps: round2(edgeRps),
      droppedRps: round2(droppedOnEdge),
      retryAmplified,
      circuitOpen,
      status: edgeStatus,
    });
  }

  // Critical-path latency across DAG
  const distLatency = new Map<string, number>();
  for (const id of order) {
    const selfLat = nodeMetrics[id].latencyMs;
    distLatency.set(id, ingressIds.includes(id) ? selfLat : 0);
  }
  for (const id of order) {
    const cur = distLatency.get(id) ?? 0;
    for (const edge of outgoingByNode.get(id) ?? []) {
      const toM = nodeMetrics[edge.to];
      const downstreamTripped = toM.fault === "crash" || toM.utilization >= 0.96 || toM.errorRatePct >= 15;
      const hopLatency = edge.circuitBreaker && downstreamTripped ? 5 : toM.latencyMs;
      const cand = cur + hopLatency;
      if (cand > (distLatency.get(edge.to) ?? 0)) {
        distLatency.set(edge.to, cand);
      }
    }
  }

  const maxPathMs = Math.max(0, ...Array.from(distLatency.values()));
  const p50Ms = round2(maxPathMs * 0.58);
  const p95Ms = round2(maxPathMs * 1.08);
  const p99Ms = round2(clamp(maxPathMs * 1.35, 1, MAX_SIM_LATENCY_MS * 1.5));

  // Total dropped requests (capped at incoming rps for clean % calculation, considering circuit-breaker graceful shedding)
  const sinkNodes = graph.nodes.filter((n) => (outgoingByNode.get(n.id)?.length ?? 0) === 0);
  let totalDropped = 0;
  for (const n of graph.nodes) {
    const m = nodeMetrics[n.id];
    // Count node drops unless protected by open circuit breaker on incoming edges
    const incomingEdges = edgeMetrics.filter((e) => e.to === n.id);
    const allProtectedByOpenCb =
      incomingEdges.length > 0 && incomingEdges.every((e) => e.circuitOpen);
    if (allProtectedByOpenCb) {
      totalDropped += incomingEdges.reduce((acc, e) => acc + e.droppedRps, 0);
    } else if (sinkNodes.some((s) => s.id === n.id) || m.fault === "crash" || m.droppedRps > 0) {
      totalDropped += m.droppedRps;
    }
  }
  totalDropped = clamp(totalDropped, 0, rps);
  const errorRatePct = rps > 0 ? round2((totalDropped / rps) * 100) : 0;

  // Monthly infra + bandwidth + LLM cost
  const infraCost = Object.values(nodeMetrics).reduce((acc, m) => acc + m.monthlyCostUsd, 0);
  const egressCost = rps * 0.018; // bandwidth & observability scaling
  const monthlyCostUsd = round2(infraCost + egressCost);

  // 99.99% SLA budget check (30 days = 43,200 min -> 0.01% allowed error = 4.32 min)
  const allowedErrorPct = 0.01;
  let slaBudgetRemainingMin = SLA_MONTHLY_BUDGET_MIN;
  let slaLabel = "4.32m left";
  if (errorRatePct > allowedErrorPct) {
    const burnRatio = errorRatePct / allowedErrorPct;
    const burnMin = SLA_MONTHLY_BUDGET_MIN - burnRatio * 0.85;
    slaBudgetRemainingMin = Math.round(burnMin * 10) / 10;
    if (burnMin <= 0) {
      const over = Math.max(0.1, Math.round(Math.abs(burnMin) * 10) / 10);
      slaLabel = `-${over}m SLA`;
    } else {
      slaLabel = `${slaBudgetRemainingMin}m left`;
    }
  }

  // Bottleneck node: highest utilization (or crashed primary)
  let bottleneckNodeId: string | null = null;
  let maxScore = -1;
  for (const m of Object.values(nodeMetrics)) {
    const score = (m.fault === "crash" ? 10 : 0) + m.utilization + m.errorRatePct / 100;
    if (score > maxScore) {
      maxScore = score;
      bottleneckNodeId = m.id;
    }
  }

  let overallStatus: HealthStatus = "healthy";
  if (errorRatePct >= 2 || p99Ms >= 1200 || Object.values(nodeMetrics).some((m) => m.status === "critical")) {
    overallStatus = "critical";
  } else if (errorRatePct >= 0.3 || p99Ms >= 350 || Object.values(nodeMetrics).some((m) => m.status === "degraded")) {
    overallStatus = "degraded";
  }

  return {
    rps,
    p50Ms,
    p95Ms,
    p99Ms,
    errorRatePct,
    totalDroppedRps: round2(totalDropped),
    monthlyCostUsd,
    slaBudgetRemainingMin,
    slaLabel,
    bottleneckNodeId,
    overallStatus,
    nodeMetrics,
    edgeMetrics,
  };
}

/** Binary search maximum RPS before errorRatePct > 1% or p99Ms > 800ms. */
export function computeMaxSafeRps(
  graph: TopologyGraph,
  faults: Record<string, FaultType> = {},
  replicaOverrides: Record<string, number> = {}
): number {
  if (graph.nodes.length === 0) return 0;
  let lo = 100;
  let hi = 500000;
  let best = 0;

  for (let i = 0; i < 18; i++) {
    const mid = Math.floor((lo + hi) / 2);
    const res = evaluateCore(graph, { rps: mid, faults, replicaOverrides });
    const ok = res.errorRatePct <= 1.0 && res.p99Ms <= 800;
    if (ok) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.round(best / 100) * 100;
}

export function simulateTopology(graph: TopologyGraph, input: SimulationInput): SimulationResult {
  const core = evaluateCore(graph, input);
  const maxSafeRps = computeMaxSafeRps(graph, input.faults, input.replicaOverrides);
  return { ...core, maxSafeRps };
}
