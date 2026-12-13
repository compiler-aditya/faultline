import { simulateTopology } from "./physics";
import type { TopologyGraph, TopologyNode } from "./types";

function slug(id: string): string {
  return id.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "node";
}

function terraformResourceForNode(node: TopologyNode, replicas: number): string {
  const s = slug(node.id);
  switch (node.kind) {
    case "cdn":
      return `# Edge CDN: ${node.label}
resource "aws_cloudfront_distribution" "${s}" {
  enabled             = true
  comment             = "${node.label} (capacity ${node.capacityRps} rps)"
  default_root_object = "index.html"
  price_class         = "PriceClass_All"
}`;
    case "gateway":
      return `# API Gateway / Load Balancer: ${node.label}
resource "aws_apigatewayv2_api" "${s}" {
  name          = "${s}-gateway"
  protocol_type = "HTTP"
}`;
    case "api":
    case "auth":
    case "worker":
      return `# Compute (${node.kind}): ${node.label}
resource "aws_ecs_service" "${s}" {
  name            = "${s}"
  desired_count   = ${replicas}
  launch_type     = "FARGATE"
  # Estimated capacity: ${(node.capacityRps * replicas).toLocaleString()} RPS
}`;
    case "redis":
      return `# In-Memory Cache: ${node.label}
resource "aws_elasticache_replication_group" "${s}" {
  replication_group_id = "${s}-cache"
  description          = "${node.label} (${Math.round(node.hitRate * 100)}% target hit rate)"
  node_type            = "cache.r7g.large"
  num_cache_clusters   = ${Math.max(2, replicas)}
}`;
    case "postgres":
      return `# Relational Database: ${node.label}
resource "aws_rds_cluster" "${s}" {
  cluster_identifier = "${s}-pg"
  engine             = "aurora-postgresql"
  engine_version     = "16.4"
}
resource "aws_rds_cluster_instance" "${s}_instances" {
  count              = ${replicas}
  cluster_identifier = aws_rds_cluster.${s}.id
  instance_class     = "db.r7g.xlarge"
  engine             = aws_rds_cluster.${s}.engine
}`;
    case "kafka":
      return `# Event Stream / Queue: ${node.label}
resource "aws_msk_cluster" "${s}" {
  cluster_name           = "${s}-stream"
  kafka_version          = "3.7.0"
  number_of_broker_nodes = ${Math.max(3, replicas)}
}`;
    case "s3":
      return `# Object Storage: ${node.label}
resource "aws_s3_bucket" "${s}" {
  bucket_prefix = "${s}-"
}`;
    case "vector_db":
      return `# Vector Store: ${node.label}
resource "aws_opensearchserverless_collection" "${s}" {
  name = "${s}-vectors"
  type = "VECTORSEARCH"
}`;
    case "llm":
      return `# Nebius AI Cloud / Token Factory GPU Endpoint: ${node.label}
# Provider: nebius (replicas=${replicas}, capacity=${node.capacityRps} rps/unit)
variable "${s}_endpoint_url" {
  default = "https://api.tokenfactory.nebius.com/v1"
}`;
    case "external":
      return `# External Dependency (Circuit-Breaker Protected): ${node.label}
variable "${s}_base_url" {
  description = "Upstream endpoint for ${node.label}"
  type        = string
}`;
  }
}

export function compileToTerraform(
  graph: TopologyGraph,
  replicaOverrides: Record<string, number> = {}
): string {
  const header = `# Generated deterministically from OpenUI Lang AST by FAULTLINE
# System: ${graph.title} — ${graph.subtitle}

terraform {
  required_version = ">= 1.7.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
  }
}

provider "aws" {
  region = "us-east-1"
}
`;

  const blocks = graph.nodes.map((n) =>
    terraformResourceForNode(n, replicaOverrides[n.id] ?? n.replicas)
  );
  return [header, ...blocks].join("\n\n");
}

export function compileToDockerCompose(
  graph: TopologyGraph,
  replicaOverrides: Record<string, number> = {}
): string {
  const lines: string[] = [
    `# Generated deterministically from OpenUI Lang AST by FAULTLINE`,
    `# System: ${graph.title}`,
    `services:`,
  ];

  const edgesFrom = (id: string) =>
    graph.edges.filter((e) => e.from === id).map((e) => slug(e.to));

  for (const node of graph.nodes) {
    const s = slug(node.id);
    const reps = replicaOverrides[node.id] ?? node.replicas;
    const deps = edgesFrom(node.id).filter((d) => d !== s);

    lines.push(`  ${s}:`);
    switch (node.kind) {
      case "cdn":
      case "gateway":
        lines.push(`    image: nginx:1.27-alpine`);
        lines.push(`    ports: ["80:80"]`);
        break;
      case "redis":
        lines.push(`    image: redis:7.4-alpine`);
        lines.push(`    command: ["redis-server", "--save", "60", "1"]`);
        break;
      case "postgres":
        lines.push(`    image: postgres:16-alpine`);
        lines.push(`    environment:`);
        lines.push(`      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-faultline_dev}`);
        break;
      case "kafka":
        lines.push(`    image: apache/kafka:3.8.0`);
        break;
      case "s3":
        lines.push(`    image: minio/minio:latest`);
        lines.push(`    command: server /data`);
        break;
      case "vector_db":
        lines.push(`    image: qdrant/qdrant:latest`);
        break;
      default:
        lines.push(`    build: ./services/${s}`);
        lines.push(`    environment:`);
        lines.push(`      SERVICE_KIND: "${node.kind}"`);
        if (node.kind === "llm") {
          lines.push(`      OPENAI_BASE_URL: "https://api.tokenfactory.nebius.com/v1"`);
        }
        break;
    }

    if (reps > 1) {
      lines.push(`    deploy:`);
      lines.push(`      replicas: ${reps}`);
    }
    if (deps.length > 0) {
      lines.push(`    depends_on:`);
      for (const d of deps) {
        lines.push(`      - ${d}`);
      }
    }
  }

  return lines.join("\n");
}

