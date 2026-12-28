// One reading: the app opens the files, the agent says what is what in them, a few at a time, and each answer is checked
// and kept the moment it comes.
import { MAX_FILES, MAX_PICTURES, MAX_TEXT, shorten, type Agent, type Outcome } from "./agent";
import { check, fromPicture, type Told } from "./check";
import { FileProblem, howRead, readFile, type Doc } from "./files";
import { printOf, type File, type Missed, type Source } from "./folder";
import { blank, type Invoice } from "./invoices";

export type Job = { file: File };
type Open = { job: Job; print: string; doc?: Doc };
export type Told2 = { keep(inv: Invoice): Promise<unknown>; missed(m: Missed): void; progress(done: number, of: number): void };

/** Reads the files into invoices. */
export async function readAll(source: Source, jobs: readonly Job[], agent: Agent, on: Told2): Promise<Outcome & { read: number }> {
  let done = 0, read = 0, stopped = false;
  const of = jobs.length, tick = (n = 1) => { done += n; on.progress(done, of); };
  const keep = async (o: Open, said: ReturnType<typeof check>) => {
    const { file } = o.job;
    await on.keep({ ...blank(file.path, file.size, file.modified, said.source), ...said, print: o.print });
    read++;
  };
  const miss = (f: File, why: string) => on.missed({ ...f, why });

  /** Gives a batch to the agent and keeps what it says of each file. */
  const ask = async (batch: Open[], pictures: boolean): Promise<Outcome> => {
    const left = new Map(batch.map((o, i) => [`${pictures ? "p" : "n"}${i + 1}`, o])), work: Promise<unknown>[] = [];
    const hear = (t: Told) => {
      const id = typeof t["file"] === "string" ? t["file"] : "", o = left.get(id);
      if (!o) return;
      left.delete(id);
      if (t["unread"] === true) miss(o.job.file, "Your agent couldn't open this picture.");
      else work.push(keep(o, pictures ? fromPicture(t) : check(o.doc!, t)));
      tick();
    };
    const files = [...left], out = await (pictures ? agent.look(files.map(([id, o]) => ({ id, path: o.job.file.path })), hear) : agent.read(files.map(([id, o]) => ({ id, name: o.job.file.path, text: o.doc!.text })), hear));
    await Promise.all(work);
    if (out.ok) for (const o of left.values()) { miss(o.job.file, "Your agent said nothing about it."); tick(); }
    return out;
  };

  let words: Open[] = [], size = 0;
  const pictures: Open[] = [];
  let out: Outcome = { ok: true };
  const flush = async () => { if (words.length && out.ok) { const batch = words; words = []; size = 0; out = await ask(batch, false); } };
  for (const job of jobs) {
    if (!out.ok) break;
    try {
      const bytes = await source.bytes(job.file.path), print = printOf(bytes);
      if (howRead(job.file.path) === "picture") { pictures.push({ job, print }); continue; }
      const doc = await readFile(job.file.path, bytes);
      doc.pdf?.close();
      if (!doc.text) { pictures.push({ job, print }); continue; }
      const n = shorten(doc.text).length;
      if (words.length >= MAX_FILES || size + n > MAX_TEXT) await flush();
      words.push({ job, print, doc: { name: doc.name, text: doc.text, ...(doc.scan ? { scan: true } : {}) } });
      size += n;
    } catch (e) { miss(job.file, e instanceof FileProblem ? e.message : "It could not be opened."); tick(); }
  }
  await flush();
  while (pictures.length && out.ok) out = await ask(pictures.splice(0, MAX_PICTURES), true);
  stopped = !out.ok && !!out.stopped;
  return { ...(out as Outcome), ...(stopped ? { stopped: true as const } : {}), read } as Outcome & { read: number };
}
