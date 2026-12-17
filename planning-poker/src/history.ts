// Estimates kept on this Mac, in Lobby's per-microapp state, and the list_estimates tool that reads them.
// Only the host's page keeps them: the stories were typed on this Mac, and the estimates are cards from a fixed deck,
// so no guest's words are kept or given to an agent.

import { HISTORY_MAX, STORY_MAX, cut } from './deck';
import type { Past } from './protocol';

const KEY = 'history';
export const KEEP = 200;

const state = () => window.lobby?.state;

const isPast = (v: unknown): v is Past => {
  if (typeof v !== 'object' || v === null) return false;
  const x = v as Record<string, unknown>;
  return typeof x.id === 'string' && typeof x.story === 'string' && (x.estimate === null || typeof x.estimate === 'string')
    && Array.isArray(x.votes) && typeof x.at === 'number';
};

export async function readKept(): Promise<Past[]> {
  const v = await state()?.get(KEY).catch(() => []);
  return Array.isArray(v) ? (v as unknown[]).filter(isPast) : [];
}

// Adds the rounds this Lobby hosted that aren't kept yet, newest first. Re-reads before writing, so the page and
// another window never drop each other's rounds.
let saving = Promise.resolve();
export function keep(rounds: Past[]): Promise<void> {
  const next = saving.then(async () => {
    const kept = await readKept();
    const ids = new Set(kept.map((x) => x.id));
    const fresh = rounds.slice(0, HISTORY_MAX).filter((x) => isPast(x) && !ids.has(x.id))
      .map((x) => ({ id: x.id, story: cut(x.story, STORY_MAX), estimate: x.estimate, votes: x.votes, at: x.at }));
    if (fresh.length === 0) return;
    const all = [...fresh, ...kept].sort((a, b) => b.at - a.at).slice(0, KEEP);
    await state()?.set(KEY, all);
  });
  saving = next.catch(() => undefined);
  return next;
}

export const forget = () => state()?.remove(KEY).catch(() => undefined);

// The tool: the newest estimates first, as plain data.
export function serveTool() {
  document.modelContext?.registerTool({
    name: 'list_estimates',
    execute: async (input: unknown) => {
      const limit = typeof (input as { limit?: unknown })?.limit === 'number' ? Math.max(1, Math.min(KEEP, Math.floor((input as { limit: number }).limit))) : 20;
      const kept = (await readKept()).slice(0, limit);
      return {
        estimates: kept.map((x) => ({
          story: x.story,
          estimate: x.estimate,
          votes: Object.fromEntries(x.votes),
          at: new Date(x.at).toISOString(),
        })),
      };
    },
  });
}
