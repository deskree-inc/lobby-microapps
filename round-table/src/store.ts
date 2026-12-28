// The tables as Lobby keeps them: one value for each, so a long one never costs the others, and the id of the one the
// person looked at last.
import { MAX_TABLES, Role, Table } from "./table";

type Json = Parameters<typeof window.lobby.state.set>[1];
const KEY = "t.", CURRENT = "current", OFFER = "offer";

export interface Offer { question: string; details: string; seats: Role[]; at: number }

function isTable(v: unknown): v is Table {
  if (typeof v !== "object" || v === null) return false;
  const t = v as Partial<Table>;
  return typeof t.id === "string" && typeof t.question === "string" && Array.isArray(t.seats) && t.seats.length > 0 && Array.isArray(t.facts) &&
    t.seats.every((s) => s && typeof s.id === "string" && Array.isArray(s.talk)) && t.facts.every((f) => f && typeof f.text === "string" && typeof f.moves === "object" && f.moves !== null);
}

/** Version 1.0.0 opened on a made-up table, kept once it was touched. It is the person's when they said, added or decided
 *  something there; when they only tapped its own cards, it goes. */
const leftOver = (t: Table): boolean => t.id === "example" && !t.decided && t.facts.every((f) => /^e\d$/.test(f.id)) && t.seats.every((s) => s.in && !s.talk.length);

export async function readTable(id: string): Promise<Table | undefined> {
  const v = await window.lobby.state.get(KEY + id);
  return isTable(v) && !leftOver(v) ? v : undefined;
}
/** Every table, the last one touched first. */
export async function readTables(): Promise<Table[]> {
  const ids = (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY)).map((k) => k.slice(KEY.length));
  const all = (await Promise.all(ids.map(readTable))).filter((t): t is Table => t !== undefined);
  return all.sort((a, b) => b.updated - a.updated);
}
export async function saveTable(t: Table): Promise<void> {
  t.updated = Date.now();
  await window.lobby.state.set(KEY + t.id, t as unknown as Json);
}
export const removeTable = (id: string) => window.lobby.state.remove(KEY + id);
/** Makes room for one more: the oldest tables beyond the most Lobby keeps here go. */
export async function trimTables(): Promise<void> {
  await Promise.all((await readTables()).slice(MAX_TABLES).map((t) => removeTable(t.id)));
}

/** The table the person looked at last, else the last one touched; none when they have none yet. */
export async function readCurrent(): Promise<Table | undefined> {
  const id = await window.lobby.state.get(CURRENT);
  return (typeof id === "string" ? await readTable(id) : undefined) ?? (await readTables())[0];
}
/** Takes the made-up table of version 1.0.0 out of the state, unless the person made it theirs. */
export async function clearExample(): Promise<void> {
  const v = await window.lobby.state.get(`${KEY}example`);
  if (isTable(v) && leftOver(v)) await removeTable("example");
}
export const saveCurrent = (id: string) => window.lobby.state.set(CURRENT, id);

export async function readOffer(): Promise<Offer | undefined> {
  const v = await window.lobby.state.get(OFFER) as Partial<Offer> | undefined | null;
  return v && typeof v.question === "string" && Array.isArray(v.seats) ? (v as Offer) : undefined;
}
export const saveOffer = (o: Offer) => window.lobby.state.set(OFFER, o as unknown as Json);
export const clearOffer = () => window.lobby.state.remove(OFFER);
