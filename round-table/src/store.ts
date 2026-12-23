// The tables as Lobby keeps them: one value for each, so a long one never costs the others, and the id of the one the
// person looked at last. The example is made here and saved only once the person has touched it.
import { example } from "./example";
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

export async function readTable(id: string): Promise<Table | undefined> {
  const v = await window.lobby.state.get(KEY + id);
  return isTable(v) ? v : id === "example" ? example() : undefined;
}
/** Every table, the last one touched first, with the example at the end. */
export async function readTables(): Promise<Table[]> {
  const ids = (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY)).map((k) => k.slice(KEY.length));
  const all = (await Promise.all([...new Set([...ids, "example"])].map(readTable))).filter((t): t is Table => t !== undefined);
  return all.sort((a, b) => Number(!!a.example) - Number(!!b.example) || b.updated - a.updated);
}
export async function saveTable(t: Table): Promise<void> {
  t.updated = Date.now();
  await window.lobby.state.set(KEY + t.id, t as unknown as Json);
}
export const removeTable = (id: string) => window.lobby.state.remove(KEY + id);
/** Makes room for one more: the oldest tables beyond the most Lobby keeps here go. */
export async function trimTables(): Promise<void> {
  const mine = (await readTables()).filter((t) => !t.example);
  await Promise.all(mine.slice(MAX_TABLES).map((t) => removeTable(t.id)));
}

export async function readCurrent(): Promise<Table> {
  const id = await window.lobby.state.get(CURRENT);
  return (typeof id === "string" ? await readTable(id) : undefined) ?? (await readTable("example"))!;
}
export const saveCurrent = (id: string) => window.lobby.state.set(CURRENT, id);

export async function readOffer(): Promise<Offer | undefined> {
  const v = await window.lobby.state.get(OFFER) as Partial<Offer> | undefined | null;
  return v && typeof v.question === "string" && Array.isArray(v.seats) ? (v as Offer) : undefined;
}
export const saveOffer = (o: Offer) => window.lobby.state.set(OFFER, o as unknown as Json);
export const clearOffer = () => window.lobby.state.remove(OFFER);
