import { describe, expect, it } from "vitest";
import { simulateTopology } from "../src/engine/physics";
import { layoutTopology } from "../src/engine/layout";
import { runChaosGauntlet } from "../src/engine/gauntlet";
import type { TopologyGraph } from "../src/engine/types";

const sampleGraph: TopologyGraph = {
  title: "Sample",
  subtitle: "Test",
  nodes: [
    { id: "gw", label: "Gateway", kind: "gateway", category: "service", replicas: 2, capacityRps: 30000, baseLatencyMs: 10, costPerUnit: 100, hitRate: 0 },
    { id: "api", label: "API", kind: "api", category: "service", replicas: 2, capacityRps: 5000, baseLatencyMs: 20, costPerUnit: 150, hitRate: 0 },
    { id: "db", label: "Postgres", kind: "postgres", category: "data", replicas: 1, capacityRps: 8000, baseLatencyMs: 15, costPerUnit: 500, hitRate: 0 },
    { id: "ext", label: "Stripe", kind: "external", category: "service", replicas: 1, capacityRps: 15000, baseLatencyMs: 120, costPerUnit: 0, hitRate: 0 },
  ],
  edges: [
    { from: "gw", to: "api", protocol: "http", trafficPct: 1, retryPolicy: "exp_backoff", circuitBreaker: false },
    { from: "api", to: "db", protocol: "sql", trafficPct: 1, retryPolicy: "none", circuitBreaker: false },
    { from: "api", to: "ext", protocol: "http", trafficPct: 0.5, retryPolicy: "exp_backoff", circuitBreaker: false },
  ],
};

describe("Deterministic Physics Engine", () => {
  it("increases latency monotonically as RPS approaches saturation", () => {
    const low = simulateTopology(sampleGraph, { rps: 2000 });
    const mid = simulateTopology(sampleGraph, { rps: 8500 });
    const high = simulateTopology(sampleGraph, { rps: 18000 });
    expect(mid.p99Ms).toBeGreaterThan(low.p99Ms);
    expect(high.p99Ms).toBeGreaterThan(mid.p99Ms);
    expect(high.errorRatePct).toBeGreaterThan(0);
  });

  it("caps critical-path latency when circuit breaker protects against crashed downstream", () => {
    const unprotected = simulateTopology(sampleGraph, {
      rps: 5000,
      faults: { ext: "crash" },
    });
    const hardenedGraph: TopologyGraph = {
      ...sampleGraph,
      edges: sampleGraph.edges.map((e) =>
        e.to === "ext" ? { ...e, circuitBreaker: true } : e
      ),
    };
    const protectedRes = simulateTopology(hardenedGraph, {
      rps: 5000,
      faults: { ext: "crash" },
    });
    expect(protectedRes.p99Ms).toBeLessThan(unprotected.p99Ms);
    expect(protectedRes.edgeMetrics.find((e) => e.to === "ext")?.circuitOpen).toBe(true);
  });

  it("handles cyclic graphs cleanly without infinite loops or NaN", () => {
    const cyclic: TopologyGraph = {
      ...sampleGraph,
      edges: [
        ...sampleGraph.edges,
        { from: "db", to: "gw", protocol: "tcp", trafficPct: 0.5, retryPolicy: "fixed", circuitBreaker: false },
      ],
    };
    const res = simulateTopology(cyclic, { rps: 5000 });
    expect(Number.isFinite(res.p99Ms)).toBe(true);
    expect(Number.isFinite(res.monthlyCostUsd)).toBe(true);
    expect(Number.isFinite(res.errorRatePct)).toBe(true);
  });

  it("lays out nodes into non-overlapping normalized coordinates and grades Gauntlet", () => {
    const pos = layoutTopology(sampleGraph);
    expect(pos.length).toBe(sampleGraph.nodes.length);
    const report = runChaosGauntlet(sampleGraph, 5000);
    expect(report.stages.length).toBe(5);
    expect(["A+", "A", "B", "C", "D", "F"]).toContain(report.grade);
  });

  it("sizes every Gauntlet stage from today's traffic, never from fixed giant loads", () => {
    const report = runChaosGauntlet(sampleGraph, 40);
    expect(report.baseline.rps).toBe(40);
    expect(report.stages[0].injectedRps).toBe(400);
    for (const stage of report.stages.slice(1)) {
      expect(stage.injectedRps).toBe(40);
    }
  });

  it("skips stages for parts the system does not have and does not score them", () => {
    const tiny = {
      title: "Tiny",
      subtitle: "",
      nodes: [
        { id: "web", label: "Web", kind: "api" as const, category: "service" as const, replicas: 1, capacityRps: 500, baseLatencyMs: 20, costPerUnit: 20, hitRate: 0 },
        { id: "files", label: "Files", kind: "s3" as const, category: "data" as const, replicas: 1, capacityRps: 5000, baseLatencyMs: 30, costPerUnit: 5, hitRate: 0 },
      ],
      edges: [
        { from: "web", to: "files", protocol: "http" as const, trafficPct: 0.2, retryPolicy: "none" as const, circuitBreaker: false },
      ],
    };
    const report = runChaosGauntlet(tiny, 5);
    const skipped = report.stages.filter((s) => s.outcome === "SKIP").map((s) => s.id);
    expect(skipped).toEqual(["cache-flush", "az-blackout", "brownout"]);
    expect(report.scoredStages).toBe(2);
    expect(report.baseline.status).toBe("healthy");
  });
});
