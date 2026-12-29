// What the people in a room and its host.js say to each other. Everything a page receives was checked by host.js, but
// it still holds other people's words (names, titles): pages show them as text only.

/** One pull request someone put up. `lines`: added and removed together, null when their PR radar doesn't say. */
export type Pr = { repo: string; number: number; title: string; lines: number | null; files?: number };
export type Side = { p: number; pr: Pr };
/** asked: both are being asked. on: both said yes and are reviewing. done: both reviewed. off: it came to nothing. */
export type State = "asked" | "on" | "done" | "off";
export type Swap = { id: number; sides: [Side, Side]; state: State; yes: number[]; done: number[]; at: number; why?: string };
export type Person = { p: number; name: string; free: boolean; prs: Pr[] };
export type Room = { t: "room"; people: Person[]; swaps: Swap[]; count: number };

export type ToHost =
  | { t: "ask" }
  | { t: "offer"; prs: Pr[] }             // the ones this person put up, all of them each time
  | { t: "can"; repos: string[] }         // of the repositories put up, the ones this person can review
  | { t: "free"; on: boolean; drop?: boolean }  // drop: also takes back a question this person hasn't answered
  | { t: "want"; mine: string; theirs: string; p: number }  // this person asks for one swap themselves
  | { t: "yes"; id: number } | { t: "no"; id: number } | { t: "done"; id: number };

export const MOST_PRS = 5, TITLE = 120;
export const keyOf = (pr: { repo: string; number: number }) => `${pr.repo.toLowerCase()}#${pr.number}`;
export const isRepo = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(s);
export const urlOf = (pr: Pr) => `https://github.com/${pr.repo}/pull/${pr.number}/files`;

const whole = (v: unknown, most: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : undefined);
/** One pull request as someone sent it, or undefined. */
export function readPr(v: unknown): Pr | undefined {
  const x = v as Record<string, unknown> | null;
  if (!x || typeof x !== "object" || !isRepo(x.repo)) return undefined;
  const number = whole(x.number, 1e9);
  if (!number) return undefined;
  // (a control character or a character that turns the text around has no place in a title)
  const title = typeof x.title === "string" ? x.title.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, TITLE) : "";
  const files = whole(x.files, 1e6);
  return { repo: x.repo, number, title: title || `#${number}`, lines: whole(x.lines, 1e8) ?? null, ...(files === undefined ? {} : { files }) };
}
export const isRoom = (v: unknown): v is Room => { const r = v as Room; return !!r && typeof r === "object" && r.t === "room" && Array.isArray(r.people) && Array.isArray(r.swaps); };
