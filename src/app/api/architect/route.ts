import OpenAI from "openai";
import { NextRequest } from "next/server";
import { mergeStatements } from "@openuidev/lang-core";
import { stripCodeFences, validateOpenUIProgram } from "@/lib/openui/guard";
import { getFaultlineSystemPrompt } from "@/lib/openui/prompt";

export const runtime = "nodejs";

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();
const promptCache = new Map<string, { program: string; model: string; provider: string; ts: number }>();

const RATE_LIMIT_MAX = 24;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const CACHE_TTL_MS = 30 * 60 * 1000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(ip) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (bucket.timestamps.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(ip, bucket);
    return false;
  }
  bucket.timestamps.push(now);
  rateBuckets.set(ip, bucket);
  return true;
}

interface ProviderTarget {
  name: string;
  baseURL: string;
  apiKey: string;
  model: string;
}

function buildProviderChain(
  preferredProvider: string | undefined,
  byok?: { thesysKey?: string; nebiusKey?: string; openaiKey?: string }
): ProviderTarget[] {
  const targets: ProviderTarget[] = [];
  const thesysKey = byok?.thesysKey?.trim() || process.env.THESYS_API_KEY?.trim();
  const nebiusKey = byok?.nebiusKey?.trim() || process.env.NEBIUS_API_KEY?.trim();
  const openaiKey = byok?.openaiKey?.trim() || process.env.OPENAI_API_KEY?.trim();
  const nebiusModel =
    process.env.NEBIUS_MODEL?.trim() || "deepseek-ai/DeepSeek-V4.1-Flash-1017";

  const addGateway = () => {
    if (!thesysKey) return;
    targets.push({
      name: "OpenUI Gateway",
      baseURL: "https://api.thesys.dev/v1",
      apiKey: thesysKey,
      model: "google/gemini-3.7-flash",
    });
    targets.push({
      name: "OpenUI Gateway (Free)",
      baseURL: "https://api.thesys.dev/v1",
      apiKey: thesysKey,
      model: "google/gemini-3.6-flash-free",
    });
    targets.push({
      name: "OpenUI Gateway (Neon)",
      baseURL: "https://api.thesys.dev/v1",
      apiKey: thesysKey,
      model: "google/gemini-4-neon-free",
    });
  };

  const addNebius = () => {
    if (!nebiusKey) return;
    targets.push({
      name: "Nebius Token Factory",
      baseURL: "https://api.tokenfactory.nebius.com/v1",
      apiKey: nebiusKey,
      model: nebiusModel,
    });
  };

  const addOpenAI = () => {
    if (!openaiKey) return;
    targets.push({
      name: "OpenAI BYOK",
      baseURL: "https://api.openai.com/v1",
      apiKey: openaiKey,
      model: "gpt-4.1-mini",
    });
  };

  if (preferredProvider === "nebius") {
    addNebius();
    addGateway();
    addOpenAI();
  } else {
    addGateway();
    addNebius();
    addOpenAI();
  }

  return targets;
}

async function callModel(
  target: ProviderTarget,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const client = new OpenAI({
    apiKey: target.apiKey,
    baseURL: target.baseURL,
  });

  const completion = await client.chat.completions.create({
    model: target.model,
    temperature: 0.2,
    max_tokens: 2200,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  return completion.choices[0]?.message?.content ?? "";
}

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const body = (await req.json()) as {
      prompt?: string;
      mode?: "create" | "patch";
      currentProgram?: string;
      currentState?: Record<string, unknown>;
      provider?: string;
      byok?: { thesysKey?: string; nebiusKey?: string; openaiKey?: string };
    };

    const prompt = (body.prompt ?? "").trim();
    const mode: "create" | "patch" = body.mode === "patch" ? "patch" : "create";
    const currentProgram = body.currentProgram ?? "";

    if (!prompt) {
      return Response.json({ error: "Prompt is required." }, { status: 400 });
    }

    const hasByok = Boolean(
      body.byok?.thesysKey || body.byok?.nebiusKey || body.byok?.openaiKey
    );
    if (!hasByok && !checkRateLimit(ip)) {
      return Response.json(
        {
          error:
            "Rate limit reached on shared demo key. Add your own free OpenUI or Nebius key in Settings (BYOK) or wait a few minutes.",
        },
        { status: 429 }
      );
    }

    // Check cache for deterministic create prompts
    const cacheKey = `${mode}:${body.provider ?? "auto"}:${prompt.toLowerCase()}`;
    if (mode === "create" && !hasByok) {
      const hit = promptCache.get(cacheKey);
      if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
        return Response.json({
          code: hit.program,
          provider: hit.provider,
          model: hit.model,
          cached: true,
          repaired: false,
        });
      }
    }

    const targets = buildProviderChain(body.provider, body.byok);
    if (targets.length === 0) {
      return Response.json(
        {
          error:
            "No AI API key configured on server. Add THESYS_API_KEY or NEBIUS_API_KEY in .env.local or use the BYOK key modal.",
        },
        { status: 503 }
      );
    }

    const systemPrompt = getFaultlineSystemPrompt(mode);
    const userMessage =
      mode === "patch"
        ? `Current OpenUI Lang program:\n${currentProgram}\n\nCurrent reactive state: ${JSON.stringify(body.currentState ?? {})}\n\nRequested architectural change:\n${prompt}\n\nOutput ONLY the updated/new OpenUI Lang statements to merge via mergeStatements.`
        : `Design a realistic, stress-testable system architecture for:\n${prompt}\n\nOutput ONLY valid OpenUI Lang 1.0 statements starting with root = Topology(...).`;

    let lastError = "All model providers failed.";
    for (const target of targets) {
      try {
        const raw = await callModel(target, systemPrompt, userMessage);
        let code = stripCodeFences(raw);
        let candidateFull =
          mode === "patch" ? mergeStatements(currentProgram, code) : code;
        let check = validateOpenUIProgram(candidateFull);
        let repaired = false;

        // 1 automatic repair attempt if parser/AST guard catches anything
        if (!check.valid) {
          repaired = true;
          const repairPrompt = `Your OpenUI Lang output had validation errors:\n${check.errors.join("\n")}\n\nFix your output and return ONLY valid OpenUI Lang statements without markdown fences.\nPrevious output:\n${code}`;
          const fixedRaw = await callModel(target, systemPrompt, repairPrompt);
          code = stripCodeFences(fixedRaw);
          candidateFull =
            mode === "patch" ? mergeStatements(currentProgram, code) : code;
          check = validateOpenUIProgram(candidateFull);
        }

        if (check.valid) {
          if (mode === "create" && !hasByok) {
            promptCache.set(cacheKey, {
              program: code,
              provider: target.name,
              model: target.model,
              ts: Date.now(),
            });
          }
          return Response.json({
            code,
            provider: target.name,
            model: target.model,
            cached: false,
            repaired,
          });
        }

        lastError = `Validation failed (${target.model}): ${check.errors.join("; ")}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    return Response.json({ error: lastError }, { status: 502 });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Unexpected error" },
      { status: 500 }
    );
  }
}
