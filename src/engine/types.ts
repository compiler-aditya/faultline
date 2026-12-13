export type ServiceKind =
  | "cdn"
  | "gateway"
  | "api"
  | "worker"
  | "llm"
  | "auth"
  | "external";

export type DataKind = "postgres" | "redis" | "kafka" | "s3" | "vector_db";

export type NodeKind = ServiceKind | DataKind;

export type EdgeProtocol = "http" | "grpc" | "sql" | "tcp" | "async" | "stream";

export type RetryPolicy = "none" | "fixed" | "exp_backoff";

export type FaultType =
  | "none"
  | "crash"
  | "latency"
  | "packet_loss"
  | "cache_flush"
  | "rate_limit";

export type HealthStatus = "healthy" | "degraded" | "critical";

export interface TopologyNode {
  id: string;
  label: string;
  kind: NodeKind;
  category: "service" | "data";
  replicas: number;
  capacityRps: number;
  baseLatencyMs: number;
  costPerUnit: number;
  hitRate: number; // 0..1 for cache/CDN nodes
  region?: string;
}

export interface TopologyEdge {
  from: string;
  to: string;
  protocol: EdgeProtocol;
  trafficPct: number; // 0..1 fraction of parent's effective traffic
  retryPolicy: RetryPolicy;
  circuitBreaker: boolean;
}

export interface TopologyGraph {
  title: string;
  subtitle: string;
  nodes: TopologyNode[];
  edges: TopologyEdge[];
}

export interface SimulationInput {
  rps: number;
  faults?: Record<string, FaultType>;
  replicaOverrides?: Record<string, number>;
}

export interface NodeMetrics {
  id: string;
  replicas: number;
  incomingRps: number;
  effectiveCapacityRps: number;
  utilization: number; // rho
  queueDepth: number;
  latencyMs: number;
  errorRatePct: number;
  droppedRps: number;
  monthlyCostUsd: number;
  fault: FaultType;
  status: HealthStatus;
}

export interface EdgeMetrics {
  from: string;
  to: string;
  rps: number;
  droppedRps: number;
  retryAmplified: boolean;
  circuitOpen: boolean;
  status: HealthStatus;
}

export interface SimulationResult {
  rps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  errorRatePct: number;
  totalDroppedRps: number;
  monthlyCostUsd: number;
  slaBudgetRemainingMin: number; // 99.99% monthly budget = 4.32 min
  slaLabel: string;
  bottleneckNodeId: string | null;
  maxSafeRps: number;
  overallStatus: HealthStatus;
  nodeMetrics: Record<string, NodeMetrics>;
  edgeMetrics: EdgeMetrics[];
}

export interface PositionedNode {
  node: TopologyNode;
  col: number;
  row: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export type GradeLetter = "A+" | "A" | "B" | "C" | "D" | "F";

export interface GauntletStageResult {
  id: string;
  name: string;
  description: string;
  injectedRps: number;
  faultSummary: string;
  p99Ms: number;
  errorRatePct: number;
  bottleneckNodeId: string | null;
  outcome: "PASS" | "WARN" | "FAIL";
  diagnosis: string;
}

export interface GauntletReport {
  title: string;
  grade: GradeLetter;
  score: number; // 0..100
  maxSafeRps: number;
  worstP99Ms: number;
  worstErrorRatePct: number;
  monthlyCostUsd: number;
  stages: GauntletStageResult[];
  summary: string;
  timestampIso: string;
}
