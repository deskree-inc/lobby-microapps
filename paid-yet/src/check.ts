// Turns what the agent says about a file into an invoice. The agent only points: it says which line holds the amount,
// the date or the name. The app looks that line up in the file and reads the amount, the currency and the date off it
// itself. What isn't there, or doesn't agree, is a doubt the person sees, never a number they are shown as sure.
import { datesIn, orderIn, type Dated } from "./dates";
import type { Doc } from "./files";
import { find, same } from "./find";
import { type Invoice, type Kind, type Said, type SaidAmount, type SaidDate } from "./invoices";
import { against, AT_ONCE, dueDates, oddIssued, oddTerms, otherTerms, payments, sameDay, settle, tidy, totals } from "./lines";
import { currenciesIn, currencyOf, moneyIn, show } from "./money";

export type Told = Record<string, unknown>;
const text = (v: unknown, most = 200) => (typeof v === "string" ? v.replace(/[\s\u0000-\u001f]+/g, " ").trim().slice(0, most) : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
const part = (v: unknown): { value: string; quote: string } => {
  const o = typeof v === "object" && v !== null ? v as Told : { value: v };
  return { value: text(o["value"]), quote: text(o["quote"], 300) };
};
const KINDS: Record<string, Kind> = { invoice: "invoice", credit: "credit", quote: "quote", receipt: "receipt", other: "other" };
const INVOICE = /(?<!\p{L})(?:invoice|factura|rechnung|facture|fatura|fattura|factuur|faktura)(?!\p{L})/iu;

/** What an invoice's file says, checked against its words. */
export function check(doc: Doc, told: Told): Omit<Invoice, "id" | "path" | "size" | "modified" | "print" | "payments" | "reminded"> {
  const kind = KINDS[text(told["kind"]).toLowerCase()] ?? "other", odd: Invoice["odd"] = {}, whole = doc.text;
  const out: ReturnType<typeof check> = { kind, source: "text", odd, ...(doc.scan ? { scan: true } : {}) };
  const lang = text(told["lang"], 12);
  if (/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(lang)) out.lang = lang;
  /** The line the agent gave, as the file has it. */
  const line = (quote: string): string | undefined => { const at = quote ? find(whole, quote) : undefined; return at && whole.slice(at.from, at.to).replace(/\s*\|\s*|\s+/g, " ").trim(); };
  /** The whole of the file's lines that it stands in: "paid in full" may be cut out of "Not paid in full". */
  const around = (quote: string): string | undefined => { const at = quote ? find(whole, quote) : undefined; if (!at) return undefined; const to = whole.indexOf("\n", at.to - 1); return whole.slice(whole.lastIndexOf("\n", at.from) + 1, to < 0 ? undefined : to); };
  const word = (key: string): Said | undefined => {
    const p = part(told[key]);
    if (!p.value) return undefined;
    // A name or a number stands in the file by itself, whether or not the line around it was copied well.
    const quote = line(p.quote), own = line(p.value);
    if (quote && find(quote, p.value)) return { text: p.value, quote };
    return own ? { text: p.value, quote: own } : undefined;
  };

  const from = word("from"), customer = word("customer"), number = word("number");
  if (from) out.from = from;
  if (customer && !(from && same(from.text) === same(customer.text))) out.customer = customer;
  else if (part(told["customer"]).value) odd.customer = "The name your agent gave isn't in the file.";
  if (number && /\d/.test(number.text) && number.text.length <= 40) out.number = number;

  const amount = amountOf(whole, part(told["amount"]), line);
  if (typeof amount === "string") { if (amount) odd.amount = amount; }
  else {
    out.amount = amount;
    if (!amount.cur) odd.currency = currenciesIn(whole).length > 1 ? "It names more than one currency, and none beside the amount." : "It doesn't say in which currency.";
    if (kind === "invoice") { const odds = amount.value <= 0 ? "The amount is nothing, or less." : amount.odd ?? against(amount.value, whole); if (odds) odd.amount = odds; }
    delete amount.odd;
  }

  const order = orderIn(whole);
  if (order) out.order = order;
  const issued = dateOf(part(told["issued"]), line), due = dateOf(part(told["due"]), line);
  if (issued && typeof issued !== "string") out.issued = issued;
  // The app's own reading of the lines that say when it is due, held against the agent's.
  const said = dueDates(whole), sure = said.filter((d) => !d.loose), second = sure.find((d) => sure.some((e) => !sameDay(d.date, e.date)));
  if (typeof due === "string") odd.due = due;
  else if (due) {
    const own = said.find((d) => sameDay(d.date, due));
    out.due = !due.iso && own?.date.iso ? { ...due, iso: own.date.iso } : due;
    const other = own && issued && typeof issued === "object" && issued.iso && out.due.iso && !oddIssued(datesIn(issued.text)[0]!, around(part(told["issued"]).quote) ?? issued.quote, whole) ? otherTerms(whole, issued.iso, out.due.iso) : undefined;
    if (own?.less) odd.due = `It says “${own.line.slice(0, 100)}”. That day may only be for a discount.`;
    else if (other) odd.due = `It also says “${other}”, which is another day.`;
    if (said.length ? !own : true) odd.due = said.length ? `It also says “${said[0]!.line.slice(0, 100)}”.` : typeof issued === "object" && sameDay(issued, due) ? "The line your agent gave for the due date is the day it was sent." : `This app doesn't know the words for it: “${due.quote.slice(0, 100)}”.`;
  }
  const days = part(told["days"]), terms = days.value ? around(days.quote) : undefined, n = /^\d{1,3}$/.test(days.value) ? Number(days.value) : undefined;
  if (n !== undefined && terms && (n === 0 ? AT_ONCE.test(terms) : new RegExp(`(?<!\\d)${n}(?!\\d)`).test(terms))) {
    out.days = { n, text: terms, quote: tidy(terms) };
    const odds = due ? undefined : said.length ? `It also says “${said[0]!.line.slice(0, 100)}”.` : oddTerms(terms, n, whole) ?? (typeof issued === "object" ? oddIssued(datesIn(issued.text)[0]!, around(part(told["issued"]).quote) ?? issued.quote, whole) : undefined);
    if (odds) odd.due = odds;
  }
  if (second) { const first = sure.find((d) => !sameDay(d.date, second.date))!; odd.due = first.line === second.line ? `It gives more than one day: “${first.line}”.` : `It gives more than one day: “${first.line.slice(0, 80)}” and “${second.line.slice(0, 80)}”.`; }

  if (kind === "invoice") {
    // An invoice that prints its total and "Amount due 0.00" is paid, once another line says so.
    const none = out.amount && totals(whole).find((t) => (t.kind === "left" || t.kind === "due") && t.value === 0), settled = !!none && odd.amount?.includes(none.line);
    if (settled && !totals(whole).some((t) => t.value > out.amount!.value)) { delete odd.amount; odd.part = `It says “${none.line}”. If it's paid, say so.`; }
    const paid = payments(whole, odd.amount ? undefined : out.amount?.value, around(part(told["paid"]).quote));
    if (paid.part) { const m = paid.part.money; out.partLine = { text: m?.text ?? "", quote: paid.part.line, ...(m?.exact ? { value: Math.abs(m.value), cur: m.cur || (out.amount?.cur ?? "") } : {}) }; }
    else if (paid.all) delete odd.part, out.paidLine = { text: paid.all, quote: tidy(paid.all) };
    else if (paid.maybe) odd.part = `It says “${paid.maybe}”. If it's paid, say so.`;
  }
  const about = part(told["about"]);
  if (kind === "credit" && about.value && find(whole, about.value)) out.about = about.value;
  if (kind !== "invoice" && kind !== "credit" && INVOICE.test(whole)) out.named = true;
  return out;
}
function amountOf(whole: string, told: { value: string; quote: string }, line: (q: string) => string | undefined): (SaidAmount & { odd?: string }) | string {
  if (!told.value) return "";
  const quote = line(told.quote);
  if (!quote) return "The line your agent gave for the amount isn't in the file.";
  // The agent writes a plain number, 1200.00; the file has it in its own way.
  const all = moneyIn(quote), plain = /^-?\d+(?:\.\d{1,3})?$/.test(told.value) ? Math.round(Number(told.value) * 1000) : moneyIn(told.value)[0]?.value;
  const hit = all.findLast((m) => m.value === plain), other = hit ? undefined : all.findLast((m) => m.other !== undefined && m.other === plain);
  if (other) return { text: other.text, quote, value: other.other!, cur: settle(other.cur, other.value, whole), odd: `“${other.text}” can be read as ${(other.other! / 1000).toLocaleString("en")} or as ${(other.value / 1000).toLocaleString("en")}.` };
  if (!hit) return all.length ? `Your agent read ${told.value}, but the line says “${quote.slice(0, 100)}”.` : "There is no amount in the line your agent gave.";
  return { text: hit.text, quote, value: hit.value, cur: settle(hit.cur, hit.value, whole) };
}
function dateOf(told: { value: string; quote: string }, line: (q: string) => string | undefined): SaidDate | string | undefined {
  if (!told.value) return undefined;
  const quote = line(told.quote);
  if (!quote) return "The line your agent gave for the due date isn't in the file.";
  const all = datesIn(quote), hit: Dated | undefined = all.find((d) => d.iso === told.value) ?? all.find((d) => d.dmy === told.value || d.mdy === told.value) ?? (all.length === 1 && !all[0]!.iso ? all[0] : undefined);
  if (!hit) return all.length ? `Your agent read ${told.value}, but the line says “${quote.slice(0, 100)}”.` : `The due date is written in a way that can't be checked: “${quote.slice(0, 100)}”.`;
  return { text: hit.text, quote, ...(hit.iso ? { iso: hit.iso } : { dmy: hit.dmy!, mdy: hit.mdy! }) };
}

/** What the agent saw in a picture. Nothing in it can be looked up, so it waits for the person to compare. */
export function fromPicture(told: Told): ReturnType<typeof check> {
  const seen = (key: string): Said | undefined => { const v = part(told[key]).value; return v ? { text: v, quote: "" } : undefined; };
  const out: ReturnType<typeof check> = { kind: KINDS[text(told["kind"]).toLowerCase()] ?? "other", source: "picture", odd: {} };
  for (const k of ["from", "customer", "number"] as const) { const s = seen(k); if (s) out[k] = s; }
  const lang = text(told["lang"], 12);
  if (/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(lang)) out.lang = lang;
  const amount = part(told["amount"]).value, value = /^\d+(?:\.\d{1,3})?$/.test(amount) ? Math.round(Number(amount) * 1000) : undefined;
  if (value !== undefined) { const cur = currencyOf(text(told["currency"], 5)); out.amount = { text: show(value, cur), quote: "", value, cur }; }
  for (const k of ["issued", "due"] as const) { const d = part(told[k]).value, iso = datesIn(d)[0]?.iso; if (iso) out[k] = { text: d, quote: "", iso }; }
  const n = part(told["days"]).value;
  if (/^\d{1,3}$/.test(n)) out.days = { n: Number(n), text: n, quote: "" };
  return out;
}
