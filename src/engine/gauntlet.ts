import { computeMaxSafeRps, simulateTopology } from "./physics";
import type {
  FaultType,
  GauntletReport,
  GauntletStageResult,
  GradeLetter,
  TopologyGraph,
  TopologyNode,
} from "./types";

function computeGrade(score: number): GradeLetter {
  if (score >= 93) return "A+";
  if (score >= 84) return "A";
  if (score >= 72) return "B";
  if (score >= 58) return "C";
  if (score >= 40) return "D";
  return "F";
}

// PASS: users would not notice. WARN: slow or a few errors, but still working.
// FAIL: an outage (many requests fail, or the slowest take over five seconds).
function scoreOutcome(errorRatePct: number, p99Ms: number): "PASS" | "WARN" | "FAIL" {
  if (errorRatePct <= 1.0 && p99Ms <= 800) return "PASS";
  if (errorRatePct <= 8.0 && p99Ms <= 5000) return "WARN";
  return "FAIL";
}

const round1 = (n: number) => Math.round(n * 10) / 10;

interface StageSpec {
  id: string;
  name: string;
  description: string;
  /** Multiple of today's traffic. */
  loadMultiple: number;
  /** The part this stage breaks; null when the stage only adds traffic. */
  target: TopologyNode | null;
  fault: FaultType;
  faultSummary: string;
  /** Shown when the system has no part this stage could break. */
  skipReason: string | null;
  fix: (bottleneck: string) => string;
}

/**
 * A what-if stress test. It never touches a live site: it asks how this design would
 * behave on five bad days, each sized from TODAY's traffic (`baselineRps`), so a small
 * healthy project is tested against its own scale and not against internet-giant load.
 */
