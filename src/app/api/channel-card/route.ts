import { NextRequest } from "next/server";
import { createEngine } from "@openuidev/channels";
import { slackChannel } from "@openuidev/channels/slack";
import { discordChannel } from "@openuidev/channels/discord";
import { buildChannelIncidentProgram } from "@/engine/compilers";
import type { TopologyGraph } from "@/engine/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      graph?: TopologyGraph;
      rps?: number;
      replicaOverrides?: Record<string, number>;
    };

    if (!body.graph || !Array.isArray(body.graph.nodes)) {
      return Response.json({ error: "Valid graph payload is required." }, { status: 400 });
    }

    const program = buildChannelIncidentProgram(
      body.graph,
      typeof body.rps === "number" ? body.rps : 10000,
      body.replicaOverrides ?? {}
    );

    const slackEngine = createEngine(slackChannel, { quiet: true });
    const discordEngine = createEngine(discordChannel, { quiet: true });

    const [slackRendered, discordRendered] = await Promise.all([
      slackEngine.renderState(program, {}),
      discordEngine.renderState(program, {}),
    ]);

    return Response.json({
      program,
      slack: {
        blocks: slackRendered.output,
        text: slackRendered.text,
      },
      discord: {
        message: discordRendered.output,
        text: discordRendered.text,
      },
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to compile channel cards" },
      { status: 500 }
    );
  }
}
