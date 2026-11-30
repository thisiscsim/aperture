import { describe, expect, it } from "vitest";
import { pullThought } from "./llm-thoughts.mjs";

describe("pullThought", () => {
  it("holds a short buffer until a sentence or a long stretch arrives", () => {
    const held = pullThought("Looking at the clips");
    expect(held.line).toBeNull();
    expect(held.rest).toBe("Looking at the clips");
  });

  it("emits a sentence as soon as it ends", () => {
    const text = "The opening frame should be the widest shot of the coast. Then tighten the middle.";
    const first = pullThought(text);
    expect(first.line).toBe("The opening frame should be the widest shot of the coast.");
    expect(first.rest).toBe("Then tighten the middle.");
  });

  it("does not split on a decimal point", () => {
    const text = "Hold the hook for about 1.5 seconds so the title can land before the first cut.";
    const next = pullThought(text);
    expect(next.line).toBe("Hold the hook for about 1.5 seconds so the title can land before the first cut.");
    expect(next.rest).toBe("");
  });

  it("cuts a long stretch on a word boundary", () => {
    const words = Array.from({ length: 40 }, () => "pacing").join(" ");
    const next = pullThought(words);
    expect(next.line).toBeTruthy();
    expect(next.line.length).toBeLessThanOrEqual(180);
    expect(next.line.endsWith("pacing")).toBe(true);
    expect(next.rest.length).toBeGreaterThan(0);
  });

  it("flushes a medium tail when the stream ends", () => {
    const next = pullThought("Reordering the clips around the hook", { force: true });
    expect(next.line).toBe("Reordering the clips around the hook");
    expect(next.rest).toBe("");
  });
});
