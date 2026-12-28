// What the app knows of each invoice, and what it makes of it. Every value keeps the line of the file it was read from.
// What is owed is worked out afresh each time it is shown: from the values, what the person said, and today's date.
import { addDays, daysBetween, showDay, type Order } from "./dates";
import { akin, plainName, same } from "./find";
import { isShared, SHARED, show } from "./money";

/** A value as the file prints it, and the line it stands in. */
export type Said = { text: string; quote: string };
export type SaidAmount = Said & { value: number; cur: string };
/** A date that can be two days keeps both, with the day first and with the month first. */
export type SaidDate = Said & { iso?: string; dmy?: string; mdy?: string };
export type Kind = "invoice" | "credit" | "quote" | "receipt" | "other";

export type Invoice = {
  id: string;
  /** Where the file is in the folder; "" for one entered by hand. */
  path: string; size: number; modified: number; print: string; gone?: boolean;
  kind: Kind; lang?: string;
  /** text: the app read the file's words. picture: the agent looked at it, so nothing in it could be looked up. hand: the person entered it. */
  source: "text" | "picture" | "hand";
  /** The words of this file are what a scanner made of a picture. */
  scan?: boolean;
  from?: Said; customer?: Said; number?: Said; amount?: SaidAmount; issued?: SaidDate; due?: SaidDate; days?: Said & { n: number };
  /** The file says it was paid, in full or a part. */
  paidLine?: Said; partLine?: Said & { value?: number; cur?: string };
  /** The invoice a credit note is for. */
  about?: string;
  /** What this file's own dates show about which part comes first. */
  order?: Order | "both";
  /** What did not add up when the file was read, by field. */
  odd: Partial<Record<Field, string>>;
  /** It has the word invoice in it, though the agent says it is none. */
  named?: boolean;
  /** What the person said. It goes before what the file says. */
  fix?: Fix;
  payments: { on: string; value: number }[];
  /** The day the person marked it paid, or false when they said it is not, whatever the file or folder says. */
  paid?: string | false;
  out?: boolean; mine?: boolean; reminded: string[];
  /** Its file held another invoice before, one the person had done something with. */
  instead?: string;
};
export type Fix = { customer?: string; number?: string; value?: number; cur?: string; due?: string; /** the person looked at it and it is right */ seen?: boolean; /** the credit notes they had seen by then */ credits?: string[] };
export type Field = "amount" | "due" | "customer" | "from" | "copy" | "credit" | "part" | "picture" | "currency";
export type Settings = {
  /** The names the person's own invoices are from, as compared; "" stands for invoices that name nobody. */
  me?: string[];
  /** The senders the person said they are not. */
  others?: string[];
  order?: Order;
  /** What a shared sign such as $ means on the person's invoices. */
  signs?: Record<string, string>;
  tell?: boolean; told?: string;
};
export type Doubt = { field: Field; text: string; /** the two days a date may be */ either?: [string, string] };
export type State = "overdue" | "coming" | "check" | "paid" | "aside";
export type Row = {
  inv: Invoice; state: State; customer: string; number: string;
  value?: number; left?: number; cur: string; issued?: string; due?: string;
  /** How the due date is known. */
  how?: "says" | "terms" | "you";
  /** Days past the due date; below 0 before it. */
  late: number;
  doubts: Doubt[];
  /** Why it is paid or set aside. */
  why: string;
  copies: string[];
  /** The credit notes that may take something off it. */
  credits: string[];
};

const PAID_FOLDER = /(?:^|\/)(?:_|\d+[-_. ]*)?(?:paid|pagad[ao]s?|pag[ao]s?|cobrad[ao]s?|pay[ée]e?s?|bezahlt|pagat[ei]|betaald|betalt|betald[ae]?)(?=\/)/iu;
export const inPaidFolder = (path: string) => PAID_FOLDER.test(path.normalize("NFC"));
export const fileOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const KINDS: Record<Kind, string> = { invoice: "An invoice", credit: "A credit note", quote: "A quote or an order, not an invoice", receipt: "A receipt, already paid", other: "Not an invoice" };

/** Which part comes first in dates, from all the person's invoices together, when none of them says otherwise. */
export function orderOf(all: readonly Invoice[]): Order | undefined {
  const seen = new Set(all.flatMap((i) => (i.order ? [i.order] : [])));
  return seen.size === 1 && !seen.has("both") ? [...seen][0] as Order : undefined;
}
function dayFrom(d: SaidDate | undefined, order: Order | undefined): string | undefined {
  return d && (d.iso ?? (order ? d[order] : undefined));
}

