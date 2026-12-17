// What happened today, worked out from Lobby's session feed and from what other microapps' tools give back. Pure: each
// function takes the day so far and gives back the next one, with the square ids it got for the first time. A fact is
// never taken back once got. Counters keep unique keys rather than numbers, so two frames that see the same change
// (the widget and the page are often both open) count it once.

import { dayOf, hourOf, startOfDay } from './squares';

export interface Got { at: number; note: string }
export interface Reply { k: string; at: number; wait: number }
export interface Day {
  day: string;
  got: Record<string, Got>;
  /** Times an agent that needed the person went running again, with how long it waited. */
  replies: Reply[];
  /** Turns agents finished, as "<session>@<time>". */
  turns: string[];
  /** Projects agents worked in. */
  projects: string[];
  /** Handoff notes closed. */
  closed: string[];
}
export interface Watch {
  /** Each session's status as last seen, and since when (its lastEventAt when the status changed). */
  s: Record<string, { status: string; since: number }>;
  /** Since when agents have been running with none waiting, while watched. */
  calmSince: number | null;
  /** When the feed was last looked at. */
  seen: number;
}
export interface Step { day: Day; fresh: string[] }

const MIN = 60_000;
const CAP = 300;
export const newDay = (day: string): Day => ({ day, got: {}, replies: [], turns: [], projects: [], closed: [] });
export const newWatch = (): Watch => ({ s: {}, calmSince: null, seen: 0 });

