// Amounts and currencies as an invoice prints them. A value is a whole number of thousandths, so sums are exact.
// Two currencies are never one: a sign that several countries share, such as $, stays a currency of its own until the
// invoice or the person says which it is.
import { datesIn } from "./dates";

/** `other`: what 1.234 is when its point marks decimals and not thousands, or the other way round. `exact`: it has cents or
 *  a currency beside it. */
export type Money = { value: number; other?: number; cur: string; text: string; from: number; to: number; exact: boolean };

/** Signs that mean one currency. */
const SIGNS: Record<string, string> = {
  "€": "EUR", "£": "GBP", "₹": "INR", "₩": "KRW", "₪": "ILS", "₺": "TRY", "₴": "UAH", "₫": "VND", "₱": "PHP", "฿": "THB", "₦": "NGN", "₵": "GHS", "₸": "KZT", "zł": "PLN", "Kč": "CZK",
  "US$": "USD", "U$S": "USD", "C$": "CAD", "CA$": "CAD", "A$": "AUD", "AU$": "AUD", "NZ$": "NZD", "HK$": "HKD", "S$": "SGD", "MX$": "MXN", "R$": "BRL", "NT$": "TWD", "B/.": "PAB", "S/": "PEN", "RM": "MYR", "Rp": "IDR", "Fr.": "CHF", R: "ZAR", Dhs: "AED", "Rs.": "Rs", "kr.": "kr", Kr: "kr",
};
/** Signs that several currencies share, with the ones each may be. */
export const SHARED: Record<string, string[]> = {
  $: ["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "MXN", "ARS", "CLP", "COP", "UYU", "TWD"], "¥": ["JPY", "CNY"], kr: ["SEK", "NOK", "DKK", "ISK"], Rs: ["INR", "PKR", "LKR", "NPR"],
};
const CODES = ["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "CHF", "JPY", "CNY", "SEK", "NOK", "DKK", "ISK", "PLN", "CZK", "HUF", "RON", "BGN", "TRY", "UAH", "GEL", "ILS", "AED", "SAR", "QAR", "KWD", "BHD", "OMR", "JOD", "EGP", "MAD", "TND", "ZAR", "NGN", "KES", "GHS", "UGX", "TZS", "INR", "PKR", "LKR", "NPR", "BDT", "SGD", "MYR", "IDR", "THB", "VND", "PHP", "KRW", "TWD", "HKD", "KZT", "MXN", "BRL", "ARS", "CLP", "COP", "PEN", "UYU", "PAB", "CRC", "GTQ", "DOP", "XOF", "XAF"];
const THREE = new Set(["KWD", "BHD", "OMR", "JOD", "TND"]);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const marks = [...Object.keys(SIGNS), ...Object.keys(SHARED)].sort((a, b) => b.length - a.length).map(esc).join("|");
const MARK = `(?<![\\p{L}])(?:${CODES.join("|")})(?![\\p{L}])|(?<![\\p{L}])(?:${marks})`;
const NUMBER = String.raw`\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,'’]\d+)*`;
const ONE = new RegExp(`(?:(${MARK})[ \\u00a0]{0,2})?(?:(${MARK})[ \\u00a0]{0,2})?([-−–(]?[ ]?)(?:(${MARK})[ \\u00a0]{0,2})?(?<![\\d.,'’])(${NUMBER})(?:[.,][-–]{1,2})?(\\)?)(?:[ \\u00a0]{0,2}(${MARK})(?!\\d))?`, "gu");

export const currencyOf = (mark: string): string => (CODES.includes(mark) ? mark : (SIGNS[mark] ?? mark));
export const isShared = (cur: string): boolean => cur in SHARED;

/** The number in 1,234.50, 1.234,50, 1 234,50, 1'234.50 or 12,34,567.00. With one mark and three digits after it, as in
 *  1.234, it is thousands, or decimals in a currency that has three of them; `other` is the other reading. */
export function parseNumber(s: string, cur = ""): { value: number; other?: number } | undefined {
  const t = s.replace(/[ \u00a0\u202f'’]/g, "");
  if (!/^\d+(?:[.,]\d+)*$/.test(t)) return undefined;
  const dot = t.lastIndexOf("."), comma = t.lastIndexOf(","), last = Math.max(dot, comma);
  const grouped = (x: string, sep: string) => { const [first, ...rest] = x.split(sep); return first!.length <= 3 && rest.at(-1)!.length === 3 && (rest.every((g) => g.length === 3) || rest.slice(0, -1).every((g) => g.length === 2)); };
  const of = (whole: string, part = "") => Number(whole.replace(/[.,]/g, "")) * 1000 + Number(part.padEnd(3, "0") || 0);
  let value = of(t), other: number | undefined;
  if (dot >= 0 && comma >= 0) {
    const sep = t[last] === "." ? "," : ".", whole = t.slice(0, last), part = t.slice(last + 1);
    if (whole.includes(t[last]!) || !grouped(whole, sep) || part.length > 3) return undefined;
    value = of(whole, part);
  } else if (last >= 0) {
    const sep = t[last]!, after = t.length - last - 1, cents = () => of(t.slice(0, last), t.slice(last + 1));
    if (t.indexOf(sep) !== last) { if (!grouped(t, sep)) return undefined; }
    else if (after === 3 && last <= 3 && t[0] !== "0") { if (THREE.has(cur)) { other = value; value = cents(); } else other = cents(); }
    else if (after <= 3) value = cents();
    else return undefined;
  }
  return Number.isSafeInteger(value) ? { value, ...(other === undefined ? {} : { other }) } : undefined;
}
/** An amount the person typed. One that can be read two ways is not guessed, so they write it with its cents. */
export function typed(s: string, cur: string): number | undefined {
  const n = parseNumber(s.trim(), cur);
  return !n || n.value <= 0 || (n.other !== undefined && !(THREE.has(cur) && s.includes("."))) ? undefined : n.value;
}

/** Every amount in a text. Dates and percentages are not amounts. */
export function moneyIn(text: string): Money[] {
  let plain = text;
  for (const d of datesIn(text)) plain = plain.slice(0, d.from) + "\u0001".repeat(d.to - d.from) + plain.slice(d.to);
  const found: Money[] = [];
  for (const m of plain.matchAll(ONE)) {
    const after = plain.slice(m.index + m[0].length);
    // (part of a word, a code or a percentage)
    if (/^\s?%/.test(after) || /^[\p{L}\d]/u.test(after) || (!/^\s/.test(m[0]) && /[\p{L}\d#/]$/u.test(plain.slice(0, m.index)))) continue;
    const said = [m[1], m[2], m[4], m[7]].filter((x) => x !== undefined), cur = currencyOf(said.find((x) => CODES.includes(x)) ?? said[0] ?? "");
    const n = parseNumber(m[5]!, cur);
    if (!n) continue;
    const less = /[-−–]/.test(m[3]!) || (m[3]!.startsWith("(") && m[6] === ")");
    let raw = m[0], from = m.index;
    if (!less) { const lead = /^[-−–(\s]+/.exec(raw)?.[0].length ?? 0; raw = raw.slice(lead); from += lead; }
    raw = raw.trimEnd();
    found.push({ value: less ? -n.value : n.value, ...(n.other === undefined ? {} : { other: less ? -n.other : n.other }), cur, text: raw, from, to: from + raw.length, exact: (cur !== "" || /[.,]\d{1,2}$/.test(m[5]!)) });
  }
  return found;
}

/** Every currency an invoice names beside an amount, or with `any`, every code in it. */
export function currenciesIn(text: string, any = false): string[] {
  return [...new Set([...moneyIn(text).map((m) => m.cur).filter(Boolean), ...(any ? [...text.matchAll(new RegExp(`(?<!\\p{L})(?:${CODES.join("|")})(?!\\p{L})`, "gu"))].map((m) => m[0]) : [])])];
}

/** A language tag Intl takes, or none: then it is the person's own. */
export const tag = (lang?: string): string | undefined => { try { return lang ? Intl.getCanonicalLocales(lang)[0] : undefined; } catch { return undefined; } };
export function show(value: number, cur: string, lang?: string): string {
  const n = value / 1000, digits = value % 10 ? 3 : value % 1000 ? 2 : 0, l = tag(lang);
  if (/^[A-Z]{3}$/.test(cur)) {
    const sign = new Intl.NumberFormat(l, { style: "currency", currency: cur }).formatToParts(1).find((x) => x.type === "currency")?.value ?? "";
    // US dollars are $ to an American, and then look like the $ nobody has explained. They keep their code instead.
    const o = { style: "currency", currency: cur, ...(isShared(sign) ? { currencyDisplay: "code" as const } : {}) } as const, usual = new Intl.NumberFormat(l, o).resolvedOptions().minimumFractionDigits ?? 2;
    return new Intl.NumberFormat(l, digits > usual ? { ...o, minimumFractionDigits: digits } : o).format(n);
  }
  const s = new Intl.NumberFormat(l, { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(n);
  return !cur ? s : cur === "$" || cur === "¥" ? `${cur}${s}` : `${s} ${cur}`;
}
