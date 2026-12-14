import type {
  EdgeProtocol,
  NodeKind,
  SimulationResult,
  TopologyGraph,
} from "@/engine/types";

export interface AddNodeTemplate {
  kind: NodeKind;
  category: "service" | "data";
  label: string;
  desc: string;
  capacityRps: number;
  baseLatencyMs: number;
  hitRate: number;
  costPerUnit: number;
  defaultProtocol: EdgeProtocol;
}

export const ADD_NODE_TEMPLATES: AddNodeTemplate[] = [
  {
    kind: "redis",
    category: "data",
    label: "Redis Cache",
    desc: "Answers repeat reads from memory so the database is not asked again",
    capacityRps: 180000,
    baseLatencyMs: 2,
    hitRate: 0.85,
    costPerUnit: 320,
    defaultProtocol: "tcp",
  },
  {
    kind: "kafka",
    category: "data",
    label: "Kafka Queue",
    desc: "A waiting line that spreads a burst of work out over time",
    capacityRps: 120000,
    baseLatencyMs: 6,
    hitRate: 0,
    costPerUnit: 450,
    defaultProtocol: "async",
  },
  {
    kind: "postgres",
    category: "data",
    label: "Postgres Replica",
    desc: "A copy of a database that takes the read traffic",
    capacityRps: 20000,
    baseLatencyMs: 14,
    hitRate: 0,
    costPerUnit: 680,
    defaultProtocol: "sql",
  },
  {
    kind: "api",
    category: "service",
    label: "Compute API",
    desc: "A new backend service that another service calls",
    capacityRps: 6500,
    baseLatencyMs: 20,
    hitRate: 0,
    costPerUnit: 180,
    defaultProtocol: "http",
  },
  {
    kind: "llm",
    category: "service",
    label: "AI Inference",
    desc: "An AI model service that another service calls",
    capacityRps: 4000,
    baseLatencyMs: 190,
    hitRate: 0,
    costPerUnit: 920,
    defaultProtocol: "http",
  },
  {
    kind: "cdn",
    category: "service",
    label: "Edge CDN",
    desc: "Serves pages and files from servers near the visitor",
    capacityRps: 250000,
    baseLatencyMs: 8,
    hitRate: 0.72,
    costPerUnit: 390,
    defaultProtocol: "http",
  },
];