function tick(d: Day, fresh: string[], id: string, note: string, at: number) {
  if (d.got[id]) return;
  d.got[id] = { at, note: note.slice(0, 160) };
  fresh.push(id);
}
const clone = (d: Day): Day => ({ ...d, got: { ...d.got }, replies: [...d.replies], turns: [...d.turns], projects: [...d.projects], closed: [...d.closed] });
const addUnique = (list: string[], v: string) => { if (!list.includes(v)) { list.push(v); if (list.length > CAP) list.shift(); } };
const needsYou = (s: string) => s === 'waiting' || s === 'idle' || s === 'finished';
const isToday = (t: number, now: number) => t >= startOfDay(now) && t <= now + MIN;
const mins = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000)), m = Math.round(s / 60);
  return s < 90 ? `${s} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};

// --- the session feed -------------------------------------------------------------------------------------------

export interface Rec { key: string; cwd: string; status: string; lastEventAt: number }

/** The longest run of replies in a row, each within `limit` ms. */
export function streak(replies: Reply[], limit = 2 * MIN): number {
  let best = 0, run = 0;
  for (const r of [...replies].sort((a, b) => a.at - b.at)) { run = r.wait <= limit ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

/**
 * One look at the session feed. `projectOf` names the project a folder belongs to. Statuses are compared with the
 * last look, so a change seen by no frame (Lobby closed, or no widget or page open) is not counted.
 */
export function fromSessions(day0: Day, watch0: Watch, records: Rec[], now: number, projectOf: (cwd: string) => string = (c) => c): Step & { watch: Watch } {
  const day = clone(day0);
  const fresh: string[] = [];
  const watch: Watch = { s: {}, calmSince: watch0.calmSince, seen: now };
  let running = 0, waiting = 0;
  for (const r of records) {
    if (typeof r?.key !== 'string' || typeof r.status !== 'string' || typeof r.lastEventAt !== 'number') continue;
    const prev = watch0.s[r.key];
    if (r.status === 'running') running++;
    if (r.status === 'waiting') waiting++;
    const today = isToday(r.lastEventAt, now);
    if (prev && prev.status !== r.status && today) {
      const k = `${r.key}@${r.lastEventAt}`;
      if (needsYou(prev.status) && r.status === 'running') {
        const wait = Math.max(0, r.lastEventAt - prev.since);
        if (!day.replies.some((x) => x.k === k)) { day.replies.push({ k, at: r.lastEventAt, wait }); if (day.replies.length > CAP) day.replies.shift(); }
        if (prev.status === 'waiting' && wait <= MIN) tick(day, fresh, 'quick-draw', `Answered a permission in ${mins(wait)}`, r.lastEventAt);
        if (prev.status !== 'waiting' && wait <= 2 * MIN) tick(day, fresh, 'next-please', `Next prompt sent ${mins(wait)} after the turn ended`, r.lastEventAt);
      }
      if (prev.status === 'running' && (r.status === 'finished' || r.status === 'idle')) {
        addUnique(day.turns, k);
        if (r.lastEventAt - prev.since >= 20 * MIN) tick(day, fresh, 'hands-free', `An agent worked ${mins(r.lastEventAt - prev.since)} on its own`, r.lastEventAt);
      }
    }
    watch.s[r.key] = { status: r.status, since: prev && prev.status === r.status ? prev.since : r.lastEventAt };
    if (r.status === 'running' && now - r.lastEventAt >= 20 * MIN && today) tick(day, fresh, 'hands-free', `An agent has worked ${mins(now - r.lastEventAt)} on its own`, now);
    if (today) {
      if (r.cwd) addUnique(day.projects, projectOf(r.cwd));
      if (hourOf(r.lastEventAt) < 9 && r.status !== 'stale') tick(day, fresh, 'early-bird', `An agent was at work at ${clock(r.lastEventAt)}`, r.lastEventAt);
    }
  }
  if (streak(day.replies) >= 3) tick(day, fresh, 'hot-streak', 'Three agents going again in a row, each within 2 minutes', now);
  if (day.turns.length >= 10) tick(day, fresh, 'ten-turns', `${day.turns.length} turns finished`, now);
  if (running >= 3) tick(day, fresh, 'full-house', `${running} agents running at once`, now);
  if (running >= 4) tick(day, fresh, 'crowded', `${running} agents running at once`, now);
  if (day.projects.length >= 3) tick(day, fresh, 'globetrotter', `Agents worked in ${day.projects.length} projects`, now);
  // An hour counts only while it was watched: a gap of more than 5 minutes between looks starts it again.
  const calm = running > 0 && waiting === 0;
  if (!calm || (watch0.seen && now - watch0.seen > 5 * MIN)) watch.calmSince = calm ? now : null;
  else watch.calmSince = watch0.calmSince ?? now;
  if (calm && watch.calmSince !== null && now - watch.calmSince >= 60 * MIN) tick(day, fresh, 'calm-hour', 'An hour of agents running with none waiting on you', now);
  return { day, fresh, watch };
}

export const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// --- other microapps' tools -------------------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown, key: string): Record<string, unknown>[] => (isObj(v) && Array.isArray(v[key]) ? (v[key] as unknown[]).filter(isObj) : []);
const time = (v: unknown) => (typeof v === 'string' ? Date.parse(v) : NaN);

/** Handoff notes' list_notes, with closed notes. */
export function fromNotes(day0: Day, out: unknown, now: number): Step {
  const day = clone(day0);
  const fresh: string[] = [];
  for (const n of list(out, 'notes')) {
    const written = time(n.written), closed = time(n.closed);
    if (isToday(written, now)) tick(day, fresh, 'note-left', 'A handoff note was left', written);
    if (isToday(closed, now) && typeof n.id === 'string') {
      addUnique(day.closed, n.id);
      if (n.kind === 'blocker') tick(day, fresh, 'blocker-busted', 'A blocker note was closed', closed);
    }
  }
  if (day.closed.length >= 3) tick(day, fresh, 'tidy-up', `${day.closed.length} notes closed`, now);
  return { day, fresh };
}

/** Ask-me desk's list_questions, with closed questions. */
export function fromQuestions(day0: Day, out: unknown, now: number): Step {
  const day = clone(day0);
  const fresh: string[] = [];
  const qs = list(out, 'questions');
  const askedToday = qs.filter((q) => isToday(time(q.asked), now));
  for (const q of qs) {
    const asked = time(q.asked), answered = time(q.answered);
    if (q.status !== 'answered' || !isToday(answered, now)) continue;
    if (answered - asked <= 5 * MIN) tick(day, fresh, 'fast-answer', `A question answered in ${mins(answered - asked)}`, answered);
    if (q.yourCall === true) tick(day, fresh, 'your-call', 'A question left to the agent’s judgment', answered);
  }
  if (askedToday.length >= 2 && askedToday.every((q) => q.status !== 'open')) tick(day, fresh, 'desk-clear', `All ${askedToday.length} questions of today answered`, now);
  return { day, fresh };
}

/** What PR radar showed last time, to see what has gone since: "<repo>#<number>" each. */
export interface PrMemory { readAt: number; asked: string[]; mine: string[] }
export const newPrMemory = (): PrMemory => ({ readAt: 0, asked: [], mine: [] });

/** PR radar's list_prs. Gone PRs count only from a newer read of their repository that had no problem. */
export function fromPrs(day0: Day, mem: PrMemory, out: unknown, now: number): Step & { mem: PrMemory } {
  const day = clone(day0);
  const fresh: string[] = [];
  const readAt = isObj(out) ? time(out.readAt) : NaN;
  if (!Number.isFinite(readAt)) return { day, fresh, mem };
  const prs = list(out, 'prs');
  const key = (p: Record<string, unknown>) => `${String(p.repo)}#${String(p.number)}`;
  const mine = prs.filter((p) => p.yours === true);
  const asked = prs.filter((p) => p.reviewRequestedFromYou === true).map(key);
  if (isToday(readAt, now) && mine.length > 0 && mine.every((p) => p.checks === 'passing')) tick(day, fresh, 'all-green', `All ${mine.length} of your pull requests pass`, readAt);
  if (readAt <= mem.readAt) return { day, fresh, mem };
  const goodRepos = new Set(list(out, 'repos').filter((r) => r.problem === null || r.problem === undefined).map((r) => String(r.repo)));
  const readOk = (k: string) => goodRepos.has(k.slice(0, k.lastIndexOf('#')));
  const nowKeys = new Set(prs.map(key));
  const askedNow = new Set(asked);
  if (isToday(readAt, now)) {
    const reviewed = mem.asked.filter((k) => readOk(k) && !askedNow.has(k));
    if (reviewed.length) tick(day, fresh, 'reviewed', `Review done on ${reviewed[0]}`, readAt);
    const shipped = mem.mine.filter((k) => readOk(k) && !nowKeys.has(k));
    if (shipped.length) tick(day, fresh, 'shipped', `${shipped[0]} left the radar`, readAt);
  }
  return { day, fresh, mem: { readAt, asked: asked.slice(0, 200), mine: mine.map(key).slice(0, 200) } };
}

