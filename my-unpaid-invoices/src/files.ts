// Reads the invoices inside the page: nothing is uploaded and nothing is installed. PDF, Word, Excel, web pages, email
// and plain text become text the agent is given, in which the app then looks up every line the agent quotes. The Office
// and email readers are the Evidence board's (../evidence-board/src/files.ts).
import type { Pdf } from "./pdf";

/** A sentence for the person: what is wrong with the file and what to do about it. */
export class FileProblem extends Error {}

export const MAX_FILE = 10 * 1024 * 1024;
const MAX_UNZIPPED = 60 * 1024 * 1024;
const TEXT = new Set(["txt", "md", "csv", "tsv"]);
const READS = new Set(["pdf", "docx", "xlsx", "xlsm", "html", "htm", "eml", ...TEXT]);
const PICTURES = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
const NAMED = new Set(["heic", "tif", "tiff", "doc", "xls", "rtf", "odt", "ods", "pages", "numbers", "msg"]);
const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
/** How a file is read: its words by the app, its picture by the agent, or not at all, with why. Other files are no business of ours. */
export const howRead = (name: string): "text" | "picture" | "no" | undefined => { const e = ext(name); return READS.has(e) ? "text" : PICTURES.has(e) ? "picture" : NAMED.has(e) ? "no" : undefined; };
export const mime = (name: string) => ({ png: "image/png", webp: "image/webp", gif: "image/gif" })[ext(name)] ?? "image/jpeg";
export function whyNot(name: string): string {
  const e = ext(name);
  if (e === "heic" || e === "tif" || e === "tiff") return "This kind of picture can't be opened here. Save it as JPG or PDF.";
  if (e === "doc" || e === "xls") return `An old Office file. Save it as .${e}x or PDF.`;
  return "This kind of file can't be read here. Save it as PDF.";
}

/** A file's words. A PDF also has its pages, to mark a line where it stands. `scan`: a computer read the words off a picture. */
export type Doc = { name: string; text: string; pdf?: Pdf; starts?: number[]; scan?: boolean };

/** Reads one file. A PDF with no words in it comes back with its pages and an empty text. */
export async function readFile(name: string, bytes: Uint8Array): Promise<Doc> {
  if (ext(name) === "pdf") {
    const pdf = await openAs(bytes);
    if (pdf.pages.map((p) => p.text).join("").replace(/\s/g, "").length < 20) return { name, text: "", pdf, starts: [], scan: true };
    const starts: number[] = [];
    let text = "";
    for (const [i, p] of pdf.pages.entries()) { text += `${i ? "\n\n" : ""}[page ${i + 1}]\n`; starts.push(text.length); text += p.text; }
    return { name, text, pdf, starts, scan: pdf.scan };
  }
  const text = tidy(await opened(ext(name), bytes));
  if (!text) throw new FileProblem("There is nothing in it.");
  return { name, text };
}
async function openAs(bytes: Uint8Array): Promise<Pdf> {
  // A file of its own, fetched only when the first PDF is read: it is most of this microapp's weight.
  const at = "./pdf.js";
  const { openPdf } = (await import(at)) as typeof import("./pdf");
  try { return await openPdf(bytes); }
  catch (e) { throw new FileProblem((e as Error)?.name === "TooLong" ? `${(e as Error).message} Only shorter ones are read.` : (e as Error)?.name === "PasswordException" ? "It has a password. Save a copy without one." : "This PDF is damaged and could not be opened."); }
}
async function opened(kind: string, bytes: Uint8Array): Promise<string> {
  switch (kind) {
    case "docx": return docx(await unzip(bytes));
    case "xlsx": case "xlsm": return xlsx(await unzip(bytes));
    case "html": case "htm": return html(decode(bytes));
    case "eml": return email(bytes);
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
  // (a letterhead, with who the invoice is from, stands in the header or the footer)
  const around = await Promise.all(zip.names.filter((n) => /^word\/(?:header|footer)\d*\.xml$/.test(n)).sort().reverse().map((n) => zip.read(n)));
  const parts = [...around, main].filter((s) => s !== undefined);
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

const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
async function xlsx(zip: Zip): Promise<string> {
  const book = await zip.read("xl/workbook.xml");
  if (book === undefined) throw new FileProblem("This is not an Excel workbook.");
  const strings = all(xml((await zip.read("xl/sharedStrings.xml")) ?? "<x/>"), "si").map((s) => all(s, "t").filter((t) => t.parentElement?.localName !== "rPh").map((t) => t.textContent).join(""));
  const styles = xml((await zip.read("xl/styles.xml")) ?? "<x/>");
  const own = new Map(all(styles, "numFmt").map((f) => [Number(f.getAttribute("numFmtId")), f.getAttribute("formatCode") ?? ""]));
  const isDate = all(styles, "cellXfs").flatMap((x) => kids(x, "xf")).map((x) => {
    const id = Number(x.getAttribute("numFmtId")), code = own.get(id);
    return code === undefined ? DATE_IDS.has(id) : /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));
  });
  const from1904 = /^(1|true)$/.test(all(xml(book), "workbookPr")[0]?.getAttribute("date1904") ?? "");
  const rels = new Map(all(xml((await zip.read("xl/_rels/workbook.xml.rels")) ?? "<x/>"), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  const out: string[] = [];
  for (const sheet of all(xml(book), "sheet")) {
    const id = [...sheet.attributes].find((a) => a.localName === "id" && a.name !== "id")?.value ?? "";
    const target = rels.get(id) ?? "", path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    const body = await zip.read(path);
    if (body === undefined) continue;
    const rows = all(xml(body), "row").map((r) => kids(r, "c").map((c) => {
      const v = kids(c, "v")[0]?.textContent ?? "";
      switch (c.getAttribute("t")) {
        case "s": return strings[Number(v)] ?? "";
        case "inlineStr": return all(c, "t").map((t) => t.textContent).join("");
        case "b": return v === "1" ? "TRUE" : "FALSE";
        case "str": case "e": case "d": return v;
      }
      if (v === "") return "";
      const n = Number(v);
      if (isDate[Number(c.getAttribute("s") ?? 0)] && n >= 1) return new Date(Math.round((n + (from1904 ? 1462 : 0) - 25569) * 86400) * 1000).toISOString().slice(0, 16).replace("T00:00", "").replace("T", " ");
      return String(Number(n.toPrecision(15)));
    }).map((s) => s.trim()).filter(Boolean).join(" | ")).filter(Boolean);
    if (rows.length) out.push(`[sheet ${(sheet.getAttribute("name") ?? "").replace(/[\]\n]/g, " ").slice(0, 60)}]\n${rows.join("\n")}`);
  }
  return out.join("\n\n");
}

// ---- web pages and email ---------------------------------------------------------------------------------------------

function html(s: string): string {
  const doc = new DOMParser().parseFromString(s, "text/html");
  doc.querySelectorAll("script,style,noscript,template").forEach((e) => e.remove());
  doc.querySelectorAll("p,div,li,tr,h1,h2,h3,h4,h5,h6,br,section,blockquote").forEach((e) => e.after("\n"));
  doc.querySelectorAll("td,th").forEach((e) => e.after(" "));
  return (doc.body?.textContent ?? "").replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n");
}

const latin = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const raw = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const charset = (label: string | undefined, b: Uint8Array) => { try { return new TextDecoder(label ?? "utf-8").decode(b); } catch { return decode(b); } };
const unquote = (s: string) => s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
const words = (s: string) => s.replace(/\?=\s+=\?/g, "?==?").replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_, set: string, how: string, t: string) => {
  try { return charset(set, raw(how.toLowerCase() === "b" ? atob(t) : unquote(t.replace(/_/g, " ")))); } catch { return t; }
});

