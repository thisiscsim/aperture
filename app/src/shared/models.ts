/** Agent model catalog. The settings picker shows only the families whose API key is connected. */

export type AgentProvider = "openai" | "anthropic";

export interface AgentModelOption {
  id: string;
  label: string;
  provider: AgentProvider;
}

export const AGENT_MODELS: readonly AgentModelOption[] = [
  { id: "gpt-6.1-terra", label: "GPT 6.1 Terra", provider: "openai" },
  { id: "gpt-6.2-sol", label: "GPT 6.2 Sol", provider: "openai" },
  { id: "claude-fable-5", label: "Claude Fable 5", provider: "anthropic" },
  { id: "claude-sonnet-5", label: "Claude Sonnet 5", provider: "anthropic" },
];

export const DEFAULT_AGENT_MODEL = "gpt-6.2-sol";

/** Retired ids saved by older builds, mapped onto the current catalog. */
const RETIRED_MODELS: Record<string, string> = {
  "gpt-5.5": "gpt-6.2-sol",
  "gpt-5.5-mini": "gpt-6.1-terra",
};

export interface ConnectedProviders {
  openai: boolean;
  anthropic: boolean;
}

export function canonicalModel(id: string | undefined | null): string {
  if (!id) return DEFAULT_AGENT_MODEL;
  return RETIRED_MODELS[id] ?? id;
}

export function providerForModel(id: string): AgentProvider {
  return id.startsWith("claude") ? "anthropic" : "openai";
}

/**
 * Which API a key belongs to. Anthropic keys are `sk-ant-…`; every other
 * non-empty key is treated as OpenAI (including `sk-proj-…`).
 */
export function providerForKey(key: string | undefined | null): AgentProvider | null {
  const trimmed = key?.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("sk-ant-") ? "anthropic" : "openai";
}

export function connectedProviders(input: {
  openaiKey?: string | null;
  anthropicKey?: string | null;
  genericKey?: string | null;
  settingsKey?: string | null;
  /** When an env key already won, the settings key is stored but not used. */
  settingsKeyIgnored?: boolean;
}): ConnectedProviders {
  const providers: ConnectedProviders = { openai: false, anthropic: false };
  if (input.openaiKey?.trim()) providers.openai = true;
  if (input.anthropicKey?.trim()) providers.anthropic = true;
  const generic = providerForKey(input.genericKey);
  if (generic) providers[generic] = true;
  if (!input.settingsKeyIgnored) {
    const settings = providerForKey(input.settingsKey);
    if (settings) providers[settings] = true;
  }
  return providers;
}

/**
 * Models the picker may offer. With no key yet, OpenAI stays visible so a
 * model can be chosen before connecting. Anthropic appears only once that
 * API key is actually connected.
 */
export function modelsForProviders(connected: ConnectedProviders): AgentModelOption[] {
  const showOpenAI = connected.openai || !connected.anthropic;
  return AGENT_MODELS.filter((model) => (model.provider === "openai" ? showOpenAI : connected.anthropic));
}

/** Keep the current id when that API's models are offered; otherwise fall back to one that is. */
export function modelForProviders(current: string | undefined | null, connected: ConnectedProviders): string {
  const id = canonicalModel(current);
  const options = modelsForProviders(connected);
  if (options.some((model) => model.id === id)) return id;
  const provider = providerForModel(id);
  const providerVisible =
    provider === "openai" ? options.some((model) => model.provider === "openai") : connected.anthropic;
  if (providerVisible) return id;
  return (
    options.find((model) => model.id === DEFAULT_AGENT_MODEL)?.id ?? options[0]?.id ?? DEFAULT_AGENT_MODEL
  );
}

export function modelLabelFor(id: string): string {
  return AGENT_MODELS.find((model) => model.id === id)?.label ?? id;
}

/** Turn a PHASE / THOUGHT line into a short sentence for the chain of thought. */
export function presentThought(raw: string): string {
  let text = raw.replace(/\s+/g, " ").trim();
  if (!text) return "";
  text = text.replace(/\b(?:openai|anthropic)\/([a-z0-9][a-z0-9._-]*)/gi, (_match, id: string) => {
    return modelLabelFor(id.toLowerCase());
  });
  if (/[a-z]/.test(text[0] ?? "")) text = text[0].toUpperCase() + text.slice(1);
  return text.slice(0, 240);
}