/** Spend meter's get_spend. */
export function fromSpend(day0: Day, out: unknown, now: number): Step {
  const day = clone(day0);
  const fresh: string[] = [];
  if (!isObj(out) || !isObj(out.budget)) return { day, fresh };
  const asOf = time(out.asOf);
  const budget = Number(out.budget.dailyUsd), spent = Number(out.budget.spentTodayUsd);
  if (!isToday(asOf, now) || !(budget > 0) || !Number.isFinite(spent)) return { day, fresh };
  if (hourOf(asOf) >= 17 && spent <= budget) tick(day, fresh, 'under-budget', `$${spent.toFixed(2)} of $${budget.toFixed(2)} at ${clock(asOf)}`, asOf);
  if (hourOf(asOf) >= 12 && spent < budget / 4) tick(day, fresh, 'lean-morning', `$${spent.toFixed(2)} of $${budget.toFixed(2)} at ${clock(asOf)}`, asOf);
  return { day, fresh };
}

/** Planning poker's list_estimates. */
export function fromEstimates(day0: Day, out: unknown, now: number): Step {
  const day = clone(day0);
  const fresh: string[] = [];
  const e = list(out, 'estimates').find((x) => isToday(time(x.at), now) && x.estimate !== null);
  if (e) tick(day, fresh, 'estimated', 'An estimate was settled', time(e.at));
  return { day, fresh };
}

/** Standup room's list_standups. */
export function fromStandups(day0: Day, out: unknown, now: number): Step {
  const day = clone(day0);
  const fresh: string[] = [];
  const s = list(out, 'standups').find((x) => isToday(time(x.when), now));
  if (s) tick(day, fresh, 'stood-up', 'A standup was held', time(s.when));
  return { day, fresh };
}

/** Crew radio's who_is_touching, asked about every project. */
export function fromCrew(day0: Day, out: unknown, now: number): Step {
  const day = clone(day0);
  const fresh: string[] = [];
  if (list(out, 'collisions').length > 0) tick(day, fresh, 'heads-up', 'Crew radio flagged two agents in the same files', now);
  return { day, fresh };
}

/** An event another microapp published. */
export function fromEvent(day0: Day, app: string, event: string, data: unknown, now: number): Step {
  const day = clone(day0);
  const fresh: string[] = [];
  if (app === 'crew-radio' && event === 'collision') tick(day, fresh, 'heads-up', 'Crew radio flagged two agents in the same files', now);
  if (app === 'code-city' && event === 'file-focused' && isObj(data)) {
    if (data.by === 'agent') tick(day, fresh, 'city-tour', 'An agent flew Code city to a file', now);
    if (data.by === 'person') tick(day, fresh, 'sightseer', 'You flew Code city to a file', now);
  }
  return { day, fresh };
}

export { dayOf };