function splitTopLevelArgs(inner: string): string[] {
  const args: string[] = [];
  let depthParen = 0;
  let depthBracket = 0;
  let inQuotes = false;
  let escaped = false;
  let start = 0;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;

    if (ch === "(") depthParen++;
    else if (ch === ")") depthParen = Math.max(0, depthParen - 1);
    else if (ch === "[") depthBracket++;
    else if (ch === "]") depthBracket = Math.max(0, depthBracket - 1);
    else if (ch === "," && depthParen === 0 && depthBracket === 0) {
      args.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = inner.slice(start).trim();
  if (tail) args.push(tail);
  return args;
}

/** Where a newly added part goes relative to the part the user picked. */
export type AddPlacement = "in_front_of" | "replica_of" | "called_by";

/** Caches, CDNs and queues shield what is behind them; a replica shares a database's load. */
export function placementFor(kind: NodeKind): AddPlacement {
  if (kind === "redis" || kind === "cdn" || kind === "kafka") return "in_front_of";
  if (kind === "postgres") return "replica_of";
  return "called_by";
}

const isDatabase = (kind: NodeKind) => kind === "postgres" || kind === "vector_db";

/** The parts a given kind can sensibly attach to (a replica needs a database). */
export function addTargetsFor(
  kind: NodeKind,
  graph: TopologyGraph
): TopologyGraph["nodes"] {
  if (placementFor(kind) === "replica_of") {
    const dbs = graph.nodes.filter((n) => isDatabase(n.kind));
    if (dbs.length > 0) return dbs;
  }
  return graph.nodes;
}

/** The most useful place to put a new part, so the default choice already helps. */
export function defaultAddTarget(kind: NodeKind, graph: TopologyGraph): string {
  const first = graph.nodes[0]?.id ?? "";
  const hasIncoming = new Set(graph.edges.map((e) => e.to));
  const byKind = (...kinds: NodeKind[]) =>
    graph.nodes.find((n) => kinds.includes(n.kind))?.id;

  switch (kind) {
    case "redis":
      return byKind("postgres", "vector_db") ?? byKind("llm", "external") ?? first;
    case "kafka":
      return byKind("postgres", "worker") ?? byKind("vector_db") ?? first;
    case "cdn":
      return graph.nodes.find((n) => !hasIncoming.has(n.id))?.id ?? first;
    case "postgres":
      return byKind("postgres", "vector_db") ?? first;
    default:
      return byKind("api", "gateway") ?? first;
  }
}

/** Plain-language label and one-sentence effect for the Add menu. */
export function describeAdd(
  kind: NodeKind,
  targetLabel: string
): { verb: string; effect: string } {
  switch (kind) {
    case "redis":
      return {
        verb: "Put in front of",
        effect: `Requests to ${targetLabel} go through the cache first. About 85% are answered from memory and never reach ${targetLabel}.`,
      };
    case "cdn":
      return {
        verb: "Put in front of",
        effect: `Visitors reach the CDN first. About 72% of requests are served from the edge and never reach ${targetLabel}.`,
      };
    case "kafka":
      return {
        verb: "Put in front of",
        effect: `Work for ${targetLabel} waits in a queue first, so a burst is spread out instead of hitting ${targetLabel} all at once.`,
      };
    case "postgres":
      return {
        verb: "Read replica of",
        effect: `A copy of ${targetLabel} that takes about 70% of its load (the reads). Writes still go to ${targetLabel}.`,
      };
    case "llm":
      return {
        verb: "Called by",
        effect: `A new AI model service. ${targetLabel} sends half of its requests to it.`,
      };
    default:
      return {
        verb: "Called by",
        effect: `A new service. ${targetLabel} sends half of its requests to it.`,
      };
  }
}

interface ParsedEdgeLine {
  varName: string;
  from: string;
  to: string;
  protocol: string;
  pct: number;
  retry: string;
  breaker: string;
}

const EDGE_LINE_RE =
  /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*Edge\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,\s*([0-9.]+)\s*,\s*"([^"]+)"\s*,\s*(true|false)\s*\)\s*$/;

function parseEdgeLines(lines: string[]): ParsedEdgeLine[] {
  const out: ParsedEdgeLine[] = [];
  for (const line of lines) {
    const m = line.match(EDGE_LINE_RE);
    if (!m) continue;
    out.push({
      varName: m[1],
      from: m[2],
      to: m[3],
      protocol: m[4],
      pct: Number(m[5]),
      retry: m[6],
      breaker: m[7],
    });
  }
  return out;
}

const pctText = (n: number) => String(Math.round(n * 1000) / 1000);

/**
 * Generates a deterministic OpenUI Lang 1.0 mergeStatements() patch that adds a new
 * ServiceNode/DataNode where it actually does its job:
 *   - a cache, CDN or queue is spliced IN FRONT OF the chosen part (its callers are re-routed),
 *   - a database replica takes the read share of the chosen database's traffic,
 *   - a service is called by the chosen part.
 * `attachFromId` is the part the user picked.
 */
