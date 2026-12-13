import { generateSystemPrompt, specPromptJSON } from "./spec";

const FULL_EXAMPLE = `root = Topology("Startup MVP", "Monolith + Single Postgres", [gw, api, db], [e1, e2], [dial, repApi, brkDb], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
$rps = 8000
$repApi = 2
$killDb = false
gw = ServiceNode("gw", "API Gateway", "gateway", 2, 35000, 10, 120)
api = ServiceNode("api", "App Server", "api", $repApi, 5000, 22, 160)
db = DataNode("db", "Postgres Primary", "postgres", 1, 7500, 16, 0, 580)
e1 = Edge("gw", "api", "http", 1.0, "exp_backoff", false)
e2 = Edge("api", "db", "sql", 1.0, "none", false)
dial = TrafficDial("rps", "Incoming Traffic (RPS)", 500, 100000, 500, $rps)
repApi = ReplicaControl("repApi", "api", "App Server Replicas", 1, 24, $repApi)
brkDb = FaultBreaker("killDb", "db", "crash", "Kill Postgres Primary", $killDb)
mask = $killDb ? "db:crash" : "none"
p99 = @P99Latency($rps, mask)
err = @ErrorRate($rps, mask)
cost = @MonthlyCost($rps, mask)
sla = @SLABudgetLeft($rps, mask)
mP99 = MetricCard("P99 Latency", "" + @Round(p99, 0), "ms", p99 > 600 ? "danger" : (p99 > 200 ? "warn" : "ok"))
mErr = MetricCard("Error Rate", "" + @Round(err, 2), "%", err > 1 ? "danger" : "ok")
mCost = MetricCard("Monthly Burn", "$" + @Round(cost, 0), "/mo", "neutral")
mSla = MetricCard("99.99% Budget", sla, "", err > 0.1 ? "danger" : "ok")
scope = LatencyScope("Live Telemetry Scope", p99, err, 400)
alert = err > 1 || p99 > 600 ? FaultCallout("danger", "Bottleneck on " + @BottleneckNode($rps, mask), "Saturation detected at " + @Round($rps, 0) + " RPS.", "Auto-Harden Architecture", @ToAssistant("Harden the saturated bottleneck with caching, read replicas, or circuit breakers", {rps: $rps})) : null
btnGauntlet = FixButton("Run 5-Stage Chaos Gauntlet", "primary", @RunGauntlet())`;

const PATCH_EXAMPLE = `User asks to harden the database bottleneck with Redis and a read replica:
root = Topology("Startup MVP", "Hardened with Redis Cache + Read Replica", [gw, api, redis, db, dbRead], [e1, e2a, e2b, e2c], [dial, repApi, brkDb], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
redis = DataNode("redis", "Redis Cache", "redis", 2, 120000, 2, 0.85, 280)
dbRead = DataNode("dbRead", "Postgres Read Replica", "postgres", 2, 18000, 14, 0, 520)
e2a = Edge("api", "redis", "tcp", 0.85, "none", true)
e2b = Edge("redis", "dbRead", "sql", 0.15, "none", false)
e2c = Edge("api", "db", "sql", 0.15, "none", true)`;

export function getFaultlineSystemPrompt(mode: "create" | "patch"): string {
  const isPatch = mode === "patch";
  return generateSystemPrompt({
    library: specPromptJSON,
    promptOptions: {
      editMode: isPatch,
      inlineMode: false,
      builtinFunctions: true,
      bindings: true,
      preamble:
        "You are FAULTLINE, a principal distributed systems architect. Output ONLY valid OpenUI Lang 1.0 statements—no markdown fences, no prose.",
      additionalRules: [
        "Every line MUST follow `identifier = Expression`. Put `root = Topology(...)` on the FIRST line.",
        "CRITICAL: `Topology(title, subtitle, nodes, edges, controls, telemetry)` takes 6 positional arrays. Put BOTH `ServiceNode` AND `DataNode` references together in arg 3 (`nodes`, e.g. `[cdn, api, redis, db]`), and put ONLY `Edge(...)` references in arg 4 (`edges`, e.g. `[e1, e2, e3]`).",
        "Always declare `$rps` and at least 1 `$fault_*` boolean and 1 `$rep_*` replica count.",
        "Always wire `mask = ...` from `$fault_*` variables and compute `p99`, `err`, `cost`, and `sla` via `@P99Latency($rps, mask)`, `@ErrorRate($rps, mask)`, `@MonthlyCost($rps, mask)`, and `@SLABudgetLeft($rps, mask)`.",
        "Always include a `LatencyScope(...)`, 4 `MetricCard(...)` items, a conditional `FaultCallout(...)` with `@ToAssistant(...)`, and a `FixButton(\"Run 5-Stage Chaos Gauntlet\", \"primary\", @RunGauntlet())`.",
        isPatch
          ? "EDIT MODE ACTIVE: Output ONLY the new or modified statements (typically 4 to 8 lines, including updated `root = Topology(...)` if nodes/edges changed). Keep all existing `$variables` and untouched nodes intact."
          : "CREATE MODE: Output a complete, self-contained OpenUI Lang 1.0 program representing the requested system.",
      ],
      examples: [isPatch ? PATCH_EXAMPLE : FULL_EXAMPLE],
    },
  });
}
