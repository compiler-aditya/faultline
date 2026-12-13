import { describe, expect, it } from "vitest";
import { mergeStatements } from "@openuidev/lang-core";
import { FAULTLINE_PRESETS } from "../src/lib/openui/presets";
import { validateOpenUIProgram } from "../src/lib/openui/guard";
import { encodeShareHash, decodeShareHash } from "../src/lib/openui/share";
import { getFaultlineSystemPrompt } from "../src/lib/openui/prompt";
import { buildAddNodePatch } from "../src/lib/openui/patchBuilder";

describe("OpenUI Lang 1.0 Presets & Guard", () => {
  it("parses all 6 presets and their mergeStatements Harden patches with 0 errors", () => {
    for (const preset of FAULTLINE_PRESETS) {
      const baseCheck = validateOpenUIProgram(preset.program);
      expect(baseCheck.errors, `Base errors for ${preset.id}`).toEqual([]);
      expect(baseCheck.valid).toBe(true);

      const merged = mergeStatements(preset.program, preset.hardenPatch);
      const patchCheck = validateOpenUIProgram(merged);
      expect(patchCheck.errors, `Patched errors for ${preset.id}`).toEqual([]);
      expect(patchCheck.valid).toBe(true);
      // Verify $variables survived mergeStatements
      expect(merged).toContain("$rps =");
    }
  });

  it("rejects edges pointing to nonexistent nodes or self-loops", () => {
    const broken = `root = Topology("Bad", "Broken edges", [a, b], [e1], [], [])
a = ServiceNode("a", "A", "api", 1, 5000, 10, 100)
b = DataNode("b", "B", "postgres", 1, 5000, 10, 0, 200)
e1 = Edge("a", "missing", "http", 1.0, "none", false)`;
    const check = validateOpenUIProgram(broken);
    expect(check.valid).toBe(false);
    expect(check.errors.some((e) => e.includes("missing"))).toBe(true);
  });

  it("round-trips #arch= share URL via buildMessage / parseMessage", () => {
    const p = FAULTLINE_PRESETS[0];
    const hash = encodeShareHash(p.program, { $rps: 42000, $killDb: true });
    expect(hash.startsWith("arch=")).toBe(true);
    const decoded = decodeShareHash("#" + hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.program).toBe(p.program);
    expect(decoded?.state).toEqual({ $rps: 42000, $killDb: true });
  });

  it("generates backend system prompts for create and editMode patch", () => {
    const createPrompt = getFaultlineSystemPrompt("create");
    const patchPrompt = getFaultlineSystemPrompt("patch");
    expect(createPrompt).toContain("Topology");
    expect(createPrompt).toContain("@P99Latency");
    expect(patchPrompt).toContain("EDIT MODE ACTIVE");
  });

  it("adds a new node and edge deterministically via buildAddNodePatch + mergeStatements", () => {
    const base = FAULTLINE_PRESETS[0].program;
    const patch = buildAddNodePatch(base, {
      kind: "redis",
      label: "Redis Cache",
      category: "data",
      attachFromId: "api",
    });
    expect(patch).not.toBeNull();
    const merged = mergeStatements(base, patch!);
    const check = validateOpenUIProgram(merged);
    expect(check.errors).toEqual([]);
    expect(check.valid).toBe(true);
    expect(merged).toContain('"Redis Cache"');
  });
});
