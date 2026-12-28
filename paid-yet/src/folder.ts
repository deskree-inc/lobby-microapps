// The invoices folder the person picked: what is new in it since the last look, without the agent. It is only ever read.
import { howRead, MAX_FILE, whyNot } from "./files";
import { fileOf, type Invoice } from "./invoices";

export type File = { path: string; size: number; modified: number };
/** Where files come from: the person's folder, or the example's. */
export type Source = { list(): Promise<{ name: string; files: File[]; more: boolean }>; bytes(path: string): Promise<Uint8Array> };
const MAX_FILES = 1000, MAX_DEEP = 5, SKIP = new Set(["node_modules", "Library", "__MACOSX"]);

/** Whether this Lobby lets a page read a picked folder (0.1.13 on). */
export const canRead = () => typeof window.lobby.folders?.list === "function";
export async function folder(): Promise<{ ready: boolean; name: string }> {
  const [f] = await window.lobby.folders.list();
  return { ready: !!f?.ready, name: f?.name ?? "" };
}
export const picked: Source = {
  async list() {
    const { name } = await folder(), files: File[] = [];
    let more = false;
    const walk = async (dir: string, deep: number): Promise<void> => {
      for (const e of await window.lobby.folders.entries(0, dir)) {
        const path = dir ? `${dir}/${e.name}` : e.name;
        if (e.kind === "folder") { if (deep < MAX_DEEP && !SKIP.has(e.name)) await walk(path, deep + 1); }
        else if (howRead(e.name) && e.size > 0 && !e.name.startsWith("~$")) { if (files.length < MAX_FILES) files.push({ path, size: e.size, modified: e.modified }); else more = true; }
      }
    };
    await walk("", 0);
    return { name, files, more };
  },
  async bytes(path) { return Uint8Array.from(atob(await window.lobby.folders.read(0, path, { encoding: "base64" })), (c) => c.charCodeAt(0)); },
};

/** A short mark of what a file holds, to tell a changed one from one only touched. */
export function printOf(bytes: Uint8Array): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const c of bytes) { a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${bytes.length.toString(36)}-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

export type Missed = { path: string; size: number; modified: number; why: string };
export type Look = {
  name: string; more: boolean;
  /** Files the agent has not seen. */
  fresh: File[];
  /** Files that say something else than when they were read. */
  changed: { file: File; id: string }[];
  /** Files that can't be read, with why. */
  missed: Missed[];
  /** What to write down about invoices whose file moved, went or was only touched. */
  notes: { id: string; note: Partial<Pick<Invoice, "path" | "modified" | "gone">> }[];
};
export async function lookOver(source: Source, known: readonly Invoice[], before: readonly Missed[]): Promise<Look> {
  const { name, files, more } = await source.list(), out: Look = { name, more, fresh: [], changed: [], missed: [], notes: [] };
  const at = new Map(files.map((f) => [f.path, f])), mine = new Map(known.filter((i) => i.path).sort((a, b) => Number(!!b.gone) - Number(!!a.gone)).map((i) => [i.path, i]));
  const lost = known.filter((i) => i.path && !at.has(i.path));
  for (const f of files) {
    const inv = mine.get(f.path);
    if (inv) {
      if (inv.gone) out.notes.push({ id: inv.id, note: { gone: false } });
      if (inv.size === f.size && inv.modified === f.modified || inv.source === "hand") continue;
      const touched = inv.size === f.size && f.size <= MAX_FILE && await source.bytes(f.path).then((b) => printOf(b) === inv.print, () => false);
      if (touched) out.notes.push({ id: inv.id, note: { modified: f.modified } }); else out.changed.push({ file: f, id: inv.id });
      continue;
    }
    // A file moved to another folder, such as one for paid invoices, is still the same invoice.
    let moved = -1;
    if (f.size <= MAX_FILE && lost.some((i) => i.size === f.size)) {
      const print = await source.bytes(f.path).then(printOf, () => "?");
      moved = lost.findIndex((i) => i.print === print || (i.source === "hand" && i.size === f.size && i.modified === f.modified && fileOf(i.path) === fileOf(f.path)));
    }
    if (moved >= 0) { out.notes.push({ id: lost.splice(moved, 1)[0]!.id, note: { path: f.path, gone: false } }); continue; }
    const old = before.find((m) => m.path === f.path && m.size === f.size && m.modified === f.modified);
    if (old) out.missed.push(old);
    else if (howRead(f.path) === "no") out.missed.push({ ...f, why: whyNot(f.path) });
    else if (f.size > MAX_FILE) out.missed.push({ ...f, why: "Larger than 10 MB." });
    else out.fresh.push(f);
  }
  for (const i of lost) if (!i.gone) out.notes.push({ id: i.id, note: { gone: true } });
  return out;
}
export async function readMissed(): Promise<Missed[]> {
  const v = await window.lobby.state.get("missed");
  return Array.isArray(v) ? (v as unknown as Missed[]).filter((m) => typeof m?.path === "string" && typeof m.why === "string") : [];
}
export const saveMissed = (m: readonly Missed[]) => window.lobby.state.set("missed", m as never);