export function runChaosGauntlet(
  graph: TopologyGraph,
  baselineRps: number,
  replicaOverrides: Record<string, number> = {}
): GauntletReport {
  const todayRps = Math.max(1, Math.round(baselineRps));
  const maxSafeRps = computeMaxSafeRps(graph, {}, replicaOverrides);

  const cacheNode = graph.nodes.find((n) => n.kind === "redis" || n.kind === "cdn") ?? null;
  const primaryDb =
    graph.nodes.find((n) => n.kind === "postgres" || n.kind === "vector_db") ?? null;
  const externalNode =
    graph.nodes.find((n) => n.kind === "external" || n.kind === "llm") ?? null;
  // A part other parts call (so a circuit breaker in front of it can make a difference),
  // preferring a service over the database and outside service already tested above.
  const calledIds = new Set(graph.edges.map((e) => e.to));
  const called = graph.nodes.filter((n) => calledIds.has(n.id));
  const flakyNode =
    called.find((n) => n.kind === "api" || n.kind === "worker" || n.kind === "gateway" || n.kind === "auth") ??
    called.find((n) => n.id !== primaryDb?.id && n.id !== externalNode?.id) ??
    called[0] ??
    null;

  const stagesSpec: StageSpec[] = [
    {
      id: "hn-spike",
      name: "Traffic jumps 10×",
      description:
        "A launch, a sale or a viral post sends ten times today's traffic. Nothing is broken; there is just more of it.",
      loadMultiple: 10,
      target: null,
      fault: "none",
      faultSummary: "10× today's traffic",
      skipReason: null,
      fix: (b) => `Give ${b} more replicas, or put a cache or queue in front of it.`,
    },
    {
      id: "cache-flush",
      name: "The cache goes cold",
      description:
        "The cache is emptied (a deploy or restart), so every request falls through to what sits behind it.",
      loadMultiple: 1,
      target: cacheNode,
      fault: "cache_flush",
      faultSummary: cacheNode ? `${cacheNode.label} emptied` : "",
      skipReason: "This system has no cache or CDN, so there is nothing to empty.",
      fix: (b) => `Give ${b} enough capacity to survive without the cache, or warm the cache before sending traffic.`,
    },
    {
      id: "az-blackout",
      name: "The main database goes down",
      description: "The primary database crashes and stays down.",
      loadMultiple: 1,
      target: primaryDb,
      fault: "crash",
      faultSummary: primaryDb ? `${primaryDb.label} offline` : "",
      skipReason: "This system has no database, so there is nothing to take down.",
      fix: () =>
        "Add a read replica or failover database, and circuit breakers so callers fail fast instead of piling up.",
    },
    {
      id: "brownout",
      name: "An outside service gets slow",
      description:
        "A third-party API or model you call still answers, but takes 1.8 seconds longer each time.",
      loadMultiple: 1,
      target: externalNode,
      fault: "latency",
      faultSummary: externalNode ? `${externalNode.label} +1.8 s per call` : "",
      skipReason: "This system calls no outside service, so there is nothing to slow down.",
      fix: (b) =>
        `Put a timeout and circuit breaker on calls to ${b}, or move that work to a background queue.`,
    },
    {
      id: "retry-storm",
      name: "A service starts dropping calls",
      description:
        "One internal part fails 35% of the calls it receives, and its callers retry, which multiplies the load.",
      loadMultiple: 1,
      target: flakyNode,
      fault: "packet_loss",
      faultSummary: flakyNode ? `${flakyNode.label} fails 35% of calls` : "",
      skipReason: "No part of this system is called by another part, so there is nothing to test.",
      fix: (b) =>
        `Put a circuit breaker on calls to ${b} and cap retries, so a flaky part cannot drag its callers down.`,
    },
  ];

  const baseSim = simulateTopology(graph, { rps: todayRps, replicaOverrides });

  const stages: GauntletStageResult[] = [];
  let totalPoints = 0;
  let scoredStages = 0;
  let totalWeight = 0;
  let worstP99Ms = 0;
  let worstErrorRatePct = 0;

  for (const spec of stagesSpec) {
    const stageRps = Math.round(todayRps * spec.loadMultiple);
    const needsTarget = spec.fault !== "none";

    if (needsTarget && !spec.target) {
      stages.push({
        id: spec.id,
        name: spec.name,
        description: spec.description,
        injectedRps: stageRps,
        loadMultiple: spec.loadMultiple,
        faultSummary: "Not applicable",
        p99Ms: 0,
        errorRatePct: 0,
        bottleneckNodeId: null,
        outcome: "SKIP",
        diagnosis: spec.skipReason ?? "Not applicable to this system.",
        fix: null,
      });
      continue;
    }

    const faults: Record<string, FaultType> =
      needsTarget && spec.target ? { [spec.target.id]: spec.fault } : {};
    const sim = simulateTopology(graph, { rps: stageRps, faults, replicaOverrides });

    const outcome = scoreOutcome(sim.errorRatePct, sim.p99Ms);
    scoredStages += 1;
    // Surviving more traffic is the everyday risk, so it counts double.
    const weight = spec.fault === "none" ? 2 : 1;
    totalWeight += weight;
    if (outcome === "PASS") totalPoints += 20 * weight;
    else if (outcome === "WARN") totalPoints += 11 * weight;
    else totalPoints += 2 * weight;

    worstP99Ms = Math.max(worstP99Ms, sim.p99Ms);
    worstErrorRatePct = Math.max(worstErrorRatePct, sim.errorRatePct);

    // When a part is deliberately broken, that part is the story; otherwise it is whatever saturated.
    const bNode =
      spec.target?.label ??
      (sim.bottleneckNodeId
        ? graph.nodes.find((n) => n.id === sim.bottleneckNodeId)?.label ?? sim.bottleneckNodeId
        : "the system");

    const p99 = Math.round(sim.p99Ms).toLocaleString();
    const err = round1(sim.errorRatePct);
    let diagnosis: string;
    if (outcome === "PASS") {
      diagnosis = `Survived. Slowest requests took ${p99} ms and ${err}% failed.`;
    } else if (spec.fault === "crash") {
      diagnosis = `${outcome === "FAIL" ? "Outage" : "Partly working"}. With ${bNode} offline, ${err}% of requests failed.`;
    } else if (spec.fault === "latency") {
      diagnosis =
        err <= 1
          ? `Slow, but nothing failed. Requests that use ${bNode} took about ${p99} ms.`
          : `Requests that use ${bNode} took about ${p99} ms and ${err}% failed.`;
    } else if (spec.fault === "packet_loss") {
      diagnosis = `${outcome === "FAIL" ? "Outage" : "Degraded"}. ${err}% of all requests failed because ${bNode} kept dropping calls.`;
    } else {
      diagnosis =
        outcome === "WARN"
          ? `Struggled but stayed up. ${bNode} was the weak point: slowest requests took ${p99} ms and ${err}% failed.`
          : `Outage. ${bNode} could not keep up: slowest requests took ${p99} ms and ${err}% failed.`;
    }

    stages.push({
      id: spec.id,
      name: spec.name,
      description: spec.description,
      injectedRps: stageRps,
      loadMultiple: spec.loadMultiple,
      faultSummary: spec.faultSummary,
      p99Ms: Math.round(sim.p99Ms),
      errorRatePct: err,
      bottleneckNodeId: sim.bottleneckNodeId,
      outcome,
      diagnosis,
      fix: outcome === "PASS" ? null : spec.fix(bNode),
    });
  }

  // Small bonuses for circuit breakers and for headroom above today's traffic.
  const cbRatio =
    graph.edges.length > 0
      ? graph.edges.filter((e) => e.circuitBreaker).length / graph.edges.length
      : 0;
  const headroomMultiple = maxSafeRps / todayRps;
  const headroomBonus = headroomMultiple >= 10 ? 6 : headroomMultiple >= 4 ? 3 : 0;
  const stageScore = totalWeight > 0 ? (totalPoints / (totalWeight * 20)) * 90 : 0;
  const score = Math.max(
    0,
    Math.min(100, Math.round(stageScore + cbRatio * 10 + headroomBonus))
  );
  const grade = computeGrade(score);

  const passCount = stages.filter((s) => s.outcome === "PASS").length;

  // One plain sentence: is the risk load, or things breaking?
  const spike = stages[0];
  const failing = stages
    .slice(1)
    .filter((s) => s.outcome === "WARN" || s.outcome === "FAIL")
    .map((s) => s.name.charAt(0).toLowerCase() + s.name.slice(1));
  let verdict: string;
  if (spike.outcome !== "PASS") {
    verdict =
      baseSim.overallStatus === "healthy"
        ? "Healthy at today's traffic, but a 10× jump would overload it."
        : "Already under strain at today's traffic.";
  } else if (failing.length === 0) {
    verdict = "Handles today's traffic, a 10× jump and every failure tested.";
  } else {
    verdict = `Handles today's traffic and a 10× jump. The weak spots are failures, not load. It would struggle if ${failing.join(", or if ")}.`;
  }
  const headroomText =
    headroomMultiple >= 1.05
      ? `about ${round1(headroomMultiple).toLocaleString()}× today's traffic`
      : "less than today's traffic";
  const summary = `${passCount} of ${scoredStages} what-if tests survived · handles about ${Math.round(maxSafeRps).toLocaleString()} requests/s before failing (${headroomText})`;

  return {
    title: graph.title,
    grade,
    score,
    verdict,
    baseline: {
      rps: todayRps,
      p99Ms: Math.round(baseSim.p99Ms),
      errorRatePct: round1(baseSim.errorRatePct),
      status: baseSim.overallStatus,
    },
    scoredStages,
    maxSafeRps,
    worstP99Ms: Math.round(worstP99Ms),
    worstErrorRatePct: Math.round(worstErrorRatePct * 100) / 100,
    monthlyCostUsd: baseSim.monthlyCostUsd,
    stages,
    summary,
    timestampIso: new Date().toISOString(),
  };
}
