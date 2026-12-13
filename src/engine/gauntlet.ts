import { computeMaxSafeRps, simulateTopology } from "./physics";
import type {
  FaultType,
  GauntletReport,
  GauntletStageResult,
  GradeLetter,
  TopologyGraph,
} from "./types";

function computeGrade(score: number): GradeLetter {
  if (score >= 93) return "A+";
  if (score >= 84) return "A";
  if (score >= 72) return "B";
  if (score >= 58) return "C";
  if (score >= 40) return "D";
  return "F";
}

function scoreOutcome(errorRatePct: number, p99Ms: number): "PASS" | "WARN" | "FAIL" {
  if (errorRatePct <= 1.0 && p99Ms <= 800) return "PASS";
  if (errorRatePct <= 8.0 && p99Ms <= 2500) return "WARN";
  return "FAIL";
}

export function runChaosGauntlet(
  graph: TopologyGraph,
  baselineRps: number,
  replicaOverrides: Record<string, number> = {}
): GauntletReport {
  const safeBase = Math.max(2000, baselineRps);
  const maxSafeRps = computeMaxSafeRps(graph, {}, replicaOverrides);

  const cacheNode = graph.nodes.find((n) => n.kind === "redis" || n.kind === "cdn");
  const primaryDb = graph.nodes.find((n) => n.kind === "postgres" || n.kind === "vector_db") ?? graph.nodes[graph.nodes.length - 1];
  const externalNode =
    graph.nodes.find((n) => n.kind === "external" || n.kind === "llm") ??
    graph.nodes.find((n) => n.kind === "worker") ??
    graph.nodes[graph.nodes.length - 1];
  const apiNode = graph.nodes.find((n) => n.kind === "api" || n.kind === "gateway") ?? graph.nodes[0];

  const stagesSpec: Array<{
    id: string;
    name: string;
    description: string;
    rps: number;
    faults: Record<string, FaultType>;
    faultSummary: string;
  }> = [
    {
      id: "hn-spike",
      name: "10× HN Hug of Death",
      description: "Sudden viral traffic surge hitting ingress.",
      rps: Math.min(180000, Math.max(45000, safeBase * 3.5)),
      faults: {},
      faultSummary: "Traffic burst (3.5×–10×)",
    },
    {
      id: "cache-flush",
      name: "Thundering Herd",
      description: "Cold cache eviction pushing 100% miss traffic downstream.",
      rps: Math.max(15000, safeBase * 1.4),
      faults: cacheNode ? { [cacheNode.id]: "cache_flush" } : {},
      faultSummary: cacheNode ? `${cacheNode.label}: cache_flush` : "No cache layer (direct DB hit)",
    },
    {
      id: "az-blackout",
      name: "Primary Storage Blackout",
      description: "Hard crash on primary persistence or state store.",
      rps: Math.max(10000, safeBase),
      faults: primaryDb ? { [primaryDb.id]: "crash" } : {},
      faultSummary: primaryDb ? `${primaryDb.label}: crash` : "No storage node",
    },
    {
      id: "brownout",
      name: "Downstream 1.8s Brownout",
      description: "Third-party API / model endpoint stalls for 1,800ms.",
      rps: Math.max(12000, safeBase * 1.2),
      faults: externalNode ? { [externalNode.id]: "latency" } : {},
      faultSummary: externalNode ? `${externalNode.label}: +1800ms lag` : "No external dependency",
    },
    {
      id: "retry-storm",
      name: "Cascading Retry Storm",
      description: "30% packet loss triggering exponential client retries.",
      rps: Math.max(18000, safeBase * 1.6),
      faults: apiNode ? { [apiNode.id]: "packet_loss" } : {},
      faultSummary: apiNode ? `${apiNode.label}: 35% packet loss` : "Ingress packet loss",
    },
  ];

  const stages: GauntletStageResult[] = [];
  let totalPoints = 0;
  let worstP99Ms = 0;
  let worstErrorRatePct = 0;

  for (const spec of stagesSpec) {
    const sim = simulateTopology(graph, {
      rps: spec.rps,
      faults: spec.faults,
      replicaOverrides,
    });

    const outcome = scoreOutcome(sim.errorRatePct, sim.p99Ms);
    if (outcome === "PASS") totalPoints += 20;
    else if (outcome === "WARN") totalPoints += 11;
    else totalPoints += 2;

    worstP99Ms = Math.max(worstP99Ms, sim.p99Ms);
    worstErrorRatePct = Math.max(worstErrorRatePct, sim.errorRatePct);

    const bNode = sim.bottleneckNodeId
      ? graph.nodes.find((n) => n.id === sim.bottleneckNodeId)?.label ?? sim.bottleneckNodeId
      : "none";

    const diagnosis =
      outcome === "PASS"
        ? `Absorbed ${spec.rps.toLocaleString()} RPS within SLA (${sim.p99Ms}ms P99).`
        : outcome === "WARN"
          ? `Degraded on ${bNode} (${sim.errorRatePct}% drops, ${sim.p99Ms}ms P99).`
          : `Cascaded at ${bNode} — ${sim.errorRatePct}% 5xx drops at ${sim.p99Ms}ms P99.`;

    stages.push({
      id: spec.id,
      name: spec.name,
      description: spec.description,
      injectedRps: Math.round(spec.rps),
      faultSummary: spec.faultSummary,
      p99Ms: sim.p99Ms,
      errorRatePct: sim.errorRatePct,
      bottleneckNodeId: sim.bottleneckNodeId,
      outcome,
      diagnosis,
    });
  }

  // Bonus / penalty for architectural headroom & circuit breakers
  const cbRatio =
    graph.edges.length > 0
      ? graph.edges.filter((e) => e.circuitBreaker).length / graph.edges.length
      : 0;
  const headroomBonus = maxSafeRps >= 50000 ? 6 : maxSafeRps >= 25000 ? 3 : 0;
  const score = Math.max(
    0,
    Math.min(100, Math.round(totalPoints * 0.9 + cbRatio * 10 + headroomBonus))
  );
  const grade = computeGrade(score);
  const baseSim = simulateTopology(graph, { rps: baselineRps, replicaOverrides });

  const passCount = stages.filter((s) => s.outcome === "PASS").length;
  const summary = `${passCount}/5 chaos stages passed · Max safe throughput ${maxSafeRps.toLocaleString()} RPS · Worst P99 ${Math.round(worstP99Ms)}ms`;

  return {
    title: graph.title,
    grade,
    score,
    maxSafeRps,
    worstP99Ms: Math.round(worstP99Ms),
    worstErrorRatePct: Math.round(worstErrorRatePct * 100) / 100,
    monthlyCostUsd: baseSim.monthlyCostUsd,
    stages,
    summary,
    timestampIso: new Date().toISOString(),
  };
}
