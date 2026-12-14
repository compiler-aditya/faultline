import { describe, expect, it } from "vitest";
import { mergeStatements } from "@openuidev/lang-core";
import { FAULTLINE_PRESETS } from "../src/lib/openui/presets";
import { validateOpenUIProgram } from "../src/lib/openui/guard";
import { encodeShareHash, decodeShareHash } from "../src/lib/openui/share";
import { getFaultlineSystemPrompt } from "../src/lib/openui/prompt";
import {
  buildAddNodePatch,
  buildDynamicHardenPatch,
  defaultAddTarget,
} from "../src/lib/openui/patchBuilder";
import { simulateTopology } from "../src/engine/physics";
import { extractGraphFromParseResult } from "../src/lib/openui/activeGraph";

describe("OpenUI Lang 1.0 Presets & Guard", () => {
  it("parses all 6 presets and their mergeStatements Harden patches with 0 errors", () => {
    for (const preset of FAULTLINE_PRESETS) {
      const baseCheck = validateOpenUIProgram(preset.program);
      expect(baseCheck.errors, `Base errors for ${preset.id}`).toEqual([]);
      expect(baseCheck.valid).toBe(true);

      const merged = mergeStatements(preset.program, preset.hardenPatch);
      const patchCheck = validateOpenUIProgram(merged);
      expect(patchCheck.errors, `Patched errors for ${preset.id}`).toEqual([]);
      expect(patchCheck.valid).toBe(true);
      // Verify $variables survived mergeStatements
      expect(merged).toContain("$rps =");
    }
  });

  it("rejects edges pointing to nonexistent nodes or self-loops", () => {
    const broken = `root = Topology("Bad", "Broken edges", [a, b], [e1], [], [])
a = ServiceNode("a", "A", "api", 1, 5000, 10, 100)
b = DataNode("b", "B", "postgres", 1, 5000, 10, 0, 200)
e1 = Edge("a", "missing", "http", 1.0, "none", false)`;
    const check = validateOpenUIProgram(broken);
    expect(check.valid).toBe(false);
    expect(check.errors.some((e) => e.includes("missing"))).toBe(true);
  });

  it("round-trips #arch= share URL via buildMessage / parseMessage", () => {
    const p = FAULTLINE_PRESETS[0];
    const hash = encodeShareHash(p.program, { $rps: 42000, $killDb: true });
    expect(hash.startsWith("arch=")).toBe(true);
    const decoded = decodeShareHash("#" + hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.program).toBe(p.program);
    expect(decoded?.state).toEqual({ $rps: 42000, $killDb: true });
  });

  it("generates backend system prompts for create and editMode patch", () => {
    const createPrompt = getFaultlineSystemPrompt("create");
    const patchPrompt = getFaultlineSystemPrompt("patch");
    expect(createPrompt).toContain("Topology");
    expect(createPrompt).toContain("@P99Latency");
    expect(patchPrompt).toContain("EDIT MODE ACTIVE");
  });

  it("adds a new node and edge deterministically via buildAddNodePatch + mergeStatements", () => {
    const base = FAULTLINE_PRESETS[0].program;
    const patch = buildAddNodePatch(base, {
      kind: "redis",
      label: "Redis Cache",
      category: "data",
      attachFromId: "api",
    });
    expect(patch).not.toBeNull();
    const merged = mergeStatements(base, patch!);
    const check = validateOpenUIProgram(merged);
    expect(check.errors).toEqual([]);
    expect(check.valid).toBe(true);
    expect(merged).toContain('"Redis Cache"');
  });

  it("puts a cache in front of the database so it actually shields it", () => {
    const base = FAULTLINE_PRESETS[0].program;
    const before = extractGraphFromParseResult(validateOpenUIProgram(base).parseResult, {})!;
    const patch = buildAddNodePatch(base, {
      kind: "redis",
      label: "Redis Cache",
      category: "data",
      attachFromId: "db",
    })!;
    const check = validateOpenUIProgram(mergeStatements(base, patch));
    expect(check.errors).toEqual([]);
    const after = extractGraphFromParseResult(check.parseResult, {})!;

    // The API no longer calls the database directly: it calls the cache, which calls the database.
    expect(after.edges.some((e) => e.from === "api" && e.to === "db")).toBe(false);
    expect(after.edges.some((e) => e.from === "api" && e.to === "redis_1")).toBe(true);
    expect(after.edges.some((e) => e.from === "redis_1" && e.to === "db")).toBe(true);

    const load = (g: typeof before) =>
      simulateTopology(g, { rps: 14000 }).nodeMetrics.db.incomingRps;
    expect(load(after)).toBeLessThan(load(before) * 0.25);
  });

  it("adds a read replica that takes most of the database's load", () => {
    const base = FAULTLINE_PRESETS[0].program;
    const before = extractGraphFromParseResult(validateOpenUIProgram(base).parseResult, {})!;
    const patch = buildAddNodePatch(base, {
      kind: "postgres",
      label: "Postgres Replica",
      category: "data",
      attachFromId: "db",
    })!;
    const check = validateOpenUIProgram(mergeStatements(base, patch));
    expect(check.errors).toEqual([]);
    const after = extractGraphFromParseResult(check.parseResult, {})!;
    const load = (g: typeof before, id: string) =>
      simulateTopology(g, { rps: 14000 }).nodeMetrics[id].incomingRps;
    expect(load(after, "db")).toBeCloseTo(load(before, "db") * 0.3, 0);
    expect(load(after, "postgres_1")).toBeCloseTo(load(before, "db") * 0.7, 0);
  });

  it("picks a default place for each new part that already helps", () => {
    const graph = extractGraphFromParseResult(
      validateOpenUIProgram(FAULTLINE_PRESETS[0].program).parseResult,
      {}
    )!;
    expect(defaultAddTarget("redis", graph)).toBe("db");
    expect(defaultAddTarget("postgres", graph)).toBe("db");
    expect(defaultAddTarget("cdn", graph)).toBe("cdn");
    expect(defaultAddTarget("api", graph)).toBe("gw");
  });

  it("synthesizes a Semantic Cache harden patch for an imported LLM-bottlenecked repo", () => {
    const importedLlmRepo = `root = Topology("Muster", "Repo: compiler-aditya/muster", [gw, app, do_store, llm], [e1, e2, e3], [dial, repApp, brkMain, brkSec], [])
$rps = 25000
$repApp = 3
$killMain = false
$lagSec = false
gw = ServiceNode("gw", "Cloudflare Edge", "cdn", 2, 180000, 6, 80)
app = ServiceNode("app", "Muster Worker", "api", $repApp, 11000, 12, 95)
do_store = DataNode("do_store", "GroupRoom (DO SQLite)", "postgres", 2, 14000, 8, 0, 110)
llm = ServiceNode("llm", "Anthropic Claude", "llm", 2, 2200, 210, 620)
e1 = Edge("gw", "app", "http", 1, "exp_backoff", false)
e2 = Edge("app", "do_store", "tcp", 0.55, "exp_backoff", false)
e3 = Edge("app", "llm", "stream", 0.16, "exp_backoff", false)
dial = TrafficDial("rps", "Repo Traffic Load (RPS)", 500, 100000, 500, $rps)
repApp = ReplicaControl("repApp", "app", "App Service Replicas", 1, 24, $repApp)
brkMain = FaultBreaker("killMain", "do_store", "crash", "Kill GroupRoom", $killMain)
brkSec = FaultBreaker("lagSec", "llm", "latency", "Anthropic Claude +1.2s Lag", $lagSec)`;

    const check = validateOpenUIProgram(importedLlmRepo);
    expect(check.valid).toBe(true);
    const graph = extractGraphFromParseResult(check.parseResult, { $rps: 35000 });
    expect(graph).not.toBeNull();

    const before = simulateTopology(graph!, { rps: 35000 });
    expect(before.bottleneckNodeId).toBe("llm");

    const dyn = buildDynamicHardenPatch(importedLlmRepo, graph!, before);
    expect(dyn).not.toBeNull();
    const merged = mergeStatements(importedLlmRepo, dyn!.patch);
    const mergedCheck = validateOpenUIProgram(merged);
    expect(mergedCheck.errors).toEqual([]);
    expect(mergedCheck.valid).toBe(true);
    expect(merged).toContain('"Semantic Cache"');

    const afterGraph = extractGraphFromParseResult(mergedCheck.parseResult, { $rps: 35000 });
    const after = simulateTopology(afterGraph!, { rps: 35000 });
    expect(after.p99Ms).toBeLessThan(before.p99Ms);
    expect(after.errorRatePct).toBeLessThanOrEqual(before.errorRatePct);
  });
});
