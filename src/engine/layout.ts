import { topologicalOrder } from "./physics";
import type { PositionedNode, TopologyGraph } from "./types";

/**
 * Deterministic Sugiyama-inspired layered graph layout.
 * Guarantees strict left-to-right topological ordering (from.col < to.col),
 * clean [0..1] normalized coordinates, and zero node overlaps.
 */
export function layoutTopology(graph: TopologyGraph): PositionedNode[] {
  if (graph.nodes.length === 0) return [];

  const { order, safeEdges } = topologicalOrder(graph.nodes, graph.edges);
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));

  // Longest-path depth from ingress guarantees every edge flows strictly left-to-right
  const depth = new Map<string, number>();
  for (const id of order) {
    depth.set(id, 0);
  }
  for (const id of order) {
    const d = depth.get(id) ?? 0;
    for (const e of safeEdges) {
      if (e.from === id) {
        depth.set(e.to, Math.max(depth.get(e.to) ?? 0, d + 1));
      }
    }
  }

  const usedCols = Array.from(new Set(depth.values())).sort((a, b) => a - b);
  const colIndex = new Map(usedCols.map((c, i) => [c, i]));
  const totalCols = Math.max(1, usedCols.length);

  const buckets = new Map<number, string[]>();
  for (const id of order) {
    const c = colIndex.get(depth.get(id) ?? 0) ?? 0;
    if (!buckets.has(c)) buckets.set(c, []);
    buckets.get(c)!.push(id);
  }

  // Sort rows within each column by average parent y-position to minimize edge crossings
  const rowPos = new Map<string, number>();
  const sortedCols = Array.from(buckets.keys()).sort((a, b) => a - b);
  for (const col of sortedCols) {
    const ids = buckets.get(col)!;
    if (col > 0) {
      ids.sort((a, b) => {
        const parentsA = safeEdges.filter((e) => e.to === a).map((e) => rowPos.get(e.from) ?? 0.5);
        const parentsB = safeEdges.filter((e) => e.to === b).map((e) => rowPos.get(e.from) ?? 0.5);
        const avgA = parentsA.length ? parentsA.reduce((s, v) => s + v, 0) / parentsA.length : 0.5;
        const avgB = parentsB.length ? parentsB.reduce((s, v) => s + v, 0) / parentsB.length : 0.5;
        return avgA - avgB;
      });
    }
    ids.forEach((id, idx) => {
      rowPos.set(id, (idx + 0.5) / ids.length);
    });
  }

  const positioned: PositionedNode[] = [];
  for (const col of sortedCols) {
    const ids = buckets.get(col)!;
    const count = ids.length;
    ids.forEach((id, rowIdx) => {
      const node = nodeMap.get(id)!;
      const x = totalCols === 1 ? 0.5 : col / (totalCols - 1);
      const y = count === 1 ? 0.5 : (rowIdx + 0.5) / count;
      positioned.push({
        node,
        col,
        row: rowIdx,
        x,
        y,
      });
    });
  }

  return positioned;
}
