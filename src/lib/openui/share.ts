import { buildMessage, parseMessage } from "@openuidev/lang-core";
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";

export interface SharedSnapshot {
  program: string;
  state: Record<string, unknown>;
}

/**
 * Packs OpenUI Lang 1.0 program + live $state using OpenUI's Message Protocol
 * (buildMessage / parseMessage) and compresses it into a stateless #arch= URL hash.
 */
export function encodeShareHash(
  program: string,
  state: Record<string, unknown> = {}
): string {
  const stored = buildMessage({
    content: program,
    context: { state },
    attributes: { library: "faultline@1.0.0" },
    end: true,
  });
  return `arch=${compressToEncodedURIComponent(stored)}`;
}

export function decodeShareHash(hash: string): SharedSnapshot | null {
  try {
    const clean = hash.startsWith("#") ? hash.slice(1) : hash;
    if (!clean.startsWith("arch=")) return null;
    const encoded = clean.slice(5);
    const raw = decompressFromEncodedURIComponent(encoded);
    if (!raw) return null;

    const parsed = parseMessage(raw);
    if (!parsed.content?.trim()) return null;

    const ctx = parsed.context as { state?: Record<string, unknown> } | null;
    return {
      program: parsed.content.trim(),
      state: ctx?.state && typeof ctx.state === "object" ? ctx.state : {},
    };
  } catch {
    return null;
  }
}