export function buildAddNodePatch(
  currentProgram: string,
  opts: {
    kind: NodeKind;
    label: string;
    category: "service" | "data";
    attachFromId: string;
    placement?: AddPlacement;
  }
): string | null {
  const lines = currentProgram.split("\n");
  const rootLine = lines.find((l) => /^\s*root\s*=\s*Topology\s*\(/.test(l));
  if (!rootLine) return null;

  const openIdx = rootLine.indexOf("(");
  const closeIdx = rootLine.lastIndexOf(")");
  if (openIdx === -1 || closeIdx <= openIdx) return null;

  const args = splitTopLevelArgs(rootLine.slice(openIdx + 1, closeIdx));
  if (args.length < 6) return null;

  const existingVars = new Set<string>();
  for (const line of lines) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (m) existingVars.add(m[1]);
  }

  let idx = 1;
  while (
    existingVars.has(`${opts.kind}_${idx}`) ||
    currentProgram.includes(`"${opts.kind}_${idx}"`)
  ) {
    idx++;
  }
  const nodeVar = `${opts.kind}_${idx}`;

  let edgeCounter = 1;
  const newEdgeVars: string[] = [];
  const nextEdgeVar = () => {
    while (existingVars.has(`e_add_${edgeCounter}`)) edgeCounter++;
    const name = `e_add_${edgeCounter}`;
    existingVars.add(name);
    newEdgeVars.push(name);
    return name;
  };

  const tpl =
    ADD_NODE_TEMPLATES.find((t) => t.kind === opts.kind) ?? ADD_NODE_TEMPLATES[0];

  const nodesArg = args[2];
  const edgesArg = args[3];
  if (!nodesArg.startsWith("[") || !nodesArg.endsWith("]")) return null;
  if (!edgesArg.startsWith("[") || !edgesArg.endsWith("]")) return null;

  const target = opts.attachFromId;
  const incoming = parseEdgeLines(lines).filter((e) => e.to === target);
  let placement = opts.placement ?? placementFor(opts.kind);
  // A replica needs existing callers to share; without them it is just a new downstream part.
  if (placement === "replica_of" && incoming.length === 0) placement = "called_by";

  const edgeDecls: string[] = [];
  if (placement === "in_front_of") {
    // Re-route every caller of the target through the new part, then on to the target.
    for (const e of incoming) {
      edgeDecls.push(
        `${e.varName} = Edge("${e.from}", "${nodeVar}", "${tpl.defaultProtocol}", ${pctText(e.pct)}, "${e.retry}", ${e.breaker})`
      );
    }
    const onward = incoming[0]?.protocol ?? "http";
    edgeDecls.push(
      `${nextEdgeVar()} = Edge("${nodeVar}", "${target}", "${onward}", 1, "none", true)`
    );
  } else if (placement === "replica_of") {
    // Writes (about 30%) stay on the primary; reads (about 70%) move to the replica.
    for (const e of incoming) {
      edgeDecls.push(
        `${e.varName} = Edge("${e.from}", "${target}", "${e.protocol}", ${pctText(e.pct * 0.3)}, "${e.retry}", ${e.breaker})`
      );
      edgeDecls.push(
        `${nextEdgeVar()} = Edge("${e.from}", "${nodeVar}", "${tpl.defaultProtocol}", ${pctText(e.pct * 0.7)}, "${e.retry}", true)`
      );
    }
  } else {
    edgeDecls.push(
      `${nextEdgeVar()} = Edge("${target}", "${nodeVar}", "${tpl.defaultProtocol}", 0.5, "exp_backoff", true)`
    );
  }

  const nodesInner = nodesArg.slice(1, -1).trim();
  const edgesInner = edgesArg.slice(1, -1).trim();
  const addedEdges = newEdgeVars.join(", ");

  args[2] = nodesInner ? `[${nodesInner}, ${nodeVar}]` : `[${nodeVar}]`;
  args[3] = edgesInner ? `[${edgesInner}, ${addedEdges}]` : `[${addedEdges}]`;

  const nextRootLine = `root = Topology(${args.join(", ")})`;
  const safeLabel = opts.label.replace(/"/g, "'");
  const nodeDecl =
    opts.category === "data"
      ? `${nodeVar} = DataNode("${nodeVar}", "${safeLabel}", "${opts.kind}", 2, ${tpl.capacityRps}, ${tpl.baseLatencyMs}, ${tpl.hitRate}, ${tpl.costPerUnit})`
      : `${nodeVar} = ServiceNode("${nodeVar}", "${safeLabel}", "${opts.kind}", 2, ${tpl.capacityRps}, ${tpl.baseLatencyMs}, ${tpl.costPerUnit})`;

  return [nextRootLine, nodeDecl, ...edgeDecls].join("\n");
}

/**
 * Scales every part's base latency by `factor`, so the model's typical response time
 * matches a live measurement. Returns a mergeStatements() patch of the changed node lines,
 * or null when nothing would change.
 */
export function buildLatencyCalibrationPatch(
  currentProgram: string,
  factor: number
): string | null {
  if (!Number.isFinite(factor) || factor <= 0) return null;
  const scale = Math.min(8, Math.max(0.1, factor));
  const out: string[] = [];

  for (const line of currentProgram.split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(ServiceNode|DataNode)\s*\((.*)\)\s*$/);
    if (!m) continue;
    const args = splitTopLevelArgs(m[3]);
    // ServiceNode(id, label, kind, replicas, capacity, baseLatencyMs, ...) and DataNode share index 5.
    if (args.length < 6 || !/^[0-9]+(\.[0-9]+)?$/.test(args[5])) continue;
    const before = Number(args[5]);
    const after = Math.max(1, Math.round(before * scale * 10) / 10);
    if (after === before) continue;
    args[5] = String(after);
    out.push(`${m[1]} = ${m[2]}(${args.join(", ")})`);
  }

  return out.length > 0 ? out.join("\n") : null;
}