/** Who sent each invoice the folder holds, to ask the person which of them they are. */
export function senders(all: readonly Invoice[]): { key: string; name: string; count: number }[] {
  const by = new Map<string, { key: string; name: string; count: number }>();
  for (const i of all) {
    if (i.kind !== "invoice" || i.source === "hand" || i.out) continue;
    const name = i.from?.text ?? "", key = plainName(name), s = by.get(key) ?? { key, name, count: 0 };
    s.count++;
    by.set(key, s);
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}
/** Whether the person still has to say which of the senders they are. It is asked for one sender too: a folder may hold
 *  only bills to them, and those are not owed to them. */
export const mustAsk = (all: readonly Invoice[], set: Settings) => !set.me && senders(all).length > 0;

export function rows(all: readonly Invoice[], set: Settings, today: string): Row[] {
  const me = set.me, folder = set.order ?? orderOf(all.filter((i) => i.kind === "invoice" && (!me || me.includes(plainName(i.from?.text ?? "")))));
  const out = all.map((i) => one(i, set, folder, today));

  // The same invoice in two files counts once: the same file twice, or one number for one customer. The same number with
  // another amount is a doubt in both.
  const groups: Row[][] = [];
  for (const r of out) {
    if (r.inv.kind !== "invoice" || r.state === "aside") continue;
    const g = groups.find((x) => x.some((o) => (r.inv.print && o.inv.print === r.inv.print) || (r.number && same(o.number) === same(r.number) && akin(o.customer, r.customer))));
    if (g) g.push(r); else groups.push([r]);
  }
  for (const g of groups) {
    if (g.length < 2) continue;
    const touched = (r: Row) => Number(r.inv.paid !== undefined || r.inv.payments.length > 0) * 2 + Number(!!r.inv.fix);
    // (the one the person did something with stands for all, then one in the folder of paid ones, then one still there)
    g.sort((a, b) => touched(b) - touched(a) || Number(b.state === "paid") - Number(a.state === "paid") || Number(!!a.inv.gone) - Number(!!b.inv.gone) || Number(a.inv.source === "picture") - Number(b.inv.source === "picture") || a.inv.path.length - b.inv.path.length || (a.inv.path < b.inv.path ? -1 : 1));
    const [first, ...rest] = g as [Row, ...Row[]];
    for (const r of rest) {
      const alike = (r.inv.print && r.inv.print === first.inv.print) || (r.inv.source === "picture" && !r.inv.fix?.seen) || (r.value === first.value && r.cur === first.cur && (r.due === first.due || !r.due || !first.due));
      if (alike) {
        // (a copy put with the paid ones says so for both, unless the person said it isn't paid)
        if (r.state === "paid" && first.state !== "paid" && first.inv.paid !== false) { first.state = "paid"; first.why = r.why; first.doubts = []; }
        first.copies.push(r.inv.path); r.state = "aside"; r.why = `Another copy of ${label(first)}`; r.doubts = [];
        continue;
      }
      const say = (o: Row) => `${fileOf(o.inv.path) || "One you entered"} has the same number but not the same ${o.value === first.value && r.value === first.value ? "due date" : "amount"}. If one replaces the other, leave the old one out.`;
      if (first.state !== "paid" && !first.inv.fix?.seen) { first.doubts.push({ field: "copy", text: say(r) }); first.state = "check"; }
      if (r.state !== "paid" && !r.inv.fix?.seen) { r.doubts.push({ field: "copy", text: say(first) }); r.state = "check"; }
    }
  }
  // Without a number to tell, two that agree in everything may be one.
  const open = (r: Row) => r.state === "overdue" || r.state === "coming" || r.state === "check";
  out.forEach((r, n) => {
    if (r.number || !open(r) || r.inv.kind !== "invoice" || r.inv.fix?.seen || r.value === undefined) return;
    const twin = out.find((o, m) => m < n && open(o) && o.inv.kind === "invoice" && o.value === r.value && o.cur === r.cur && o.due === r.due && o.issued === r.issued && akin(o.customer, r.customer));
    if (twin) { r.doubts.push({ field: "copy", text: `${fileOf(twin.inv.path) || "One you entered"} says the same, and this one has no number. If it is another copy, leave it out.` }); r.state = "check"; }
  });
  // A credit note takes something off an invoice. How much is left is for the person to say.
  for (const c of out) {
    if (c.inv.kind !== "credit" || c.inv.out || (me && c.inv.from && !me.includes(plainName(c.inv.from.text)))) continue;
    const about = same(c.inv.about ?? ""), theirs = c.inv.customer?.text, theirsOnly = (of: Row[]) => (theirs ? of.filter((r) => akin(r.customer, theirs)) : []);
    // (one it names that is paid or left out is still the one it is for)
    const invoices = out.filter((r) => r.inv.kind === "invoice"), named = about ? invoices.filter((r) => same(r.number) === about) : [];
    const of = named.length ? (theirsOnly(named).length ? theirsOnly(named) : named) : theirsOnly(invoices);
    if (!of.length) { c.why = "A credit note, but not for an invoice in here"; continue; }
    for (const r of of) {
      if (!open(r)) continue;
      r.credits.push(c.inv.id);
      if (r.inv.fix?.credits?.includes(c.inv.id)) continue;
      r.doubts.push({ field: "credit", text: `${fileOf(c.inv.path)} is a credit note for ${named.length ? "it" : `${r.customer}, and doesn't say for which invoice`}${c.inv.amount ? `, ${c.inv.amount.text}` : ""}. ${after(r.left, c.inv.amount && Math.abs(c.inv.amount.value), r.cur, c.inv.amount?.cur, r.inv.amount?.cur)}` });
      r.state = "check";
    }
  }
  return out;
}
/** What would be left after taking something off, for the person to confirm. */
function after(value: number | undefined, less: number | undefined, cur: string, theirs: string | undefined, ours: string | undefined): string {
  return value !== undefined && less !== undefined && theirs === ours && less < value ? `That would leave ${show(value - less, cur)}. Write what is still owed.` : "Write what is still owed.";
}
export const label = (r: Pick<Row, "number" | "inv">) => (r.number ? `invoice ${r.number}` : fileOf(r.inv.path) || "an invoice you entered");

function one(inv: Invoice, set: Settings, folder: Order | undefined, today: string): Row {
  const fix = inv.fix ?? {}, doubts: Doubt[] = [], seen = !!fix.seen, order = inv.order && inv.order !== "both" ? inv.order : folder;
  const doubt = (field: Field, text: string, either?: [string, string]) => { doubts.push({ field, text, ...(either ? { either } : {}) }); };
  const customer = fix.customer ?? inv.customer?.text ?? "", number = fix.number ?? inv.number?.text ?? "";
  const value = fix.value ?? inv.amount?.value;
  let cur = fix.cur ?? inv.amount?.cur ?? "";
  cur = set.signs?.[cur] ?? cur;
  let issued = dayFrom(inv.issued, order), due = fix.due, how: Row["how"] = fix.due ? "you" : undefined;
  if (!due) {
    // Terms can settle which part is the day: 30 days after it was sent is only true one way round.
    const n = inv.days?.n, d = inv.due, s = inv.issued;
    let mine = order;
    if (!mine && d?.dmy && d.mdy && n !== undefined && s) {
      const fits = (["dmy", "mdy"] as const).filter((o) => { const a = s.iso ?? s[o], b = d[o]; return a && b && daysBetween(a, b) === n; });
      if (fits.length === 1) mine = fits[0];
    }
    if (mine && !order) issued = dayFrom(s, mine);
    if (d) { due = dayFrom(d, mine); if (due) how = "says"; else if (d.dmy && d.mdy) doubt("due", `${d.text} can be read two ways.`, [d.dmy, d.mdy]); }
    else if (n !== undefined && s) {
      const sent = dayFrom(s, mine);
      if (sent) { due = addDays(sent, n); how = "terms"; } else if (s.dmy && s.mdy) doubt("due", `It is due ${n ? `${n} days after it was sent` : "when it was sent"}, but ${s.text} can be read two ways.`, [addDays(s.dmy, n), addDays(s.mdy, n)]);
    }
    if (!due && !doubts.length) doubt("due", inv.odd.due ?? (inv.kind === "invoice" ? "It gives no due date." : ""));
    else if (due && inv.odd.due) doubt("due", inv.odd.due);
    if (due && issued && due < issued) doubt("due", `It would be due before it was sent, on ${showDay(issued)}.`);
    else if (due && issued && daysBetween(issued, due) > 366) doubt("due", `It would be due more than a year after it was sent, on ${showDay(issued)}.`);
  }
  if (fix.value === undefined) { if (value === undefined || inv.odd.amount) doubt("amount", inv.odd.amount ?? "It doesn't say how much."); }
  if (!cur && value !== undefined) doubt("currency", inv.odd.currency ?? "It doesn't say in which currency.");
  if (!customer) doubt("customer", inv.odd.customer ?? "It doesn't say who it is for.");
  if (inv.partLine && !inv.payments.length && fix.value === undefined) doubt("part", `It says “${inv.partLine.quote}”. ${after(value, inv.partLine.value, cur, inv.partLine.cur || inv.amount?.cur, inv.amount?.cur)}`);
  else if (inv.odd.part && !seen) doubt("part", inv.odd.part);
  if (inv.instead && !seen) doubt("copy", `This file held ${inv.instead} before, which is kept. If this is the same one, leave one of the two out.`);
  if (inv.scan && !seen) doubts.unshift({ field: "picture", text: "This is a scan. A computer read the words off it, so a digit may be wrong. Hold it against the page." });
  if (inv.source === "picture" && !seen) doubts.unshift({ field: "picture", text: "Your agent read this off a picture, so nothing could be checked. Hold it against the picture." });

  const paidSoFar = inv.payments.reduce((n, p) => n + p.value, 0), left = value === undefined ? undefined : Math.max(0, value - paidSoFar);
  const late = due ? daysBetween(due, today) : 0;
  const base = { inv, customer: customer || "No name found", number, cur, late, doubts, copies: [] as string[], credits: [] as string[], ...(value === undefined ? {} : { value }), ...(left === undefined ? {} : { left }), ...(issued ? { issued } : {}), ...(due ? { due } : {}), ...(how ? { how } : {}) };
  const from = inv.from?.text ?? "", sender = plainName(from), known = !set.me || set.me.includes(sender) || inv.mine || inv.source === "hand";
  // A name much like the person's own, or none, is not taken for somebody else's bill.
  const near = !known && !set.others?.includes(sender) && (!sender || set.me!.some((m) => m && akin(m, sender)));
  const aside = inv.out ? "You left it out" : inv.kind !== "invoice" && !inv.mine ? KINDS[inv.kind] : known || near ? "" : sender ? `From ${from}, not from you` : "It doesn't say who it is from";
  if (near && !aside && !seen) doubt("from", sender ? `It is from ${from}. Check that this is you.` : "It doesn't say who it is from. Check that it is one of yours.");
  if (aside) return { ...base, state: "aside", why: aside, doubts: [] };
  const paid = inv.paid ? `You marked it paid on ${showDay(inv.paid)}` : inv.paid === false ? "" : value !== undefined && paidSoFar >= value && inv.payments.length ? `Paid in ${inv.payments.length === 1 ? "one payment" : `${inv.payments.length} payments`}, the last on ${showDay(inv.payments.at(-1)!.on)}`
    : inPaidFolder(inv.path) ? "Its file is in your folder of paid ones" : inv.paidLine && inv.source === "text" ? `It says “${inv.paidLine.quote}”` : "";
  if (paid) return { ...base, state: "paid", why: paid, doubts: [] };
  return { ...base, state: doubts.length ? "check" : late > 0 ? "overdue" : "coming", why: "" };
}

/** What is owed by currency, the largest number of invoices first. Nothing doubtful is in it. */
export function sums(of: readonly Row[], state: "overdue" | "coming"): { cur: string; value: number; count: number }[] {
  const by = new Map<string, { cur: string; value: number; count: number }>();
  for (const r of of) {
    if (r.state !== state || r.left === undefined) continue;
    const s = by.get(r.cur) ?? { cur: r.cur, value: 0, count: 0 };
    s.value += r.left;
    s.count++;
    by.set(r.cur, s);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || (a.cur < b.cur ? -1 : 1));
}
/** A shared sign beside one of the currencies it may be: they are kept apart until the person says. */
export function mixed(of: readonly Row[]): { sign: string; could: string[] } | undefined {
  const curs = new Set(of.filter((r) => r.state === "overdue" || r.state === "coming").map((r) => r.cur));
  for (const c of curs) if (isShared(c)) { const could = SHARED[c]!.filter((x) => curs.has(x)); if (could.length) return { sign: c, could }; }
  return undefined;
}
export type Customer = { name: string; rows: Row[]; late: number };
/** Who owes, the longest wait first, each with their invoices. */
export function customers(of: readonly Row[]): Customer[] {
  const by = new Map<string, Customer>();
  for (const r of of) {
    if (r.state !== "overdue" && r.state !== "coming") continue;
    const c = by.get(same(r.customer)) ?? { name: r.customer, rows: [], late: -Infinity };
    c.rows.push(r);
    c.late = Math.max(c.late, r.late);
    by.set(same(r.customer), c);
  }
  for (const c of by.values()) c.rows.sort((a, b) => b.late - a.late);
  return [...by.values()].sort((a, b) => b.late - a.late);
}
export const lateWords = (n: number) => (n > 0 ? `${n.toLocaleString()} ${n === 1 ? "day" : "days"} late` : n === 0 ? "due today" : n === -1 ? "due tomorrow" : `due in ${-n} days`);
export const owed = (r: Row) => (r.left === undefined ? "Amount not found" : show(r.left, r.cur));

// ---- the saved state -------------------------------------------------------------------------------------------------

const KEY = "inv.";
const isInvoice = (v: unknown): v is Invoice => typeof v === "object" && v !== null && typeof (v as Invoice).id === "string" && typeof (v as Invoice).path === "string" && Array.isArray((v as Invoice).payments) && Array.isArray((v as Invoice).reminded) && typeof (v as Invoice).odd === "object";
export async function readInvoices(): Promise<Invoice[]> {
  const keys = (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY));
  return (await Promise.all(keys.map((k) => window.lobby.state.get(k)))).filter(isInvoice);
}
export async function readSettings(): Promise<Settings> {
  const v = await window.lobby.state.get("settings") as Settings | undefined;
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
// One change at a time, each on a fresh read: the page and a wake may write at the same moment.
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const p = last.then(job, job);
  last = p.catch(() => undefined);
  return p;
}
export const saveInvoice = (i: Invoice) => inTurn(() => window.lobby.state.set(KEY + i.id, i as never));
export const dropInvoice = (id: string) => inTurn(() => window.lobby.state.remove(KEY + id));
export const changeInvoice = (id: string, change: (i: Invoice) => Invoice) => inTurn(async () => {
  const now = await window.lobby.state.get(KEY + id);
  if (!isInvoice(now)) return undefined;
  const next = change(now);
  await window.lobby.state.set(KEY + id, next as never);
  return next;
});
export const changeSettings = (change: (s: Settings) => Settings) => inTurn(async () => { const next = change(await readSettings()); await window.lobby.state.set("settings", next as never); return next; });
/** What becomes of a record when its file holds something new. What the person did stays with the invoice they did it to:
 *  the new reading takes it over only when it is the same invoice. Otherwise the old one is kept beside it, as gone. */
export function renew(had: Invoice, now: Invoice): Invoice[] {
  const number = (i: Invoice) => same(i.fix?.number ?? i.number?.text ?? ""), who = (i: Invoice) => i.fix?.customer ?? i.customer?.text ?? "", much = had.fix?.value ?? had.amount?.value, a = number(had), b = number(now);
  if (!had.payments.length && !had.reminded.length && had.paid === undefined && !had.out && !had.mine && !had.fix) return [{ ...now, id: had.id }];
  if (a !== b || !akin(who(had), who(now)) || (!a && much !== now.amount?.value)) return [{ ...had, gone: true }, { ...now, ...(a && b && a !== b ? {} : { instead: a ? `invoice ${had.fix?.number ?? had.number?.text}` : "another invoice" }) }];
  // (paid when it asked for less: what was paid is what it asked for then)
  const paid = typeof had.paid === "string" && much !== undefined && now.amount && now.amount.value !== much ? { payments: [{ on: had.paid, value: much }] } : { payments: had.payments, ...(had.paid === undefined ? {} : { paid: had.paid }) };
  return [{ ...now, id: had.id, ...paid, reminded: had.reminded, ...(had.out ? { out: true } : {}), ...(had.mine ? { mine: true } : {}) }];
}
/** Saves what was read from a file over what is saved for it now, so nothing the person did meanwhile is lost. */
export const saveRead = (now: Invoice) => inTurn(async () => {
  const had = (await readInvoices()).find((i) => i.path === now.path && !i.gone);
  for (const i of had ? renew(had, now) : [now]) await window.lobby.state.set(KEY + i.id, i as never);
});
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 12);
export const blank = (path: string, size: number, modified: number, source: Invoice["source"]): Invoice => ({ id: newId(), path, size, modified, print: "", kind: "invoice", source, odd: {}, payments: [], reminded: [] });
