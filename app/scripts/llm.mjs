// Provider-agnostic LLM resolver. Default is GPT-6.2 Sol via OpenAI; the escape
// hatch lets you point at Anthropic or ANY OpenAI-compatible endpoint
// (self-hosted Gemma via Ollama/vLLM, an enterprise gateway, Azure, etc.)
// purely through environment variables — no code change to rotate models.
//
//   APERTURE_LLM_PROVIDER   openai | anthropic | openai-compatible   (default: openai)
//   APERTURE_LLM_MODEL      model id                                  (default: gpt-6.2-sol)
//   APERTURE_LLM_BASE_URL   override base URL (gateways / local)       (optional)
//   APERTURE_LLM_API_KEY    generic key; falls back to OPENAI_API_KEY / ANTHROPIC_API_KEY
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { streamText } from "ai";
import { pullThought } from "./llm-thoughts.mjs";

export const DEFAULT_MODEL = "gpt-6.2-sol";

export function llmConfig() {
  const provider = (process.env.APERTURE_LLM_PROVIDER || "openai").toLowerCase();
  const model = process.env.APERTURE_LLM_MODEL || DEFAULT_MODEL;
  const baseURL = process.env.APERTURE_LLM_BASE_URL || undefined;
  // Only accept the generic key or the one matching this provider. The old
  // cross-provider fallback would send, e.g., an Anthropic key to api.openai.com
  // (a credential leak + a confusing 401).
  const providerKey =
    provider === "anthropic"
      ? process.env.ANTHROPIC_API_KEY
      : provider === "openai"
        ? process.env.OPENAI_API_KEY
        : undefined; // openai-compatible: only the generic key
  const apiKey = process.env.APERTURE_LLM_API_KEY || providerKey;
  return { provider, model, baseURL, apiKey };
}

/** True when generation can run. Local/compatible endpoints may need only a baseURL. */
export function isLlmConfigured() {
  const { provider, apiKey, baseURL } = llmConfig();
  if (provider === "openai-compatible") return Boolean(baseURL || apiKey);
  return Boolean(apiKey);
}

/** Reasoning effort for OpenAI reasoning models (Settings → Agent Preferences). */
export function reasoningEffort() {
  const v = (process.env.APERTURE_REASONING_EFFORT || "low").toLowerCase();
  return ["low", "medium", "high"].includes(v) ? v : "low";
}

export function resolveModel() {
  const { provider, model, baseURL, apiKey } = llmConfig();
  switch (provider) {
    case "anthropic":
      return createAnthropic({ apiKey, baseURL })(model);
    case "openai-compatible":
      return createOpenAICompatible({ name: "aperture-llm", apiKey: apiKey ?? "", baseURL })(model);
    case "openai":
    default:
      return createOpenAI({ apiKey, baseURL })(model);
  }
}

let lastThought = "";

function emitThought(line, { always = false } = {}) {
  const clean = String(line)
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || clean === lastThought) return;
  if (clean.startsWith("{") || clean.startsWith("[")) return;
  // Let the current sentence grow, but don't print every token.
  const extending = lastThought && clean.startsWith(lastThought);
  if (!always && extending && clean.length < lastThought.length + 20) return;
  const shown = clean.slice(0, 240);
  console.log(`THOUGHT ${shown}`);
  lastThought = shown;
}

/**
 * Stream a completion and print reasoning summaries as `THOUGHT` lines so the
 * editor can show the chain of thought while the cut is still being written.
 * Returns the model's text output (the JSON the caller validates).
 */
export async function generateWithThoughts({ model, prompt, maxOutputTokens }) {
  const effort = reasoningEffort();
  const result = streamText({
    model,
    prompt,
    maxOutputTokens,
    providerOptions: {
      openai: { reasoningEffort: effort, reasoningSummary: "auto" },
      anthropic: { thinking: { type: "adaptive", display: "summarized" } },
    },
  });

  let buf = "";
  lastThought = "";
  const drain = (force) => {
    for (let guard = 0; guard < 20; guard++) {
      const next = pullThought(buf, { force });
      if (!next.line || next.rest === buf) {
        buf = next.rest;
        break;
      }
      emitThought(next.line, { always: true });
      buf = next.rest;
    }
    const partial = buf.trim();
    if (partial.length >= 24) emitThought(partial);
  };

  for await (const part of result.fullStream) {
    if (part.type === "reasoning-delta" && typeof part.text === "string") {
      buf += part.text;
      drain(false);
    }
  }
  drain(true);
  return result.text;
}
