import { layoutTopology } from "./layout";
import type { GauntletReport, TopologyGraph } from "./types";

/**
 * Generates a crisp 1200x630 PNG scorecard on an offscreen HTML5 Canvas,
 * engineered for viral X / LinkedIn sharing.
 */
export function renderScorecardPng(
  graph: TopologyGraph,
  report: GauntletReport
): string {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // Background
  ctx.fillStyle = "#0B0D10";
  ctx.fillRect(0, 0, 1200, 630);

  // Subtle technical grid
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  ctx.lineWidth = 1;
  for (let x = 0; x < 1200; x += 30) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 630);
    ctx.stroke();
  }
  for (let y = 0; y < 630; y += 30) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1200, y);
    ctx.stroke();
  }

  // Outer bezel
  ctx.strokeStyle = "#262C36";
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 1152, 582);

  // Header strip
  ctx.fillStyle = "#FF5A1F";
  ctx.fillRect(48, 52, 12, 32);

  ctx.fillStyle = "#F4F6F8";
  ctx.font = "bold 28px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("FAULTLINE // CHAOS SCORECARD", 74, 77);

  ctx.fillStyle = "#8C96A6";
  ctx.font = "16px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("OPENUI LANG 1.0 · BURN THE CHAT BUILDATHON", 74, 104);

  // Architecture title
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 36px system-ui, -apple-system, sans-serif";
  ctx.fillText(graph.title.slice(0, 36), 48, 162);
  ctx.fillStyle = "#9BA5B4";
  ctx.font = "18px system-ui, -apple-system, sans-serif";
  ctx.fillText(graph.subtitle.slice(0, 68), 48, 192);

  // Grade badge on right
  const gradeColor =
    report.grade.startsWith("A")
      ? "#10B981"
      : report.grade === "B"
        ? "#F59E0B"
        : "#EF4444";

  ctx.fillStyle = "#13171D";
  ctx.strokeStyle = gradeColor;
  ctx.lineWidth = 3;
  ctx.fillRect(930, 52, 210, 152);
  ctx.strokeRect(930, 52, 210, 152);

  ctx.fillStyle = "#8C96A6";
  ctx.font = "bold 14px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("SURVIVAL GRADE", 965, 82);

  ctx.fillStyle = gradeColor;
  ctx.font = "bold 84px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(report.grade, report.grade.length > 1 ? 975 : 1005, 166);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "14px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`${report.score}/100 RESILIENCE`, 968, 192);

  // KPI strip
  const kpis = [
    { label: "MAX SAFE RPS", val: `${report.maxSafeRps.toLocaleString()}/s`, color: "#10B981" },
    { label: "WORST P99", val: `${report.worstP99Ms.toLocaleString()} ms`, color: report.worstP99Ms > 1000 ? "#EF4444" : "#F59E0B" },
    { label: "WORST 5XX", val: `${report.worstErrorRatePct}%`, color: report.worstErrorRatePct > 5 ? "#EF4444" : "#10B981" },
    { label: "MONTHLY BURN", val: `$${Math.round(report.monthlyCostUsd).toLocaleString()}/mo`, color: "#E2E8F0" },
  ];

  kpis.forEach((k, idx) => {
    const bx = 48 + idx * 276;
    const by = 224;
    ctx.fillStyle = "#12161C";
    ctx.strokeStyle = "#222833";
    ctx.lineWidth = 1.5;
    ctx.fillRect(bx, by, 260, 88);
    ctx.strokeRect(bx, by, 260, 88);

    ctx.fillStyle = "#8C96A6";
    ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(k.label, bx + 18, by + 28);

    ctx.fillStyle = k.color;
    ctx.font = "bold 28px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(k.val, bx + 18, by + 68);
  });

  // Left: 5-Stage Chaos Gauntlet results
  ctx.fillStyle = "#12161C";
  ctx.strokeStyle = "#222833";
  ctx.fillRect(48, 336, 620, 238);
  ctx.strokeRect(48, 336, 620, 238);

  ctx.fillStyle = "#F4F6F8";
  ctx.font = "bold 15px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("WHAT-IF STRESS TEST", 68, 366);

  report.stages.forEach((st, i) => {
    const sy = 388 + i * 36;
    const badgeColor =
      st.outcome === "PASS"
        ? "#10B981"
        : st.outcome === "WARN"
          ? "#F59E0B"
          : st.outcome === "SKIP"
            ? "#64748B"
            : "#EF4444";

    ctx.fillStyle = badgeColor;
    ctx.fillRect(68, sy, 56, 24);
    ctx.fillStyle = "#0B0D10";
    ctx.font = "bold 12px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(st.outcome, 79, sy + 16);

    ctx.fillStyle = "#E2E8F0";
    ctx.font = "15px system-ui, -apple-system, sans-serif";
    ctx.fillText(st.name, 138, sy + 17);

    ctx.fillStyle = "#94A3B8";
    ctx.font = "13px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(`${Math.round(st.p99Ms)}ms · ${st.errorRatePct}% err`, 460, sy + 17);
  });

  // Right: Mini Topology Map
  ctx.fillStyle = "#12161C";
  ctx.strokeStyle = "#222833";
  ctx.fillRect(688, 336, 452, 238);
  ctx.strokeRect(688, 336, 452, 238);

  ctx.fillStyle = "#F4F6F8";
  ctx.font = "bold 15px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`TOPOLOGY (${graph.nodes.length} NODES · ${graph.edges.length} EDGES)`, 708, 366);

  const positioned = layoutTopology(graph);
  const posMap = new Map(positioned.map((p) => [p.node.id, p]));
  const mapX = (nx: number) => 732 + nx * 364;
  const mapY = (ny: number) => 402 + ny * 140;

  ctx.strokeStyle = "#3B4758";
  ctx.lineWidth = 2;
  for (const e of graph.edges) {
    const a = posMap.get(e.from);
    const b = posMap.get(e.to);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(mapX(a.x), mapY(a.y));
    ctx.lineTo(mapX(b.x), mapY(b.y));
    ctx.stroke();
  }

  for (const p of positioned) {
    const px = mapX(p.x);
    const py = mapY(p.y);
    ctx.fillStyle = "#1A2029";
    ctx.strokeStyle = p.node.category === "data" ? "#38BDF8" : "#FF5A1F";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#CBD5E1";
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(p.node.id.slice(0, 8), px - 22, py + 26);
  }

  // Footer
  ctx.fillStyle = "#64748B";
  ctx.font = "13px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("DESIGN IT. BREAK IT. PATCH IT LIVE. · BUILT WITH OPENUI LANG 1.0", 48, 594);

  return canvas.toDataURL("image/png");
}
