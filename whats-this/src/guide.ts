// The guide to one project's ids and codes: what the agent said, checked and cut to size, and where it is kept.
import { fits, readShape } from "./shapes";

export type Kind = {
  key: string;
  kind: "id" | "code";
  name: string;
  means: string;
  shapes: string[];
  labels: string[];
  example?: string;
  path?: string; line?: number; code?: string;
  find?: string;
  open?: string;
  secret?: true;     // the value itself lets someone in
  asked?: number;    // learned from a value the person asked about, at this time
  guess?: true;      // the agent's best guess, not something the project shows
};
export type Guide = { folder: string; name: string; at: number; kinds: Kind[]; left: number };

const line = (v: unknown, most: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "");
const list = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []);

/** One thing the agent said, or undefined when it can't be used. */
export function readKind(told: Record<string, unknown>): Kind | undefined {
  const name = line(told.name, 60), means = line(told.means, 400);
  const shapes = [...new Set(list(told.shapes).filter((s): s is string => typeof s === "string" && readShape(s) !== undefined))].slice(0, 6);
  if (!name || !means || !shapes.length) return undefined;
  const read = shapes.map((s) => readShape(s)!);
  // What says it is a code but stands for any number of values is an id, and the other way round.
  const kind = read.every((s) => s.plain) ? "code" : told.kind === "code" && read.some((s) => s.fixed > 2) ? "code" : "id";
  const out: Kind = { key: `${kind}:${name.toLowerCase()}:${shapes[0]}`.slice(0, 200), kind, name, means, shapes, labels: [...new Set(list(told.labels).map((l) => line(l, 60)).filter(Boolean))].slice(0, 12) };
  const example = line(told.example, 200), path = line(told.path, 300), code = line(told.code, 200), find = typeof told.find === "string" ? told.find.trim().slice(0, 600) : "";
  if (example && kind === "id" && told.secret !== true && read.some((s) => fits(s, example))) out.example = example;
  if (path && !/^[/\\~]|^[A-Za-z]:|(^|[/\\])\.\.([/\\]|$)/.test(path)) out.path = path;
  if (out.path && Number.isInteger(told.line) && (told.line as number) > 0) out.line = told.line as number;
  if (code) out.code = code;
  if (find.includes("{id}")) out.find = find;
  const open = pageOf(told.open);
  if (open) out.open = open;
  if (told.secret === true) out.secret = true;
  return out;
}
/** An address with {id} in it: https, a plain public host with no {id} in it, and no login. */
export function pageOf(v: unknown): string | undefined {
  if (typeof v !== "string" || v.length > 500 || !v.includes("{id}")) return undefined;
  try {
    const u = new URL(v.replaceAll("{id}", "0id0"));
    return u.protocol === "https:" && !u.username && !u.password && !u.host.includes("0id0") && u.hostname.includes(".") && !/(^|\.)example\.(com|org|net)$/.test(u.hostname) ? v : undefined;
  } catch { return undefined; }
}

const INDEX = "guides", MOST_KINDS = 200;
export const keyOf = (folder: string) => { let a = 5381, b = 52711; for (const c of folder) { const n = c.codePointAt(0)!; a = (Math.imul(a, 33) ^ n) >>> 0; b = (Math.imul(b, 31) + n) >>> 0; } return `guide:${a.toString(36)}${b.toString(36)}`; };
const isKind = (k: unknown): k is Kind => { const x = k as Kind; return !!x && typeof x.key === "string" && typeof x.name === "string" && typeof x.means === "string" && Array.isArray(x.shapes) && Array.isArray(x.labels) && (x.kind === "id" || x.kind === "code"); };

export async function readGuides(): Promise<Guide[]> {
  const folders = await window.lobby.state.get(INDEX).catch(() => undefined);
  if (!Array.isArray(folders)) return [];
  const found = await Promise.all(folders.filter((f): f is string => typeof f === "string").map((f) => window.lobby.state.get(keyOf(f)).catch(() => undefined)));
  return found.flatMap((g) => { const x = g as unknown as Guide | undefined; return x && typeof x.folder === "string" && Array.isArray(x.kinds) ? [{ ...x, kinds: x.kinds.filter(isKind) }] : []; });
}
export async function saveGuide(g: Guide): Promise<void> {
  const folders = await window.lobby.state.get(INDEX).catch(() => undefined);
  const known = Array.isArray(folders) ? folders.filter((f): f is string => typeof f === "string") : [];
  await window.lobby.state.set(keyOf(g.folder), { ...g, kinds: g.kinds.slice(0, MOST_KINDS) } as unknown as JsonValue);
  if (!known.includes(g.folder)) await window.lobby.state.set(INDEX, [...known, g.folder]);
}
export async function dropGuide(folder: string): Promise<void> {
  const folders = await window.lobby.state.get(INDEX).catch(() => undefined);
  await window.lobby.state.set(INDEX, Array.isArray(folders) ? folders.filter((f) => f !== folder) : []);
  await window.lobby.state.remove(keyOf(folder));
}
/** Reading a project again keeps what was learned by asking, unless the new guide has a kind of that name. */
export function renew(old: Guide | undefined, kinds: Kind[]): Kind[] {
  const names = new Set(kinds.map((k) => k.name.toLowerCase()));
  return [...kinds, ...(old?.kinds ?? []).filter((k) => k.asked && !names.has(k.name.toLowerCase()))];
}
/** Puts what was learned from a question in the guide, in place of one of the same name and kind. */
export const learn = (kinds: Kind[], k: Kind): Kind[] => [k, ...kinds.filter((x) => x.key !== k.key && !(x.asked && x.name.toLowerCase() === k.name.toLowerCase()))];
