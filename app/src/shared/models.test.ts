import { describe, expect, it } from "vitest";
import {
  connectedProviders,
  modelForProviders,
  modelsForProviders,
  presentThought,
  providerForKey,
} from "./models";

describe("agent model catalog", () => {
  it("hides Anthropic models until that API key is connected", () => {
    expect(modelsForProviders({ openai: true, anthropic: false }).map((m) => m.id)).toEqual([
      "gpt-6.1-terra",
      "gpt-6.2-sol",
    ]);
    expect(modelsForProviders({ openai: false, anthropic: false }).map((m) => m.id)).toEqual([
      "gpt-6.1-terra",
      "gpt-6.2-sol",
    ]);
    expect(modelsForProviders({ openai: false, anthropic: true }).map((m) => m.id)).toEqual([
      "claude-fable-5",
      "claude-sonnet-5",
    ]);
    expect(modelsForProviders({ openai: true, anthropic: true }).map((m) => m.provider)).toEqual([
      "openai",
      "openai",
      "anthropic",
      "anthropic",
    ]);
  });

  it("detects the API from the key and ignores a settings key an env key already replaced", () => {
    expect(providerForKey(" sk-ant-api03-abc ")).toBe("anthropic");
    expect(providerForKey("sk-proj-abc")).toBe("openai");
    expect(providerForKey("")).toBeNull();
    expect(
      connectedProviders({
        openaiKey: "sk-proj-abc",
        settingsKey: "sk-ant-api03-abc",
        settingsKeyIgnored: true,
      }),
    ).toEqual({ openai: true, anthropic: false });
    expect(connectedProviders({ settingsKey: "sk-ant-api03-abc" })).toEqual({
      openai: false,
      anthropic: true,
    });
  });

  it("moves a saved model onto an API that is actually connected", () => {
    expect(modelForProviders("gpt-5.5", { openai: true, anthropic: false })).toBe("gpt-6.2-sol");
    expect(modelForProviders("gpt-5.5-mini", { openai: false, anthropic: false })).toBe("gpt-6.1-terra");
    expect(modelForProviders("claude-sonnet-5", { openai: true, anthropic: false })).toBe("gpt-6.2-sol");
    expect(modelForProviders("gpt-6.2-sol", { openai: false, anthropic: true })).toBe("claude-fable-5");
    expect(modelForProviders("claude-sonnet-5", { openai: false, anthropic: true })).toBe("claude-sonnet-5");
    expect(modelForProviders("gpt-4o", { openai: false, anthropic: false })).toBe("gpt-4o");
  });

  it("turns phase lines into readable thought steps", () => {
    expect(presentThought("editing with openai/gpt-6.2-sol")).toBe("Editing with GPT 6.2 Sol");
    expect(presentThought("assembling baseline")).toBe("Assembling baseline");
    expect(presentThought("  the hook   should land early. ")).toBe("The hook should land early.");
  });
});
