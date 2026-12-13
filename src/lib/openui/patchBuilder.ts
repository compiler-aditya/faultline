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
    desc: "Sub-2ms memory read shield (85% hit)",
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
    desc: "Async event buffer for burst smoothing",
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
    desc: "Read-scaled relational SQL store",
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
    desc: "Horizontally scalable HTTP/gRPC tier",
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
    desc: "Token-heavy LLM reasoning cluster",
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
    desc: "Global anycast edge cache & WAF",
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

/**
 * Generates a deterministic 3-line OpenUI Lang 1.0 mergeStatements() patch
 * that declares a new ServiceNode/DataNode, wires an Edge from `attachFromId`,
 * and appends both references to `root = Topology(...)`.
 */
export function buildAddNodePatch(
  currentProgram: string,
  opts: {
    kind: NodeKind;
    label: string;
    category: "service" | "data";
    attachFromId: string;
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

  let edgeIdx = 1;
  while (existingVars.has(`e_add_${edgeIdx}`)) {
    edgeIdx++;
  }
  const edgeVar = `e_add_${edgeIdx}`;

  const tpl =
    ADD_NODE_TEMPLATES.find((t) => t.kind === opts.kind) ?? ADD_NODE_TEMPLATES[0];

  const nodesArg = args[2];
  const edgesArg = args[3];
  if (!nodesArg.startsWith("[") || !nodesArg.endsWith("]")) return null;
  if (!edgesArg.startsWith("[") || !edgesArg.endsWith("]")) return null;

  const nodesInner = nodesArg.slice(1, -1).trim();
  const edgesInner = edgesArg.slice(1, -1).trim();

  args[2] = nodesInner ? `[${nodesInner}, ${nodeVar}]` : `[${nodeVar}]`;
  args[3] = edgesInner ? `[${edgesInner}, ${edgeVar}]` : `[${edgeVar}]`;

  const nextRootLine = `root = Topology(${args.join(", ")})`;
  const safeLabel = opts.label.replace(/"/g, "'");
  const nodeDecl =
    opts.category === "data"
      ? `${nodeVar} = DataNode("${nodeVar}", "${safeLabel}", "${opts.kind}", 2, ${tpl.capacityRps}, ${tpl.baseLatencyMs}, ${tpl.hitRate}, ${tpl.costPerUnit})`
      : `${nodeVar} = ServiceNode("${nodeVar}", "${safeLabel}", "${opts.kind}", 2, ${tpl.capacityRps}, ${tpl.baseLatencyMs}, ${tpl.costPerUnit})`;

  const edgeDecl = `${edgeVar} = Edge("${opts.attachFromId}", "${nodeVar}", "${tpl.defaultProtocol}", 0.5, "exp_backoff", true)`;

  return `${nextRootLine}\n${nodeDecl}\n${edgeDecl}`;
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