export function email(bytes: Uint8Array): string {
  type Part = { type: string; text: string };
  const cut = (s: string): [Map<string, string>, string] => {
    const m = /\r?\n\r?\n/.exec(s), head = (m ? s.slice(0, m.index) : s).replace(/\r?\n[ \t]+/g, " ");
    return [new Map(head.split(/\r?\n/).flatMap((l) => { const i = l.indexOf(":"); return i > 0 ? [[l.slice(0, i).toLowerCase(), l.slice(i + 1).trim()] as [string, string]] : []; })), m ? s.slice(m.index + m[0].length) : ""];
  };
  const open = (s: string, depth: number): Part[] => {
    const [h, body] = cut(s), type = h.get("content-type") ?? "text/plain";
    const edge = /boundary="?([^";]+)"?/i.exec(type)?.[1];
    if (/^multipart\//i.test(type) && edge && depth < 8) return body.split(`--${edge}`).slice(1).filter((p) => !p.startsWith("--")).flatMap((p) => open(p.replace(/^\r?\n/, ""), depth + 1));
    if (!/^text\/(plain|html)/i.test(type) || /^attachment/i.test(h.get("content-disposition") ?? "")) return [];
    const how = (h.get("content-transfer-encoding") ?? "").toLowerCase();
    let bin = body;
    try { if (how === "base64") bin = atob(body.replace(/\s/g, "")); else if (how === "quoted-printable") bin = unquote(body); } catch { return []; }
    return [{ type: /html/i.test(type) ? "html" : "plain", text: charset(/charset="?([^";\s]+)"?/i.exec(type)?.[1], raw(bin)) }];
  };
  const s = latin(bytes), [head] = cut(s), parts = open(s, 0), plain = parts.filter((p) => p.type === "plain");
  const body = plain.length ? plain.map((p) => p.text).join("\n") : parts.map((p) => html(p.text)).join("\n");
  return `${["From", "To", "Date", "Subject"].flatMap((k) => { const v = head.get(k.toLowerCase()); return v ? [`${k}: ${words(v)}`] : []; }).join("\n")}\n\n${body}`;
}