/**
 * Generates an architecture-aware OpenUI Lang 1.0 mergeStatements() patch
 * tailored to the bottleneck of ANY imported or custom repository topology.
 */
export function buildDynamicHardenPatch(
  currentProgram: string,
  graph: TopologyGraph,
  simulation: SimulationResult
): { patch: string; label: string } | null {
  const lines = currentProgram.split("\n");
  const rootLine = lines.find((l) => /^\s*root\s*=\s*Topology\s*\(/.test(l));
  if (!rootLine) return null;

  const openIdx = rootLine.indexOf("(");
  const closeIdx = rootLine.lastIndexOf(")");
  if (openIdx === -1 || closeIdx <= openIdx) return null;

  const args = splitTopLevelArgs(rootLine.slice(openIdx + 1, closeIdx));
  if (args.length < 6) return null;

  const nodesArg = args[2];
  const edgesArg = args[3];
  if (!nodesArg.startsWith("[") || !nodesArg.endsWith("]")) return null;
  if (!edgesArg.startsWith("[") || !edgesArg.endsWith("]")) return null;

  const existingVars = new Set<string>();
  const nodeDeclById = new Map<
    string,
    { varName: string; kind: "ServiceNode" | "DataNode"; callArgs: string[] }
  >();
  const edgeDecls: Array<{ varName: string; callArgs: string[] }> = [];

  for (const line of lines) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
    if (!m) continue;
    const varName = m[1];
    const rhs = m[2].trim();
    existingVars.add(varName);

    const fnMatch = rhs.match(/^(ServiceNode|DataNode|Edge)\s*\((.*)\)\s*$/);
    if (!fnMatch) continue;
    const fnName = fnMatch[1];
    const fnArgs = splitTopLevelArgs(fnMatch[2]);

    if ((fnName === "ServiceNode" || fnName === "DataNode") && fnArgs.length >= 4) {
      const id = fnArgs[0].replace(/^["']|["']$/g, "");
      nodeDeclById.set(id, { varName, kind: fnName, callArgs: fnArgs });
    } else if (fnName === "Edge" && fnArgs.length >= 6) {
      edgeDecls.push({ varName, callArgs: fnArgs });
    }
  }

  // Identify all stressed/saturated nodes (util >= 65% or fault/unhealthy) sorted highest-first
  const stressedNodes = graph.nodes
    .filter((n) => {
      const m = simulation.nodeMetrics[n.id];
      return m && (m.utilization >= 0.65 || m.status !== "healthy");
    })
    .sort(
      (a, b) =>
        (simulation.nodeMetrics[b.id]?.utilization ?? 0) -
        (simulation.nodeMetrics[a.id]?.utilization ?? 0)
    );

  if (stressedNodes.length === 0) {
    const fallbackNode =
      graph.nodes.find((n) => n.id === simulation.bottleneckNodeId) ??
      graph.nodes[graph.nodes.length - 1];
    if (fallbackNode) stressedNodes.push(fallbackNode);
  }
  if (stressedNodes.length === 0) return null;

  const patchLines: string[] = [];
  let nodesInner = nodesArg.slice(1, -1).trim();
  let edgesInner = edgesArg.slice(1, -1).trim();
  const mutatedEdges = new Set<string>();
  const patchLabels: string[] = [];

  const allocVar = (prefix: string) => {
    let i = 1;
    while (existingVars.has(`${prefix}${i}`) || currentProgram.includes(`"${prefix}${i}"`)) {
      i++;
    }
    const v = `${prefix}${i}`;
    existingVars.add(v);
    return v;
  };

  for (const targetNode of stressedNodes) {
    const m = simulation.nodeMetrics[targetNode.id];
    const currentReps = m?.replicas ?? targetNode.replicas;
    const util = m?.utilization ?? 0.8;
    const targetDecl = nodeDeclById.get(targetNode.id);

    const incomingEdges = edgeDecls.filter(
      (e) => e.callArgs[1].replace(/^["']|["']$/g, "") === targetNode.id
    );
    const alreadyCached = incomingEdges.some((e) => {
      const fromId = e.callArgs[0].replace(/^["']|["']$/g, "");
      return graph.nodes.find((n) => n.id === fromId)?.kind === "redis";
    });

    const willInsertCache =
      !alreadyCached &&
      (targetNode.kind === "llm" ||
        targetNode.kind === "postgres" ||
        targetNode.kind === "vector_db") &&
      incomingEdges.length > 0;

    // Aim to bring utilization well below 45% (Healthy green) in ONE click
    const cacheReduction = willInsertCache ? 0.25 : 1.0;
    const desiredReps = Math.min(
      24,
      Math.max(
        currentReps + 2,
        Math.ceil((Math.max(0.7, util) * cacheReduction * currentReps) / 0.42)
      )
    );

    if (targetDecl) {
      const repArg = targetDecl.callArgs[3];
      if (repArg.startsWith("$")) {
        patchLines.push(`${repArg} = ${desiredReps}`);
      } else {
        const nextArgs = [...targetDecl.callArgs];
        nextArgs[3] = String(desiredReps);
        patchLines.push(
          `${targetDecl.varName} = ${targetDecl.kind}(${nextArgs.join(", ")})`
        );
      }
    }

    if (willInsertCache) {
      const cacheKindLabel =
        targetNode.kind === "llm" ? "Semantic Cache" : "Redis Read Cache";
      const cacheHitRate = targetNode.kind === "llm" ? 0.78 : 0.85;
      const cacheVar = allocVar(targetNode.kind === "llm" ? "semCache" : "redisCache");

      patchLines.push(
        `${cacheVar} = DataNode("${cacheVar}", "${cacheKindLabel}", "redis", 2, 160000, 2, ${cacheHitRate}, 280)`
      );
      nodesInner = nodesInner ? `${nodesInner}, ${cacheVar}` : cacheVar;

      const primaryEdge = incomingEdges[0];
      const callerArg = primaryEdge.callArgs[0];
      const pctArg = primaryEdge.callArgs[3];
      const origProto = primaryEdge.callArgs[2];

      patchLines.push(
        `${primaryEdge.varName} = Edge(${callerArg}, "${cacheVar}", "tcp", ${pctArg}, "none", true)`
      );
      mutatedEdges.add(primaryEdge.varName);

      const missEdgeVar = allocVar("e_miss_");
      patchLines.push(
        `${missEdgeVar} = Edge("${cacheVar}", "${targetNode.id}", ${origProto}, 1.0, "exp_backoff", true)`
      );
      edgesInner = edgesInner ? `${edgesInner}, ${missEdgeVar}` : missEdgeVar;
      patchLabels.push(cacheKindLabel);
    } else {
      for (const e of incomingEdges) {
        if (mutatedEdges.has(e.varName)) continue;
        mutatedEdges.add(e.varName);
        const nextArgs = [...e.callArgs];
        nextArgs[5] = "true";
        patchLines.push(`${e.varName} = Edge(${nextArgs.join(", ")})`);
      }
      patchLabels.push(`${targetNode.label} ×${desiredReps}`);
    }
  }

  const label = patchLabels.slice(0, 2).join(" + ") || "Auto-Harden Patch";

  // Update Topology root subtitle and node/edge arrays
  args[1] = `"Hardened · ${label}"`;
  args[2] = `[${nodesInner}]`;
  args[3] = `[${edgesInner}]`;
  const nextRootLine = `root = Topology(${args.join(", ")})`;

  return {
    patch: [nextRootLine, ...patchLines].join("\n"),
    label,
  };
}
