// Dates as invoices print them, and days counted between them. 03/04/2026 is two dates until something says which part
// is the day: another date on the same invoices, the terms, or the person.

export type Order = "dmy" | "mdy";
/** A date in a text. `iso` when it can only be one day; otherwise what it is with the day first and with the month first. */
export type Dated = { text: string; from: number; to: number; iso?: string; dmy?: string; mdy?: string };

const MONTHS: Record<string, number> = {};
const names = [
  "january janvier januar enero janeiro gennaio januari jan ene janv gen",
  "february février fevrier februar febrero fevereiro febbraio februari feb fév fev févr",
  "march mars märz marz marzo março marco maart mar mär mrt",
  "april avril abril aprile apr avr abr",
  "may mai mayo maio maggio mei maj mag",
  "june juin juni junio junho giugno jun giu",
  "july juillet juli julio julho luglio jul juil lug",
  "august août aout agosto augustus augusti aug ago",
  "september septembre septiembre setiembre setembro settembre sep sept set",
  "october octobre oktober octubre outubro ottobre oct okt out ott",
  "november novembre noviembre novembro nov",
  "december décembre decembre dezember diciembre dezembro dicembre desember dec déc dez dic des",
];
names.forEach((l, i) => l.split(" ").forEach((n) => { MONTHS[n] = i + 1; }));
const MONTH = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");

export function isoOf(y: number, m: number, d: number): string | undefined {
  const year = y < 100 ? 2000 + y : y;
  if (year < 1990 || year > 2100 || m < 1 || m > 12 || d < 1) return undefined;
  const t = new Date(Date.UTC(year, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : undefined;
}

const FORMS: [RegExp, (m: RegExpMatchArray) => Omit<Dated, "text" | "from" | "to"> | undefined][] = [
  [/(?<![\d.])(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?![\d])/gu, (m) => one(isoOf(+m[1]!, +m[3]!, +m[4]!))],
  [/(\d{4})\s?[年년]\s?(\d{1,2})\s?[月월]\s?(\d{1,2})\s?[日일]/gu, (m) => one(isoOf(+m[1]!, +m[2]!, +m[3]!))],
  [new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th|er|º|°|\\.)?[\\s\\-./]*(?:de |of )?(${MONTH})(?!\\p{L})\\.?,?[\\s\\-./]*(?:de |del )?(\\d{4}|\\d{2})(?!\\d)`, "giu"), (m) => one(isoOf(+m[3]!, MONTHS[m[2]!.toLowerCase()]!, +m[1]!))],
  [new RegExp(`(?<!\\p{L})(${MONTH})\\.?[\\s\\-]*(\\d{1,2})(?:st|nd|rd|th)?,?[\\s\\-]+(\\d{4})(?!\\d)`, "giu"), (m) => one(isoOf(+m[3]!, MONTHS[m[1]!.toLowerCase()]!, +m[2]!))],
  [/(?<![\d.,/-])(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?![\d/]|[.,-]\d)/gu, (m) => {
    const dmy = isoOf(+m[4]!, +m[3]!, +m[1]!), mdy = isoOf(+m[4]!, +m[1]!, +m[3]!);
    // Dots are written with the day first; with slashes and dashes both happen.
    if (m[2] === "." || dmy === mdy) return one(dmy);
    return dmy && mdy ? { dmy, mdy } : dmy ? { iso: dmy, dmy } : mdy ? { iso: mdy, mdy } : undefined;
  }],
];
const one = (iso: string | undefined) => (iso ? { iso } : undefined);

export function datesIn(text: string): Dated[] {
  const found: Dated[] = [];
  for (const [form, read] of FORMS) for (const m of text.matchAll(form)) {
    const from = m.index!, to = from + m[0].length;
    if (found.some((f) => from < f.to && to > f.from)) continue;
    const d = read(m);
    if (d) found.push({ text: m[0], from, to, ...d });
  }
  return found.sort((a, b) => a.from - b.from);
}
/** Whether a text's own dates show which part comes first: "both" when they contradict each other. */
export function orderIn(text: string): Order | "both" | undefined {
  const seen = new Set(datesIn(text).flatMap((d) => (d.iso && d.dmy ? ["dmy" as const] : d.iso && d.mdy ? ["mdy" as const] : [])));
  return seen.size === 2 ? "both" : [...seen][0];
}

export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && isoOf(+s.slice(0, 4), +s.slice(5, 7), +s.slice(8)) === s;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export function showDay(day: string, lang?: string, style: "long" | "medium" = "medium"): string {
  let l: string | undefined;
  try { l = lang ? Intl.getCanonicalLocales(lang)[0] : undefined; } catch { /* a language tag that is none: the person's own */ }
  return new Intl.DateTimeFormat(l, { dateStyle: style, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}
