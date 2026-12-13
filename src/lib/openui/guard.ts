import type { ParseResult } from "@openuidev/lang-core";
import { extractGraphFromParseResult } from "./activeGraph";
import { createSpecParser } from "./spec";

export interface GuardResult {
  valid: boolean;
  errors: string[];
  parseResult: ParseResult | null;
}

export function validateOpenUIProgram(program: string): GuardResult {
  const trimmed = program.trim();
  if (!trimmed) {
    return { valid: false, errors: ["Empty OpenUI Lang program."], parseResult: null };
  }

  try {
    const parser = createSpecParser();
    const res = parser.parse(trimmed);
    const errors: string[] = [];

    for (const err of res.meta.errors ?? []) {
      if (err.severity === "warning") continue;
      errors.push(`${err.code} (${err.statementId ?? err.component}): ${err.message}`);
    }

    if (!res.root) {
      errors.push("Missing root = Topology(...) entry statement.");
    } else if (res.root.typeName !== "Topology") {
      errors.push(`Root component must be Topology, found ${res.root.typeName}.`);
    } else {
      const p = res.root.props ?? {};
      const rawNodes = Array.isArray(p.nodes) ? p.nodes : [];
      const rawEdges = Array.isArray(p.edges) ? p.edges : [];
      for (const item of rawNodes) {
        const tn = (item as { typeName?: string })?.typeName;
        if (tn && tn !== "ServiceNode" && tn !== "DataNode") {
          errors.push(`Topology arg 3 (nodes) must contain ONLY ServiceNode/DataNode, found ${tn}.`);
        }
      }
      for (const item of rawEdges) {
        const tn = (item as { typeName?: string })?.typeName;
        if (tn && tn !== "Edge") {
          errors.push(`Topology arg 4 (edges) must contain ONLY Edge statements, found ${tn}. Put DataNode items inside arg 3 (nodes)!`);
        }
      }

      const graph = extractGraphFromParseResult(res);
      if (!graph || graph.nodes.length < 2) {
        errors.push("Topology must define at least 2 valid ServiceNode/DataNode items in arg 3.");
      } else if (graph.edges.length < 1) {
        errors.push("Topology must define at least 1 valid Edge(...) item in arg 4 connecting the nodes.");
      } else {
        const nodeIds = new Set(graph.nodes.map((n) => n.id));
        if (nodeIds.size !== graph.nodes.length) {
          errors.push("Duplicate node IDs detected in Topology.");
        }
        for (const edge of graph.edges) {
          if (!nodeIds.has(edge.from)) {
            errors.push(`Edge references unknown 'from' node id: "${edge.from}".`);
          }
          if (!nodeIds.has(edge.to)) {
            errors.push(`Edge references unknown 'to' node id: "${edge.to}".`);
          }
          if (edge.from === edge.to) {
            errors.push(`Self-loop edge detected on node "${edge.from}".`);
          }
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      parseResult: res,
    };
  } catch (e) {
    return {
      valid: false,
      errors: [e instanceof Error ? e.message : String(e)],
      parseResult: null,
    };
  }
}

export interface DiffLine {
  kind: "added" | "removed" | "unchanged";
  text: string;
}

/** Simple line-level statement diff for the OpenUI Inspector drawer. */
export function computeLineDiff(prev: string, next: string): DiffLine[] {
  const prevLines = prev.split("\n").map((l) => l.trimEnd());
  const nextLines = next.split("\n").map((l) => l.trimEnd());
  const prevSet = new Set(prevLines);
  const nextSet = new Set(nextLines);

  const out: DiffLine[] = [];
  for (const line of prevLines) {
    if (line && !nextSet.has(line)) {
      out.push({ kind: "removed", text: line });
    }
  }
  for (const line of nextLines) {
    if (!line) continue;
    out.push({
      kind: prevSet.has(line) ? "unchanged" : "added",
      text: line,
    });
  }
  return out;
}

/** Extract raw openui-lang lines if the LLM wrapped output in markdown code fences. */
export function stripCodeFences(raw: string): string {
  const text = raw.trim();
  const match = text.match(/```(?:openui-lang|openui|text)?\s*\n([\s\S]*?)```/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return text.replace(/^```(?:openui-lang|openui|text)?\s*/i, "").replace(/```\s*$/, "").trim();
}
