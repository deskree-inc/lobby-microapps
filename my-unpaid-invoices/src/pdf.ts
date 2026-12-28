// The text of a PDF as it is laid out, and its pages drawn, with Mozilla's PDF.js (Apache-2.0). A Lobby page cannot
// start a worker, so the worker's code is loaded in the page and PDF.js finds it on globalThis.
// An invoice is a form: "Total due" stands at the left and its amount far to the right. So a line here is what stands at
// one height on the page, with " | " where there is a wide gap, and every piece keeps its place, to be marked there.
import * as worker from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;

/** A piece of text: where it is in the page's text, and on the page, in points from the top left. */
export type Piece = { from: number; to: number; x: number; y: number; w: number; h: number };
export type Page = { text: string; pieces: Piece[]; width: number; height: number };
export type Pdf = { pages: Page[]; scan: boolean; draw(n: number, canvas: HTMLCanvasElement, width: number): Promise<void>; close(): void };
/** More than an invoice has. A longer one is said to be so, never read in part. */
export const MAX_PAGES = 40;

export async function openPdf(data: Uint8Array): Promise<Pdf> {
  // (fonts are drawn as shapes: a Lobby page takes no font from a file it read. One the PDF only names is the system's.)
  const doc = await getDocument({ data, isEvalSupported: false, useWasm: false, isImageDecoderSupported: false, disableFontFace: true, useSystemFonts: true, verbosity: 0 } as Parameters<typeof getDocument>[0]).promise;
  if (doc.numPages > MAX_PAGES) { const n = doc.numPages; void doc.loadingTask.destroy(); throw Object.assign(new Error(`It has ${n} pages.`), { name: "TooLong" }); }
  const pages: Page[] = [];
  let scan = false;
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), { items } = await page.getTextContent();
    const [a, b, c, d, e, f] = view.transform as [number, number, number, number, number, number];
    type Bit = { s: string; x: number; y: number; w: number; h: number };
    const bits: Bit[] = [], turned: string[] = [];
    for (const i of items) {
      if (!("str" in i) || !i.str.trim()) continue;
      const [ta, tb, , , tx, ty] = i.transform as number[] as [number, number, number, number, number, number];
      const angle = Math.atan2(b * ta + d * tb, a * ta + c * tb);
      if (Math.abs(angle) > 0.05) { turned.push(i.str); continue; }
      const h = i.height || Math.hypot(ta, tb);
      const bit = { s: i.str, x: a * tx + c * ty + e, y: b * tx + d * ty + f, w: i.width, h };
      // (text printed twice for a bold look is there once)
      if (!bits.some((o) => o.s === bit.s && Math.abs(o.x - bit.x) < 1.5 && Math.abs(o.y - bit.y) < 1.5)) bits.push(bit);
    }
    pages.push({ ...lay(bits, turned), width: view.width, height: view.height });
    // Words nobody sees, over a picture, are what a scanner thinks it read.
    const ops = await page.getOperatorList();
    if (ops.fnArray.some((fn, i) => fn === OPS.setTextRenderingMode && (ops.argsArray[i] as number[] | null)?.[0] === 3)) scan = true;
    page.cleanup();
  }
  return {
    pages, scan,
    async draw(n, canvas, width) {
      const page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: width / base.width });
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport } as Parameters<typeof page.render>[0]).promise;
    },
    close: () => void doc.loadingTask.destroy(),
  };
}

function lay(bits: { s: string; x: number; y: number; w: number; h: number }[], turned: string[]): { text: string; pieces: Piece[] } {
  const lines: { y: number; h: number; bits: typeof bits }[] = [];
  for (const bit of [...bits].sort((p, q) => p.y - q.y)) {
    const line = lines.findLast((l) => Math.abs(l.y - bit.y) < Math.max(1.5, Math.min(l.h, bit.h) * 0.4));
    if (line) { line.bits.push(bit); line.h = Math.max(line.h, bit.h); } else lines.push({ y: bit.y, h: bit.h, bits: [bit] });
  }
  let text = "";
  const pieces: Piece[] = [];
  for (const line of lines) {
    if (text) text += "\n";
    let end: number | undefined;
    for (const bit of line.bits.sort((p, q) => p.x - q.x)) {
      const gap = end === undefined ? 0 : bit.x - end;
      if (end !== undefined) text += gap > Math.max(9, bit.h * 1.3) ? " | " : gap > bit.h * 0.12 && !/\s$/.test(text) && !/^\s/.test(bit.s) ? " " : "";
      pieces.push({ from: text.length, to: text.length + bit.s.length, x: bit.x, y: bit.y - bit.h * 0.82, w: bit.w, h: bit.h * 1.08 });
      text += bit.s;
      end = bit.x + bit.w;
    }
  }
  if (turned.length) text += `\n${turned.join(" ")}`;
  return { text, pieces };
}
