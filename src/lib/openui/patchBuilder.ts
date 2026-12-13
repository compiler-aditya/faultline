import type { EdgeProtocol, NodeKind } from "@/engine/types";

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
