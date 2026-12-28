// A reminder's words. Your agent words it, and the app puts in every number, amount and date, so none can be wrong. A
// draft with a number of its own, or without its invoices, is thrown away for the plain one below.
import { showDay } from "./dates";
import type { Row } from "./invoices";
import { show } from "./money";
import type { Told } from "./check";

export type Tone = "friendly" | "plain" | "firm";
export type Draft = { subject: string; body: string; /** by the app, not the agent */ plain?: boolean };

/** How to sound, by how late the oldest one is and how many reminders went before. */
export function toneFor(rows: readonly Row[]): Tone {
  const late = Math.max(...rows.map((r) => r.late)), before = Math.max(...rows.map((r) => r.inv.reminded.length));
  return late > 45 || before >= 3 ? "firm" : late > 14 || before >= 1 ? "plain" : "friendly";
}
export const langOf = (rows: readonly Row[]) => rows.find((r) => r.inv.lang)?.inv.lang ?? "en";

/** What the agent is told. Amounts and dates are left out on purpose. */
export function brief(rows: readonly Row[], me: string, tone: Tone, note: string): string {
  const late = Math.max(...rows.map((r) => r.late)), before = Math.max(...rows.map((r) => r.inv.reminded.length));
  return [`Sender: ${me || "(leave the name out)"}`, `Customer: ${rows[0]!.customer}`, `Language: ${langOf(rows)}`, `Tone: ${tone}`,
    `Invoices not paid: ${rows.length === 1 ? "one" : "several"}`, `How late: ${late > 60 ? "some months" : late > 21 ? "some weeks" : late > 7 ? "more than a week" : late > 0 ? "a few days" : "not late yet, due soon"}`,
    `Reminders sent before: ${before === 0 ? "none" : before === 1 ? "one" : "several"}`, ...(note.trim() ? [`Note from the sender, to work in: ${note.trim()}`] : [])].join("\n");
}

const amountIn = (r: Row, lang: string) => show(r.left!, r.cur, lang);
function fill(d: { subject: string; line: string; body: string }, rows: readonly Row[], lang: string): Draft {
  const numbers = rows.map((r) => r.number).filter(Boolean).join(", ");
  const lines = rows.map((r) => d.line.replace(/\{(number|amount|due)\}/g, (_, k: string) => (k === "number" ? r.number : k === "amount" ? amountIn(r, lang) : r.due ? showDay(r.due, lang, "long") : "")).replace(/ {2,}/g, " ").replace(/ ([,:.])/g, "$1").trim());
  return { subject: d.subject.replace(/\{numbers\}/g, () => numbers).replace(/\s+/g, " ").trim(), body: d.body.replace("{invoices}", () => lines.join("\n")).trim() };
}
const digits = (s: string) => s.match(/\p{N}+/gu) ?? [];

const OWN = /https?:\S*|www\.\S*|\S+@\S+|\p{L}[\p{L}\-]*\.(?:com|net|org|io|app|co|eu|de|es|fr|info)(?!\p{L})\S*|(?<!\p{L})(?:\p{L}*(?:hundred|thousand|hundert|tausend|cientos|duizend)|mille)(?!\p{L})/giu;
/** The agent's draft with the numbers put in, or undefined when it can't be trusted with them. */
export function drafted(told: Told, rows: readonly Row[], me: string, note: string): Draft | undefined {
  const s = (k: string, most: number) => (typeof told[k] === "string" ? (told[k] as string).slice(0, most) : "");
  const d = { subject: s("subject", 200), line: s("line", 200), body: s("body", 2500) };
  if (!d.body || !d.subject || d.body.split("{invoices}").length !== 2 || !/\{amount\}/.test(d.line)) return undefined;
  const bare = (x: string) => x.replace(/\{(?:numbers?|amount|due|invoices)\}/g, "");
  const own = new Set(digits(`${me} ${rows[0]!.customer} ${note}`)), all = `${bare(d.subject)} ${bare(d.line)} ${bare(d.body)}`;
  if (digits(all).some((n) => !own.has(n)) || /[{}]/.test(all)) return undefined;
  // Nor an amount in words, nor an address to pay at, unless the person's note has it.
  if ((all.match(OWN) ?? []).some((w) => !`${note} ${me} ${rows[0]!.customer}`.toLowerCase().includes(w.toLowerCase().replace(/[.,;:!?)]+$/, "")))) return undefined;
  return fill(d, rows, langOf(rows));
}

/** The app's own words, in English: there when the agent can't be used. */
export function plainDraft(rows: readonly Row[], me: string, tone: Tone): Draft {
  const many = rows.length > 1, it = many ? "these invoices" : "this invoice", they = many ? "them" : "it", ahead = rows.every((r) => r.late <= 0);
  const open = ahead ? `A quick note that ${it} ${many ? "fall" : "falls"} due soon:` : tone === "friendly" ? `I hope you're well. ${many ? "These invoices look" : "This invoice looks"} to have slipped by:` : tone === "plain" ? `I haven't received payment for ${it} yet:` : `Despite my earlier message, ${it} ${many ? "are" : "is"} still not paid:`;
  const ask = tone === "firm" && !ahead ? `Please settle ${they} now, or tell me today when the payment will arrive.` : `Could you let me know when I can expect the payment? If you've already paid, please ignore this.`;
  const first = tone === "firm" && !rows.some((r) => r.inv.reminded.length) ? open.replace("Despite my earlier message, ", "").replace(/^t/, "T") : open;
  return { ...fill({ subject: many ? "Unpaid invoices {numbers}" : "Invoice {numbers}", line: "Invoice {number}: {amount}, due {due}", body: `Hello ${rows[0]!.customer},\n\n${first}\n\n{invoices}\n\n${ask}\n\nThank you,\n${me}` }, rows, "en-GB"), plain: true };
}