export function compileToAdr(
  graph: TopologyGraph,
  rps: number,
  replicaOverrides: Record<string, number> = {}
): string {
  const sim = simulateTopology(graph, { rps, replicaOverrides });
  const nodeRows = graph.nodes
    .map((n) => {
      const m = sim.nodeMetrics[n.id];
      return `| ${n.label} (\`${n.kind}\`) | ${m?.replicas ?? n.replicas} | ${Math.round((m?.utilization ?? 0) * 100)}% | ${m?.latencyMs ?? n.baseLatencyMs} ms | $${m?.monthlyCostUsd ?? n.costPerUnit}/mo |`;
    })
    .join("\n");

  const cbEdges = graph.edges.filter((e) => e.circuitBreaker).length;

  return `# ADR: ${graph.title}

- **Status:** Simulated via FAULTLINE (OpenUI Lang 1.0)
- **Context:** ${graph.subtitle}
- **Target Load:** ${rps.toLocaleString()} RPS (Max Safe Capacity: **${sim.maxSafeRps.toLocaleString()} RPS**)

## Simulated Telemetry Snapshot

| Metric | Value |
|---|---|
| P50 / P95 / P99 Latency | ${sim.p50Ms} ms / ${sim.p95Ms} ms / **${sim.p99Ms} ms** |
| Error Rate | ${sim.errorRatePct}% (${sim.totalDroppedRps} dropped/s) |
| Estimated Monthly Burn | **$${sim.monthlyCostUsd.toLocaleString()}/mo** |
| 99.99% SLA Error Budget | ${sim.slaLabel} |
| Primary Bottleneck | \`${sim.bottleneckNodeId ?? "none"}\` |
| Circuit-Breaker Coverage | ${cbEdges}/${graph.edges.length} edges protected |

## Component Capacity & Cost Table

| Component | Replicas | Utilization | Latency | Monthly Cost |
|---|---:|---:|---:|---:|
${nodeRows}

## Consequences
- Any node exceeding 75% utilization under peak bursts should be scaled horizontally or fronted with read-through caching.
- Edges marked with \`circuitBreaker=true\` shed load in 5 ms during downstream brownouts, preventing cascading thread exhaustion.
`;
}

/** Build an OpenUI Lang program compatible with @openuidev/channels (Slack & Discord) for War-Room incident reporting. */
export function buildChannelIncidentProgram(
  graph: TopologyGraph,
  rps: number,
  replicaOverrides: Record<string, number> = {}
): string {
  const sim = simulateTopology(graph, { rps, replicaOverrides });
  const bottleneck = sim.bottleneckNodeId
    ? graph.nodes.find((n) => n.id === sim.bottleneckNodeId)?.label ?? sim.bottleneckNodeId
    : "None";

  const statusTag =
    sim.overallStatus === "critical"
      ? "CRITICAL INCIDENT"
      : sim.overallStatus === "degraded"
        ? "DEGRADED PERFORMANCE"
        : "HEALTHY / WITHIN SLA";

  const labels = graph.nodes.slice(0, 6).map((n) => JSON.stringify(n.label.slice(0, 14)));
  const utils = graph.nodes
    .slice(0, 6)
    .map((n) => Math.min(100, Math.round((sim.nodeMetrics[n.id]?.utilization ?? 0) * 100)));

  const rows = graph.nodes.slice(0, 6).map((n) => {
    const m = sim.nodeMetrics[n.id];
    return [
      n.label,
      `${m?.replicas ?? n.replicas}x`,
      `${Math.round((m?.utilization ?? 0) * 100)}%`,
      `${m?.latencyMs ?? n.baseLatencyMs}ms`,
    ];
  });

  return `root = Root([hdr, summary, fields, div, tbl, chart, actions])
hdr = Header(${JSON.stringify(`FAULTLINE · ${graph.title}`)})
summary = Section(${JSON.stringify(`*Status:* ${statusTag} — Simulated at *${rps.toLocaleString()} RPS* (${graph.subtitle})`)})
fields = Fields([f1, f2, f3, f4])
f1 = Field("P99 Latency", ${JSON.stringify(`${sim.p99Ms} ms`)})
f2 = Field("Error Rate", ${JSON.stringify(`${sim.errorRatePct}%`)})
f3 = Field("Monthly Burn", ${JSON.stringify(`$${sim.monthlyCostUsd.toLocaleString()}/mo`)})
f4 = Field("Bottleneck", ${JSON.stringify(bottleneck)})
div = Divider()
tbl = Table(["Service", "Replicas", "Load", "Latency"], ${JSON.stringify(rows)})
chart = Chart("bar", [${labels.join(", ")}], [${utils.join(", ")}], "Node Utilization (%)", "Utilization %", "Service", "Load %")
actions = Actions([btnScale, btnHarden, btnLink])
btnScale = Button("Scale Bottleneck +2", Action([@Set($action, "scale")]), "primary")
btnHarden = Button("Trigger Auto-Harden Patch", Action([@Set($action, "harden")]))
btnLink = LinkButton("Open Live Simulation", "https://burnthechat.com/leaderboard/")`;
}
