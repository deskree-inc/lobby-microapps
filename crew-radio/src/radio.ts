// The radio's shared vocabulary: what an intent is, how paths are compared, and where two intents collide. Used by
// host.js, the page, the widget and the tools alike, so every end agrees on what counts as a collision.

export const LIMITS = { agent: 40, project: 100, path: 200, paths: 12, summary: 200, perPerson: 8, roster: 160 } as const;
export const MINUTES = { min: 5, max: 480, default: 90 } as const;

/** One agent's announcement, as this Mac keeps it: what it works on and until when (this Mac's clock). */
export interface Intent { agent: string; project: string; paths: string[]; summary: string; at: number; until: number }
/** An intent on the radio: whose Lobby announced it (participant number and name). */
export interface CrewIntent extends Intent { participant: number; name: string }

/** On the wire, times travel as durations, since the Macs' clocks differ. */
export interface WireIntent { agent: string; project: string; paths: string[]; summary: string; age: number; left: number }
export interface WireCrew extends WireIntent { participant: number; name: string }

/** Pages to host.js. */
export type Ask =
  | { t: 'hello'; intents: WireIntent[] }   // everything this Lobby announces, replacing what host.js held for it
  | { t: 'declare'; intent: WireIntent }    // one agent's intent, replacing that agent's earlier one
  | { t: 'clear'; agent: string };          // one agent is done
/** host.js to pages. */
export type Tell =
  | { t: 'roster'; intents: WireCrew[] }
  | { t: 'hello?' };                        // host.js asks a newcomer's Lobby for what it announces

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

/**
 * A path as the radio compares it: relative to the project, forward slashes, no leading "./" or "/", no trailing
 * slash, and a glob cut back to the folder before its first wildcard. "" means the whole project.
 */
export function normPath(raw: string): string {
  let p = raw.trim().replace(/\\/g, '/');
  const star = p.search(/[*?[{]/);
  if (star >= 0) p = p.slice(0, p.lastIndexOf('/', star) + 1);
  p = p.replace(/\/{2,}/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '').replace(/\/+$/, '');
  return p === '.' ? '' : p.slice(0, LIMITS.path);
}

/** A project as the radio compares it: the repository's or folder's own name, lower case. "" when not given. */
export function normProject(raw: string): string {
  return raw.trim().replace(/\\/g, '/').replace(/\/+$/, '').replace(/\.git$/i, '').split('/').pop()!.toLowerCase().slice(0, LIMITS.project);
}

/** Whether two paths overlap: one is the other, or inside it. Compared without case, as on a Mac's disk. */
export function overlaps(a: string, b: string): boolean {
  const x = a.toLowerCase(), y = b.toLowerCase();
  return x === '' || y === '' || x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
}

/** The narrower of two overlapping paths: where the two agents actually meet. */
export const meet = (a: string, b: string) => (a.length >= b.length ? a : b);

export const sameProject = (a: string, b: string) => !a || !b || normProject(a) === normProject(b);

/** Cleans an intent that came from an agent or from another Lobby. Undefined when nothing usable is left. */
export function cleanIntent(v: unknown): WireIntent | undefined {
  if (!isObj(v)) return undefined;
  const agent = str(v.agent, LIMITS.agent);
  if (!agent || !Array.isArray(v.paths)) return undefined;
  const paths = [...new Set(v.paths.filter((p): p is string => typeof p === 'string').map(normPath))].slice(0, LIMITS.paths);
  if (paths.length === 0) return undefined;
  return {
    agent, paths,
    project: str(v.project, LIMITS.project),
    summary: str(v.summary, LIMITS.summary),
    age: num(v.age, 0, 7 * 86_400_000),
    left: num(v.left, 0, MINUTES.max * 60_000),
  };
}

export function cleanCrew(v: unknown): WireCrew | undefined {
  const i = cleanIntent(v);
  if (!i || !isObj(v) || typeof v.participant !== 'number' || !Number.isInteger(v.participant)) return undefined;
  return { ...i, participant: v.participant, name: str(v.name, 32) || `Guest ${v.participant}` };
}

export const ownerKey = (participant: number, agent: string) => `${participant}:${agent.toLowerCase()}`;

/** To the wire, with this Mac's clock turned into durations. */
export const toWire = (i: Intent, now = Date.now()): WireIntent =>
  ({ agent: i.agent, project: i.project, paths: i.paths, summary: i.summary, age: Math.max(0, now - i.at), left: Math.max(0, i.until - now) });
export const fromWire = <T extends WireIntent>(w: T, now = Date.now()) => {
  const { age, left, ...rest } = w;
  return { ...rest, at: now - age, until: now + left };
};

export interface Collision {
  /** The two intents, the first being the one asked about. */
  a: CrewIntent; b: CrewIntent;
  /** Where they meet: for each overlapping pair, the narrower path. */
  where: string[];
}

/** Every pair of live intents from different agents that share a project and overlap. */
export function collisions(intents: CrewIntent[], now = Date.now()): Collision[] {
  const live = intents.filter((i) => i.until > now);
  const out: Collision[] = [];
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const c = collide(live[i], live[j]);
      if (c) out.push(c);
    }
  }
  return out;
}

export function collide(a: CrewIntent, b: CrewIntent): Collision | undefined {
  if (ownerKey(a.participant, a.agent) === ownerKey(b.participant, b.agent) || !sameProject(a.project, b.project)) return undefined;
  const where = new Set<string>();
  for (const x of a.paths) for (const y of b.paths) if (overlaps(x, y)) where.add(meet(x, y));
  return where.size ? { a, b, where: [...where] } : undefined;
}

/**
 * Everyone's intents as this Lobby sees them: the roster last heard from host.js, with this Lobby's own entries
 * replaced by what it keeps itself, so a fresh announcement counts before its echo comes back.
 */
export function merged(roster: CrewIntent[], mine: Intent[], me: { participant: number; name: string }): CrewIntent[] {
  return [...roster.filter((i) => i.participant !== me.participant), ...mine.map((i) => ({ ...i, ...me }))];
}

export function minutesLeft(until: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((until - now) / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`;
}

export const pathLabel = (p: string) => p || 'the whole project';
