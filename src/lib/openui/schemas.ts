import {
  action,
  defineAction,
  defineFunction,
  type ComponentGroup,
} from "@openuidev/lang-core";
import { reactive } from "@openuidev/lang-core/runtime";
import { z } from "zod/v4";
import { computeMaxSafeRps, parseFaultMask } from "@/engine/physics";
import {
  getActiveCanvasOverrides,
  getActiveGraph,
  runMergedSimulation,
} from "./activeGraph";

// ============================================================================
// OpenUI 1.0 Custom Deterministic @Functions (pure, synchronous, 0ms local)
// ============================================================================

export const fnP99Latency = defineFunction({
  name: "P99Latency",
  description: "Computes simulated end-to-end P99 latency in milliseconds",
  params: z.object({
    rps: z.number(),
    faultMask: z.string().default("none"),
  }),
  returns: z.number(),
  fn: ({ rps, faultMask }) => runMergedSimulation(rps, faultMask).p99Ms,
});

export const fnErrorRate = defineFunction({
  name: "ErrorRate",
  description: "Computes percentage of dropped/5xx requests (0-100)",
  params: z.object({
    rps: z.number(),
    faultMask: z.string().default("none"),
  }),
  returns: z.number(),
  fn: ({ rps, faultMask }) => runMergedSimulation(rps, faultMask).errorRatePct,
});

export const fnMonthlyCost = defineFunction({
  name: "MonthlyCost",
  description: "Computes estimated monthly infrastructure + egress + LLM token cost in USD",
  params: z.object({
    rps: z.number(),
    faultMask: z.string().default("none"),
  }),
  returns: z.number(),
  fn: ({ rps, faultMask }) => runMergedSimulation(rps, faultMask).monthlyCostUsd,
});

export const fnBottleneckNode = defineFunction({
  name: "BottleneckNode",
  description: "Returns the ID of the most saturated or crashed node",
  params: z.object({
    rps: z.number(),
    faultMask: z.string().default("none"),
  }),
  returns: z.string(),
  fn: ({ rps, faultMask }) =>
    runMergedSimulation(rps, faultMask).bottleneckNodeId ?? "none",
});

export const fnSLABudgetLeft = defineFunction({
  name: "SLABudgetLeft",
  description: "Returns remaining 99.99% monthly SLA error budget label",
  params: z.object({
    rps: z.number(),
    faultMask: z.string().default("none"),
  }),
  returns: z.string(),
  fn: ({ rps, faultMask }) => runMergedSimulation(rps, faultMask).slaLabel,
});

export const fnMaxSafeRps = defineFunction({
  name: "MaxSafeRps",
  description: "Returns maximum sustainable RPS before SLA breach",
  params: z.object({
    faultMask: z.string().default("none"),
  }),
  returns: z.number(),
  fn: ({ faultMask }) => {
    const graph = getActiveGraph();
    const { faults, replicas } = getActiveCanvasOverrides();
    return computeMaxSafeRps(graph, { ...parseFaultMask(faultMask), ...faults }, replicas);
  },
});

export const FAULTLINE_FUNCTIONS = [
  fnP99Latency,
  fnErrorRate,
  fnMonthlyCost,
  fnBottleneckNode,
  fnSLABudgetLeft,
  fnMaxSafeRps,
];

// ============================================================================
// OpenUI 1.0 Custom Typed @Actions
// ============================================================================

export const actInjectFault = defineAction({
  name: "InjectFault",
  description: "Injects or clears a chaos fault on a target node",
  params: z.object({
    targetId: z.string(),
    fault: z.enum(["none", "crash", "latency", "packet_loss", "cache_flush", "rate_limit"]),
  }),
});

export const actRunGauntlet = defineAction({
  name: "RunGauntlet",
  description: "Runs the automated 5-stage Chaos Gauntlet resilience test",
  params: z.object({}),
});

export const actExportArtifact = defineAction({
  name: "ExportArtifact",
  description: "Exports production IaC or scorecard artifact from the live OpenUI AST",
  params: z.object({
    format: z.enum(["terraform", "compose", "adr", "scorecard"]),
  }),
});

export const actPreviewChannelCard = defineAction({
  name: "PreviewChannelCard",
  description: "Compiles the live incident status into Slack or Discord via @openuidev/channels",
  params: z.object({
    platform: z.enum(["slack", "discord"]),
  }),
});

