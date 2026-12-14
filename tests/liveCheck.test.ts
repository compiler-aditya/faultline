import { describe, expect, it } from "vitest";
import { mergeStatements } from "@openuidev/lang-core";
import {
  isPrivateAddress,
  median,
  parseProbeUrl,
  summariseSamples,
} from "../src/lib/liveCheck";
import { buildLatencyCalibrationPatch } from "../src/lib/openui/patchBuilder";
import { FAULTLINE_PRESETS } from "../src/lib/openui/presets";
import { validateOpenUIProgram } from "../src/lib/openui/guard";
import { extractGraphFromParseResult } from "../src/lib/openui/activeGraph";
import { simulateTopology } from "../src/engine/physics";

describe("Live check URL rules", () => {
  it("accepts public sites and adds https when it is missing", () => {
    const a = parseProbeUrl("example.com/api/health");
    expect(a.ok && a.url.toString()).toBe("https://example.com/api/health");
    expect(parseProbeUrl("http://example.com").ok).toBe(true);
    expect(parseProbeUrl("https://8.8.8.8/").ok).toBe(true);
  });

  it("refuses private, local and odd addresses", () => {
    for (const bad of [
      "",
      "localhost:3000",
      "http://127.0.0.1",
      "http://10.0.0.5/admin",
      "http://192.168.1.1",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/",
      "https://intranet",
      "https://db.internal",
      "https://user:pass@example.com",
      "https://example.com:8080",
      "ftp://example.com",
    ]) {
      expect(parseProbeUrl(bad).ok, bad).toBe(false);
    }
  });

  it("classifies private and public IP addresses", () => {
    for (const ip of ["10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.10", "127.0.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "172.32.0.1", "1.1.1.1", "2606:4700:4700::1111"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it("summarises timings and marks errors as not ok", () => {
    expect(median([300, 100, 200])).toBe(200);
    expect(median([100, 200])).toBe(150);
    expect(median([])).toBeNull();

    const base = { url: "https://example.com/", finalUrl: "https://example.com/", status: 200, server: null, cache: null };
    const good = summariseSamples(base, [120.4, 80.2, 95.7], [200, 200, 200], 0);
    expect(good.ok).toBe(true);
    expect(good.medianMs).toBe(96);
    expect(good.fastestMs).toBe(80);
    expect(good.slowestMs).toBe(120);

    expect(summariseSamples({ ...base, status: 503 }, [50], [503], 0).ok).toBe(false);
    expect(summariseSamples(base, [50], [200], 1).ok).toBe(false);
    expect(summariseSamples({ ...base, status: null }, [], [], 2).medianMs).toBeNull();
  });
});

describe("Matching the model to a live measurement", () => {
  it("scales every part's latency so the model's typical response follows the measurement", () => {
    const base = FAULTLINE_PRESETS[0].program;
    const graphOf = (program: string) =>
      extractGraphFromParseResult(validateOpenUIProgram(program).parseResult, {})!;
    const before = simulateTopology(graphOf(base), { rps: 1000 }).p50Ms;

    const patch = buildLatencyCalibrationPatch(base, 2)!;
    expect(patch).toContain("ServiceNode(");
    expect(patch).toContain("DataNode(");
    // Replica counts bound to $variables must survive the rewrite.
    expect(patch).toContain("$repApi");

    const merged = mergeStatements(base, patch);
    expect(validateOpenUIProgram(merged).errors).toEqual([]);
    const after = simulateTopology(graphOf(merged), { rps: 1000 }).p50Ms;
    expect(after / before).toBeGreaterThan(1.8);
    expect(after / before).toBeLessThan(2.2);
  });

  it("returns nothing when there is nothing to change", () => {
    expect(buildLatencyCalibrationPatch(FAULTLINE_PRESETS[0].program, 1)).toBeNull();
    expect(buildLatencyCalibrationPatch(FAULTLINE_PRESETS[0].program, 0)).toBeNull();
    expect(buildLatencyCalibrationPatch("root = Stack([])", 2)).toBeNull();
  });
});
