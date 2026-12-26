// Reads the notes inside the page: nothing is uploaded and nothing is installed. PDF, Word, PowerPoint, web pages and
// plain text become text the agent is given. Pages and slides are marked as [page 2], so a question can say where its
// line stands. The readers are the Evidence board's (../evidence-board/src/files.ts).

/** A sentence for the person: what is wrong with the file and what to do about it. */
export class FileProblem extends Error {}

const MAX_UNZIPPED = 60 * 1024 * 1024;
const TEXT = new Set(["txt", "md", "markdown", "tex", "org", "rst", "csv", "tsv"]);
const READS = new Set(["pdf", "docx", "pptx", "html", "htm", ...TEXT]);
const PICTURES = new Set(["png", "jpg", "jpeg", "heic", "webp", "tif", "tiff", "gif"]);
const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
export const reads = (name: string) => READS.has(ext(name));
export const isPicture = (name: string) => PICTURES.has(ext(name));

export async function textOf(name: string, bytes: Uint8Array): Promise<string> {
  const text = tidy(await opened(ext(name), bytes));
  if (!text) throw new FileProblem("There is no text in it.");
  return text;
}
async function opened(kind: string, bytes: Uint8Array): Promise<string> {
  switch (kind) {
    case "pdf": return pdf(bytes);
    case "docx": return docx(await unzip(bytes));
    case "pptx": return pptx(await unzip(bytes));
    case "html": case "htm": return html(decode(bytes));
  }
  return decode(bytes);
}

const tidy = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

export function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

// ---- PDF -------------------------------------------------------------------------------------------------------------

async function pdf(bytes: Uint8Array): Promise<string> {
  // A file of its own, fetched only when the first PDF is read: it is most of this microapp's weight.
  const at = "./pdf.js";
  const { pdfText } = (await import(at)) as typeof import("./pdf");
  let pages: string[];
  try { pages = await pdfText(bytes); }
  catch (e) {
    throw new FileProblem((e as Error)?.name === "PasswordException" ? "It has a password. Save a copy without one first." : "This PDF is damaged and could not be opened.");
  }
  if (pages.join("").replace(/\s/g, "").length < 20) throw new FileProblem("A scan, with no text in it. Recall can only read PDFs whose text you can select.");
  return pages.map((p, i) => `[page ${i + 1}]\n${p}`).join("\n\n");
}

// ---- Office files: a zip of XML --------------------------------------------------------------------------------------

type Zip = { names: string[]; read(name: string): Promise<string | undefined> };

export async function unzip(bytes: Uint8Array): Promise<Zip> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), damaged = new FileProblem("This file is damaged, or has a password, and could not be opened.");
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw damaged;
  const files = new Map<string, { method: number; size: number; at: number }>();
  try {
    let p = v.getUint32(end + 16, true);
    for (let i = v.getUint16(end + 10, true); i > 0; i--) {
      if (v.getUint32(p, true) !== 0x02014b50) throw damaged;
      const nameLen = v.getUint16(p + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      files.set(name, { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
  } catch { throw damaged; }
  let total = 0;
  return {
    names: [...files.keys()],
    async read(name) {
      const f = files.get(name);
      if (!f) return undefined;
      try {
        const start = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
        const packed = bytes.subarray(start, start + f.size);
        if (f.method === 0) return decode(packed);
        if (f.method !== 8) throw damaged;
        const parts: Uint8Array[] = [];
        const reader = new Blob([packed as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        for (let r = await reader.read(); !r.done; r = await reader.read()) {
          total += r.value.length;
          if (total > MAX_UNZIPPED) { void reader.cancel(); throw new FileProblem("Too large once opened. Keep only the part that matters."); }
          parts.push(r.value);
        }
        return decode(new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer()));
      } catch (e) { throw e instanceof FileProblem ? e : damaged; }
    },
  };
}

const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const all = (n: Document | Element, local: string) => [...n.getElementsByTagNameNS("*", local)];
const kids = (n: Element, local: string) => [...n.children].filter((c) => c.localName === local);

async function docx(zip: Zip): Promise<string> {
  const main = await zip.read("word/document.xml");
  if (main === undefined) throw new FileProblem("This is not a Word document.");
  const parts = [main, await zip.read("word/footnotes.xml")].filter((s) => s !== undefined);
  return parts.map((s) => blocks(xml(s).documentElement)).join("\n");
}
// Paragraphs as lines, and a table's row as one line with a bar between cells. Text Word marks as deleted is left out.
function blocks(n: Element): string {
  return [...n.children].map((c) => {
    if (c.localName === "p") return `${runs(c)}\n`;
    if (c.localName === "tr") return `${all(c, "tc").map((t) => blocks(t).trim().replace(/\n+/g, " ")).join(" | ")}\n`;
    return blocks(c);
  }).join("");
}
function runs(n: Element): string {
  return [...n.children].map((c) => {
    switch (c.localName) {
      case "t": return c.textContent ?? "";
      case "tab": return " ";
      case "br": case "cr": return "\n";
      case "del": case "pPr": case "rPr": case "Fallback": return "";
      default: return runs(c);
    }
  }).join("");
}

async function pptx(zip: Zip): Promise<string> {
  const slides = zip.names.flatMap((n) => { const m = /^ppt\/slides\/slide(\d+)\.xml$/.exec(n); return m ? [Number(m[1])] : []; }).sort((a, b) => a - b);
  const out: string[] = [];
  for (const n of slides) {
    const doc = xml((await zip.read(`ppt/slides/slide${n}.xml`)) ?? "<x/>");
    out.push(`[slide ${n}]\n${all(doc, "p").map((p) => all(p, "t").map((t) => t.textContent).join("")).filter(Boolean).join("\n")}`);
  }
  return out.join("\n\n");
}


// ---- web pages ----------------------------------------------------------------------------------------------------

function html(s: string): string {
  const doc = new DOMParser().parseFromString(s, "text/html");
  doc.querySelectorAll("script,style,noscript,template").forEach((e) => e.remove());
  doc.querySelectorAll("p,div,li,tr,h1,h2,h3,h4,h5,h6,br,section,blockquote").forEach((e) => e.after("\n"));
  doc.querySelectorAll("td,th").forEach((e) => e.after(" "));
  return (doc.body?.textContent ?? "").replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n");
}
