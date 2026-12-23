// Reads the files a person drops on the board, inside the page: nothing is uploaded and nothing is installed. PDF,
// Word, Excel, PowerPoint, email and plain text become text the agent is given. Pages, slides and sheets are marked
// as [page 2], so a fact can say where it stands.

/** A sentence for the person: what is wrong with the file and what to do about it. */
export class FileProblem extends Error {}

export const MAX_FILE = 40 * 1024 * 1024;
const MAX_UNZIPPED = 60 * 1024 * 1024;
export const ACCEPT = ".pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.tsv,.eml,.html,.htm,.json,.log,.vtt,.srt";
const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";

export async function readFile(file: File): Promise<string> {
  if (file.size > MAX_FILE) throw new FileProblem("Larger than 40 MB. Split it, or keep only the pages that matter.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = tidy(await textOf(ext(file.name), bytes));
  if (!text) throw new FileProblem("There is no text in it.");
  return text;
}

async function textOf(kind: string, bytes: Uint8Array): Promise<string> {
  switch (kind) {
    case "pdf": return pdf(bytes);
    case "docx": return docx(await unzip(bytes));
    case "xlsx": case "xlsm": return xlsx(await unzip(bytes));
    case "pptx": return pptx(await unzip(bytes));
    case "eml": return email(bytes);
    case "html": case "htm": return html(decode(bytes));
    case "doc": case "xls": case "ppt": throw new FileProblem(`An old Office file. Save it as .${kind}x or PDF first.`);
    case "pages": case "numbers": case "key": throw new FileProblem("An Apple iWork file. Export it as PDF first.");
    case "rtf": case "odt": throw new FileProblem("Save it as Word (.docx) or PDF first.");
    case "png": case "jpg": case "jpeg": case "gif": case "webp": case "heic": case "tiff": case "tif":
      throw new FileProblem("A picture. Put it in a folder and use Read the folder below: your agent can look at it.");
  }
  const text = decode(bytes);
  // eslint-disable-next-line no-control-regex
  const odd = (text.slice(0, 4000).match(/[\u0000-\u0008\u000e-\u001f\ufffd]/g) ?? []).length;
  if (odd > 8) throw new FileProblem("Not a kind of file this app can read. Export it as PDF first.");
  return text;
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
  // A file of its own, fetched only when the first PDF is dropped: it is most of this microapp's weight.
  const at = "./pdf.js";
  const { pdfText } = (await import(at)) as typeof import("./pdf");
  let pages: string[];
  try { pages = await pdfText(bytes); }
  catch (e) {
    throw new FileProblem((e as Error)?.name === "PasswordException" ? "It has a password. Save a copy without one first." : "This PDF is damaged and could not be opened.");
  }
  if (pages.join("").replace(/\s/g, "").length < 20) throw new FileProblem("A scan, with no text in it. Put it in a folder and use Read the folder below: your agent can look at it.");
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
