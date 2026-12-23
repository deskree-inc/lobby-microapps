// The text of a PDF, page by page, with Mozilla's PDF.js (Apache-2.0). A Lobby page cannot start a worker, so the
// worker's code is loaded in the page and PDF.js finds it on globalThis.
import * as worker from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;

export async function pdfText(data: Uint8Array): Promise<string[]> {
  const doc = await getDocument({ data, isEvalSupported: false, useWasm: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 } as Parameters<typeof getDocument>[0]).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n), { items } = await page.getTextContent();
    let out = "", y: number | undefined;
    for (const i of items) {
      if (!("str" in i)) continue;
      // A new height on the page is a new line, whether or not the file says so.
      const at = i.transform[5] as number;
      if (y !== undefined && Math.abs(at - y) > Math.max(2, i.height * 0.5) && i.str.trim() && !out.endsWith("\n")) out += "\n";
      out += i.str;
      if (i.hasEOL && !out.endsWith("\n")) out += "\n";
      if (i.str.trim()) y = at;
    }
    pages.push(out);
    page.cleanup();
  }
  await doc.loadingTask.destroy();
  return pages;
}