export const actCopyShareLink = defineAction({
  name: "CopyShareLink",
  description: "Copies a stateless #arch= live simulation URL",
  params: z.object({}),
});

export const FAULTLINE_ACTIONS = [
  actInjectFault,
  actRunGauntlet,
  actExportArtifact,
  actPreviewChannelCard,
  actCopyShareLink,
];

// ============================================================================
// Flat Zod v4 Component Prop Schemas (Key order = positional arg order!)
// ============================================================================

export const ServiceNodeProps = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["cdn", "gateway", "api", "worker", "llm", "auth", "external"]),
  replicas: z.number(),
  capacityRps: z.number(),
  baseLatencyMs: z.number(),
  costPerUnit: z.number(),
  region: z.string().optional(),
});

export const DataNodeProps = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["postgres", "redis", "kafka", "s3", "vector_db"]),
  replicas: z.number(),
  capacityRps: z.number(),
  baseLatencyMs: z.number(),
  hitRate: z.number().optional(),
  costPerUnit: z.number(),
});

export const EdgeProps = z.object({
  from: z.string(),
  to: z.string(),
  protocol: z.enum(["http", "grpc", "sql", "tcp", "async", "stream"]),
  trafficPct: z.number(),
  retryPolicy: z.enum(["none", "fixed", "exp_backoff"]).optional(),
  circuitBreaker: z.boolean().optional(),
});

export const TrafficDialProps = z.object({
  name: z.string(),
  label: z.string(),
  min: z.number(),
  max: z.number(),
  step: z.number(),
  value: reactive(z.number()),
});

export const FaultBreakerProps = z.object({
  name: z.string(),
  targetId: z.string(),
  faultType: z.enum(["crash", "latency", "packet_loss", "cache_flush", "rate_limit"]),
  label: z.string(),
  active: reactive(z.boolean()),
});

export const ReplicaControlProps = z.object({
  name: z.string(),
  targetId: z.string(),
  label: z.string(),
  min: z.number(),
  max: z.number(),
  value: reactive(z.number()),
});

export const MetricCardProps = z.object({
  label: z.string(),
  value: z.string(),
  unit: z.string().optional(),
  status: z.enum(["ok", "warn", "danger", "neutral"]).optional(),
});

export const LatencyScopeProps = z.object({
  title: z.string(),
  p99Ms: z.number(),
  errorRatePct: z.number(),
  slaTargetMs: z.number().optional(),
});

export const FaultCalloutProps = z.object({
  severity: z.enum(["info", "warn", "danger"]),
  title: z.string(),
  detail: z.string(),
  fixLabel: z.string().optional(),
  action: action().optional(),
});

export const FixButtonProps = z.object({
  label: z.string(),
  variant: z.enum(["primary", "secondary", "danger"]).optional(),
  action: action().optional(),
});

export const FAULTLINE_COMPONENT_GROUPS: ComponentGroup[] = [
  {
    name: "Topology",
    components: ["Topology", "ServiceNode", "DataNode", "Edge"],
    notes: [
      "- Define `root = Topology(...)` on the FIRST line for optimal progressive streaming.",
      "- Node IDs in `Edge(from, to, ...)` MUST match existing ServiceNode/DataNode `id` values.",
      "- Keep architectures realistic with 4 to 8 nodes and clear left-to-right flow (cdn/gateway -> api/auth -> redis/kafka/worker -> postgres/s3/external/llm).",
    ],
  },
  {
    name: "Interactive Controls",
    components: ["TrafficDial", "FaultBreaker", "ReplicaControl"],
    notes: [
      "- Bind TrafficDial `value` to `$rps`, ReplicaControl `value` to a `$rep_*` variable, and FaultBreaker `active` to a `$fault_*` boolean variable.",
      "- Pass the `$rep_*` variable directly into the target ServiceNode/DataNode `replicas` argument so scaling updates both the diagram and physics live.",
    ],
  },
  {
    name: "Telemetry & Actions",
    components: ["MetricCard", "LatencyScope", "FaultCallout", "FixButton"],
    notes: [
      "- Compute MetricCard and LatencyScope values deterministically using `@P99Latency($rps, faultMask)`, `@ErrorRate($rps, faultMask)`, `@MonthlyCost($rps, faultMask)`, `@SLABudgetLeft($rps, faultMask)`, and `@MaxSafeRps(faultMask)`.",
      "- Always include a conditional `FaultCallout` that appears when `err > 1 || p99 > 600` with a `@ToAssistant(...)` patch action.",
    ],
  },
];
