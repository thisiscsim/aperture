// Pull user-visible sentences out of a growing reasoning buffer. The generator
// prints each one as `THOUGHT …` so the editor can show a chain of thought
// while the model is still writing the cut.

const SENTENCE = /^([\s\S]{40,}?(?<!\d)[.!?])(?:\s+|$)/;

function flatten(buffer) {
  return String(buffer ?? "")
    .replace(/\s+/g, " ")
    .replace(/^\s+/, "");
}

/**
 * @param {string} buffer
 * @param {{ force?: boolean }} [opts]
 * @returns {{ line: string | null, rest: string }}
 */
export function pullThought(buffer, { force = false } = {}) {
  const flat = flatten(buffer);
  if (!flat) return { line: null, rest: "" };

  const sentence = flat.match(SENTENCE);
  if (sentence) {
    return { line: sentence[1].trim(), rest: flat.slice(sentence[0].length).replace(/^\s+/, "") };
  }

  const ready = force ? flat.length >= 24 : flat.length >= 120;
  if (!ready) return { line: null, rest: flat };

  const limit = Math.min(flat.length, 180);
  let cut = flat.slice(0, limit);
  if (cut.length < flat.length) {
    const word = cut.replace(/\s+\S*$/, "");
    if (word.length >= 24) cut = word;
  }
  return { line: cut.trim(), rest: flat.slice(cut.length).replace(/^\s+/, "") };
}
