// The invoice itself, beside what was read from it: its pages with every value marked where it stands, its words, or its
// picture. This is where the person sees that a number is right.
import { h } from "./dom";
import { howRead, mime, readFile, type Doc } from "./files";
import { find } from "./find";
import type { Source } from "./folder";
import type { Invoice } from "./invoices";

export type Marks = { key: string; quote: string; text: string }[];
/** The values of an invoice that stand in a line of its file. */
export function marksOf(i: Invoice): Marks {
  const all = { customer: i.customer, number: i.number, amount: i.amount, due: i.due ?? i.days, issued: i.issued, from: i.from };
  return Object.entries(all).flatMap(([key, s]) => (s?.quote ? [{ key, quote: s.quote, text: s.text }] : []));
}
function place(text: string, m: Marks[number]): { from: number; to: number } | undefined {
  const line = find(text, m.quote);
  if (!line) return undefined;
  const own = find(text.slice(line.from, line.to), m.text);
  return own ? { from: line.from + own.from, to: line.from + own.to } : line;
}

export async function paper(source: Source, inv: Invoice): Promise<HTMLElement> {
  if (!inv.path) return none("You entered this one by hand.");
  if (inv.gone) return none(`${inv.path} is no longer in the folder.`);
  let bytes: Uint8Array;
  try { bytes = await source.bytes(inv.path); } catch { return none(`${inv.path} could not be opened.`); }
  if (howRead(inv.path) === "picture") {
    const img = h("img", { alt: `The picture ${inv.path}`, src: URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime(inv.path) })) });
    img.addEventListener("load", () => URL.revokeObjectURL(img.src), { once: true });
    return h("div", { className: "paper" }, img);
  }
  let doc: Doc;
  try { doc = await readFile(inv.path, bytes); } catch (e) { return none(e instanceof Error ? e.message : "It could not be opened."); }
  const marks = marksOf(inv);
  if (!doc.pdf) return h("div", { className: "paper" }, words(doc.text, marks));
  const pdf = doc.pdf, box = h("div", { className: "paper" });
  try {
    // The first pages, and any other that a value stands on.
    const on = (i: number) => marks.some((m) => { const at = place(doc.text, m), from = doc.starts?.[i] ?? 0; return !!at && at.from >= from && at.from < from + pdf.pages[i]!.text.length; });
    for (const [i, page] of pdf.pages.entries()) {
      if (i > 4 && !on(i)) continue;
      const canvas = h("canvas", { "aria-label": `Page ${i + 1} of ${inv.path}`, role: "img" });
      await pdf.draw(i + 1, canvas, 1400);
      const start = doc.starts?.[i] ?? 0, over = h("div", { className: "page" }, canvas);
      for (const m of marks) {
        const at = place(doc.text, m);
        if (!at) continue;
        for (const p of page.pieces) {
          const from = Math.max(at.from - start, p.from), to = Math.min(at.to - start, p.to), n = p.to - p.from;
          if (from >= to || !n) continue;
          const x = p.x + (p.w * (from - p.from)) / n, w = (p.w * (to - from)) / n, pc = (v: number, of: number) => `${(v / of) * 100}%`;
          over.append(h("i", { className: "mark", "data-key": m.key, "--x": pc(x - 2, page.width), "--y": pc(p.y - 1, page.height), "--w": pc(w + 4, page.width), "--h": pc(p.h + 2, page.height) }));
        }
      }
      box.append(over);
    }
  } finally { pdf.close(); }
  return box;
}
const none = (why: string) => h("div", { className: "paper none" }, h("p", {}, why));

function words(text: string, marks: Marks): HTMLElement {
  const at = marks.flatMap((m) => { const p = place(text, m); return p ? [{ ...p, key: m.key }] : []; }).sort((a, b) => a.from - b.from), out: (Node | string)[] = [];
  let i = 0;
  for (const m of at) {
    if (m.from < i) continue;
    out.push(text.slice(i, m.from), h("mark", { className: "mark", "data-key": m.key }, text.slice(m.from, m.to)));
    i = m.to;
  }
  return h("div", { className: "words" }, ...out, text.slice(i));
}
