import type { Session, SessionAttachment, SessionItem, SessionSettings } from "@reel/edl";
import type { RunArgs } from "../../../preload";
import { presentThought } from "../../../shared/models";
import type { ComposerSettings } from "./composer";

/**
 * Pure helpers for the Create tab's session log (projects/<slug>/session.json).
 * All functions return new Session objects — the store persists the result
 * through the session:save IPC and re-renders from it.
 */

export function emptySession(): Session {
  return { version: 1, turns: [] };
}

export function toSessionSettings(s: ComposerSettings): SessionSettings {
  return {
    mode: s.mode,
    effort: s.effort,
    fastMode: s.fastMode,
    aspect: s.aspect,
    durationSec: s.durationSec,
    referenceMode: s.referenceMode,
  };
}

/** Map composer settings (+ per-run extras) onto the IPC run-args payload. */
export function buildRunArgs(
  settings: ComposerSettings,
  opts: { notes?: string; adjust?: boolean } = {},
): RunArgs {
  return {
    notes: opts.notes?.trim() ? opts.notes.trim() : undefined,
    durationSec: settings.durationSec,
    effort: settings.effort,
    fastMode: settings.fastMode,
    referenceMode: settings.referenceMode,
    adjust: opts.adjust === true ? true : undefined,
  };
}

export function appendUserTurn(
  session: Session,
  input: { text: string; settings: SessionSettings; attachments?: SessionAttachment[] },
): Session {
  return {
    ...session,
    turns: [
      ...session.turns,
      {
        role: "user",
        at: new Date().toISOString(),
        text: input.text,
        settings: input.settings,
        attachments: input.attachments ?? [],
      },
    ],
  };
}

export function appendAssistantTurn(session: Session, agent: "generation" | "critique"): Session {
  return {
    ...session,
    turns: [
      ...session.turns,
      { role: "assistant", at: new Date().toISOString(), agent, items: [], pending: true },
    ],
  };
}

/** Append an item to the trailing assistant turn (no-op if the log doesn't end on one). */
export function appendAssistantItem(session: Session, item: SessionItem): Session {
  const last = session.turns[session.turns.length - 1];
  if (!last || last.role !== "assistant") return session;
  return {
    ...session,
    turns: [...session.turns.slice(0, -1), { ...last, items: [...last.items, item] }],
  };
}

const MAX_THOUGHTS = 16;

/**
 * Append a chain-of-thought step to the trailing assistant turn. A longer
 * version of the current step replaces it (the line grows while the model is
 * still on that thought). Duplicates are ignored, and the oldest steps fall
 * off past the cap so a long stream can't crowd out the finished cut.
 */
export function appendThought(session: Session, label: string): Session {
  const text = presentThought(label).slice(0, 500);
  if (!text) return session;
  const last = session.turns[session.turns.length - 1];
  if (!last || last.role !== "assistant") return session;
  const items = [...last.items];
  const tail = items[items.length - 1];
  if (tail?.type === "status" && tail.icon === "thinking") {
    if (tail.label === text || text.startsWith(tail.label)) {
      if (tail.label === text) return session;
      items[items.length - 1] = { ...tail, label: text };
      return { ...session, turns: [...session.turns.slice(0, -1), { ...last, items }] };
    }
  }
  items.push({ type: "status", icon: "thinking", label: text });
  const thinkingAt = items.flatMap((item, index) =>
    item.type === "status" && item.icon === "thinking" ? [index] : [],
  );
  const drop = new Set(thinkingAt.slice(0, Math.max(0, thinkingAt.length - MAX_THOUGHTS)));
  const capped = drop.size > 0 ? items.filter((_, index) => !drop.has(index)) : items;
  return {
    ...session,
    turns: [...session.turns.slice(0, -1), { ...last, items: capped }],
  };
}

export type TurnBlock =
  { kind: "thoughts"; lines: string[]; start: number } | { kind: "item"; item: SessionItem; index: number };

/** Group consecutive thinking statuses into one chain; everything else stays in order. */
export function groupTurnItems(items: SessionItem[]): TurnBlock[] {
  const blocks: TurnBlock[] = [];
  items.forEach((item, index) => {
    if (item.type === "status" && item.icon === "thinking") {
      const prev = blocks[blocks.length - 1];
      if (prev?.kind === "thoughts")
        blocks[blocks.length - 1] = { ...prev, lines: [...prev.lines, item.label] };
      else blocks.push({ kind: "thoughts", lines: [item.label], start: index });
      return;
    }
    blocks.push({ kind: "item", item, index });
  });
  return blocks;
}

/**
 * Replace the trailing assistant turn's last status item (streamed PHASE lines
 * overwrite each other rather than stacking), or append when none exists yet.
 */
export function upsertAssistantStatus(
  session: Session,
  status: Extract<SessionItem, { type: "status" }>,
): Session {
  const last = session.turns[session.turns.length - 1];
  if (!last || last.role !== "assistant") return session;
  const items = [...last.items];
  const tail = items[items.length - 1];
  if (tail && tail.type === "status") items[items.length - 1] = status;
  else items.push(status);
  return {
    ...session,
    turns: [...session.turns.slice(0, -1), { ...last, items }],
  };
}

/** Mark the trailing assistant turn complete (optionally recording an error). */
export function completeAssistantTurn(session: Session, error?: string): Session {
  const last = session.turns[session.turns.length - 1];
  if (!last || last.role !== "assistant") return session;
  const items: SessionItem[] = error
    ? [...last.items, { type: "status", icon: "error", label: error.slice(0, 500) }]
    : last.items;
  return {
    ...session,
    turns: [...session.turns.slice(0, -1), { ...last, items, pending: false }],
  };
}

/** Flip a critique card's `applied` flag once its fixes have been run. */
export function markCritiqueApplied(session: Session, turnIndex: number, itemIndex: number): Session {
  const turn = session.turns[turnIndex];
  if (!turn || turn.role !== "assistant") return session;
  const item = turn.items[itemIndex];
  if (!item || item.type !== "critique-card") return session;
  const items = [...turn.items];
  items[itemIndex] = { ...item, applied: true };
  return {
    ...session,
    turns: session.turns.map((t, i) => (i === turnIndex ? { ...turn, items } : t)),
  };
}
