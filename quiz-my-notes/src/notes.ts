// The notes folder the person picked: which files are in it, and their text. The folder is only ever read.
import { FileProblem, isPicture, reads, textOf } from "./files";
import type { Doc } from "./sets";

export type Note = { path: string; modified: number; size: number };
export type Listing = { name: string; notes: Note[]; pictures: number; more: boolean };
const MAX_NOTES = 500, MAX_DEEP = 5, SKIP = new Set(["node_modules", "Library", "__MACOSX"]);
const MAX_BYTES = 10 * 1024 * 1024;

/** Whether this Lobby lets a page read a picked folder (0.1.13 on). */
export const canRead = () => typeof window.lobby.folders?.list === "function";
export async function folder(): Promise<{ ready: boolean; name: string }> {
  const [f] = await window.lobby.folders.list();
  return { ready: !!f?.ready, name: f?.name ?? "" };
}
export async function listNotes(): Promise<Listing> {
  const { name } = await folder(), notes: Note[] = [];
  let pictures = 0, more = false;
  const walk = async (dir: string, deep: number): Promise<void> => {
    const inside = await window.lobby.folders.entries(0, dir);
    for (const e of inside) {
      const path = dir ? `${dir}/${e.name}` : e.name;
      if (e.kind === "file") {
        if (isPicture(e.name)) pictures++;
        else if (reads(e.name) && e.size > 0) { if (notes.length < MAX_NOTES) notes.push({ path, modified: e.modified, size: e.size }); else more = true; }
      }
    }
    if (deep < MAX_DEEP) for (const e of inside) if (e.kind === "folder" && !SKIP.has(e.name) && notes.length < MAX_NOTES) await walk(dir ? `${dir}/${e.name}` : e.name, deep + 1);
  };
  await walk("", 0);
  return { name, notes, pictures, more };
}
const bytesOf = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** The text of these files, and a sentence for each one that could not be read. */
export async function readNotes(paths: readonly { path: string; size?: number }[]): Promise<{ docs: Doc[]; problems: string[] }> {
  const docs: Doc[] = [], problems: string[] = [];
  for (const { path, size } of paths) {
    try {
      if ((size ?? 0) > MAX_BYTES) throw new FileProblem("Larger than 10 MB. Split it, or export only the pages you need.");
      docs.push({ name: path, text: await textOf(path, bytesOf(await window.lobby.folders.read(0, path, { encoding: "base64" }))) });
    } catch (e) {
      problems.push(`${path}: ${e instanceof FileProblem ? e.message : e instanceof Error && e.message ? e.message : "It could not be read."}`);
    }
  }
  return { docs, problems };
}
