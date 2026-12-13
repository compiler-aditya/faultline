import { describe, expect, it } from "vitest";
import { createEngine } from "@openuidev/channels";
import { slackChannel } from "@openuidev/channels/slack";
import { discordChannel } from "@openuidev/channels/discord";
import {
  buildChannelIncidentProgram,
  compileToAdr,
  compileToDockerCompose,
  compileToTerraform,
} from "../src/engine/compilers";
import { extractGraphFromParseResult } from "../src/lib/openui/activeGraph";
import { validateOpenUIProgram } from "../src/lib/openui/guard";
import { FAULTLINE_PRESETS } from "../src/lib/openui/presets";

describe("Deterministic IaC & @openuidev/channels Compilers", () => {
  it("compiles preset AST into Terraform HCL, Docker Compose, and ADR", () => {
    const parsed = validateOpenUIProgram(FAULTLINE_PRESETS[0].program);
    const graph = extractGraphFromParseResult(parsed.parseResult)!;
    expect(graph.nodes.length).toBeGreaterThanOrEqual(4);

    const tf = compileToTerraform(graph);
    expect(tf).toContain('resource "aws_rds_cluster"');
    expect(tf).toContain('resource "aws_ecs_service"');

    const compose = compileToDockerCompose(graph);
    expect(compose).toContain("services:");
    expect(compose).toContain("postgres:16-alpine");

    const adr = compileToAdr(graph, 20000);
    expect(adr).toContain("# ADR: Ticketmaster On-Sale");
    expect(adr).toContain("99.99% SLA Error Budget");
  });

  it("compiles live incident OpenUI Lang into Slack Block Kit and Discord Components V2", async () => {
    const parsed = validateOpenUIProgram(FAULTLINE_PRESETS[1].program);
    const graph = extractGraphFromParseResult(parsed.parseResult)!;
    const channelProgram = buildChannelIncidentProgram(graph, 22000);

    const slackOut = await createEngine(slackChannel, { quiet: true }).renderState(
      channelProgram,
      {}
    );
    expect(Array.isArray(slackOut.output)).toBe(true);
    expect(slackOut.output.length).toBeGreaterThan(2);

    const discordOut = await createEngine(discordChannel, { quiet: true }).renderState(
      channelProgram,
      {}
    );
    expect(discordOut.output).toHaveProperty("components");
    expect(discordOut.output.components.length).toBeGreaterThan(0);
  });
});
