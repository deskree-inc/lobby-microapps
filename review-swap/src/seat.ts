// This person's side of the room: what they put up, which repositories they can review, and whether they are free. The
// page Lobby keeps loaded for the session is the one that tells the room; an open page only saves what was chosen. Were
// both to tell it, one that is behind would undo what the other just said.
import { keyOf, MOST_PRS, readPr, type Pr, type Room, type ToHost } from "./protocol";

const lobby = window.lobby;
export type Mode = "now" | "busy" | "off";
export type Choice = { mode: Mode; up: string[] };
export type Radar = { state: "ok"; prs: Pr[]; repos: string[]; at: number | null; unsized: boolean } | { state: "missing" | "off" | "empty" };

export async function readChoice(): Promise<Choice> {
  const v = await lobby.state.get("choice").catch(() => undefined) as Partial<Choice> | undefined;
  return { mode: v?.mode === "busy" || v?.mode === "off" ? v.mode : "now", up: Array.isArray(v?.up) ? v.up.filter((k): k is string => typeof k === "string").slice(0, MOST_PRS) : [] };
}
export const saveChoice = (c: Choice) => lobby.state.set("choice", c as unknown as JsonValue).catch(() => undefined);

/** The person's own open pull requests, and the repositories they watch, as PR radar last read them. */
export async function readRadar(): Promise<Radar> {
  let got: unknown;
  try { got = await lobby.tools.call("pr-radar", "list_prs", { filter: "mine" }); }
  catch (e) { return { state: /may not use/i.test(String((e as Error)?.message ?? e)) ? "off" : "missing" }; }
  const v = got as { readAt?: unknown; repos?: { repo?: unknown }[]; prs?: Record<string, unknown>[] };
  if (!v || !Array.isArray(v.prs) || !Array.isArray(v.repos) || typeof v.readAt !== "string") return { state: "empty" };
  const prs = v.prs.flatMap((p) => {
    // A draft isn't ready to be reviewed, and an approved one needs no one.
    if (p.yours !== true || p.draft === true || p.reviewDecision === "approved") return [];
    const lines = typeof p.linesAdded === "number" && typeof p.linesRemoved === "number" ? p.linesAdded + p.linesRemoved : null;
    const pr = readPr({ repo: p.repo, number: p.number, title: p.title, lines });
    return pr ? [pr] : [];
  });
  return { state: "ok", prs, repos: v.repos.flatMap((r) => (typeof r.repo === "string" ? [r.repo] : [])), at: Date.parse(v.readAt) || null, unsized: prs.some((p) => p.lines === null) };
}
/** Whether one of the person's agents is working now. Undefined while the app may not see that. */
export async function agentBusy(): Promise<boolean | undefined> {
  const feed = await lobby.sessions.read().catch(() => undefined);
  return feed?.granted ? feed.records.some((r) => r.status === "running") : undefined;
}
export const isFree = (mode: Mode, busy: boolean | undefined) => mode === "now" || (mode === "busy" && busy === true);

/** What to tell host.js where the room it last sent is behind. `can` is only ever about repositories put up there. */
export function behind(room: Room, you: number, choice: Choice, radar: Radar, busy: boolean | undefined, toldCan: string): { say: ToHost[]; can: string } {
  const me = room.people.find((x) => x.p === you), say: ToHost[] = [];
  if (!me) return { say, can: toldCan };
  const up = radar.state === "ok" ? radar.prs.filter((p) => choice.up.includes(keyOf(p))) : [];
  // (a big room shows only the first ones of what was put up)
  if (up.length < me.prs.length || (up.length > 0 && me.prs.length === 0) || JSON.stringify(up.slice(0, me.prs.length)) !== JSON.stringify(me.prs) || (up.length > me.prs.length && room.people.length <= 25)) say.push({ t: "offer", prs: up });
  const watched = new Set(radar.state === "ok" ? radar.repos.map((r) => r.toLowerCase()) : []);
  const can = [...new Set(room.people.filter((x) => x.p !== you).flatMap((x) => x.prs.map((p) => p.repo.toLowerCase())))].filter((r) => watched.has(r)).sort(), key = `${you}:${can.join()}`;
  if (key !== toldCan) say.push({ t: "can", repos: can });
  if (isFree(choice.mode, busy) !== me.free) say.push({ t: "free", on: isFree(choice.mode, busy) });
  return { say, can: key };
}
