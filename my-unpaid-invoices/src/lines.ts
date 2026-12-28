// What the app reads in an invoice's lines by itself, in the languages it knows: totals, dates, terms, what was paid,
// and the currency. The agent's answer is held against it. A value only counts as sure when a line the app understands
// says so too; the rest is a doubt, for the person to settle.
import { datesIn, daysBetween, type Dated } from "./dates";
import { type Money, currenciesIn, isShared, moneyIn, SHARED } from "./money";

const word = (s: string) => new RegExp(`(?<!\\p{L})(?:${s})(?!\\p{L})`, "iu");
export const tidy = (l: string, most = 120) => l.replace(/\s*\|\s*/g, " ").replace(/\s+/g, " ").trim().slice(0, most);

// ---- which amount it asks for ----------------------------------------------------------------------------------------

/** Another invoice, or the whole account. */
const ELSE = /(?<!\p{L})(?:last|account|your|project|contract|previous|prior|earlier|other|letzte\p{L}*|vorige\p{L}*|précédente?|dernière|anterior|última|precedente|ultima)(?!\p{L})/iu;
/** What is left after payments. */
const LEFT = word("balance(?: due| owing| outstanding| payable| to pay)?|(?:amount |total )?outstanding|remaining|remainder|rest(?:betrag|zahlung)|(?:noch )?offen(?:er betrag)?|solde(?: dû| à payer)?|reste(?: dû| à payer| à régler)?|restant|saldo(?: pendiente| a pagar| devedor| dovuto)?|pendiente(?: de pago)?|importe pendiente|em aberto|da saldare|openstaand(?: bedrag)?|nog te betalen|restbelopp|restbeløb");
const LEFT_OF = /(?<!\p{L})(?:due|now|on|for|this|the|invoice|amount|total|still|to|pay|payable|owing|outstanding|gbp|eur|usd|incl?|vat|rechnung|facture|factura|noch|factuur)(?!\p{L})/giu;
const DUE = word("(?:amount|total|sum|montant|net|now)\\s*(?:now\\s*)?(?:due|owing|payable|dû)|due(?: now)?|to (?:be paid|pay)|please pay|(?:net |montant |total )?à (?:payer|régler)|zu (?:zahlen|begleichen|überweisen)|zahlbetrag|(?:total |líquido |neto |valor |importe )?a (?:pagar|percibir|cobrar)|(?:netto |totale |importo )?(?:a|da) pagare|te (?:betalen|voldoen)|verschuldigd|att betala|at betale|å betale|do zapłaty");
const TOTAL = /(?<![\p{L}-])(?:grand total|total|gesamt(?:betrag|summe|preis)?|rechnungs(?:end)?(?:betrag|summe)|end(?:betrag|summe)|summe|totale|totaal(?:bedrag)?|totalt|totalbelopp|summa|razem|suma|celkem|összesen|yhteensä|i alt|att betala totalt|toplam|итого|σύνολο)(?!\p{L})|合計|总计|總計|합계/iu;
const WITH = /(?<!\p{L})(?:grand total|rechnungsend(?:betrag|summe)|endbetrag|incl|inkl|including|includes|included|inclu[sí]\p{L}*|ttc|with (?:vat|tax|gst)|inc\.? (?:vat|gst|tax)|mit (?:mwst|ust)|con iva|iva inclusa|brutto(?:betrag|summe)?|gross|lordo)(?!\p{L})/iu;
const AMOUNT = word("amount|montant|betrag|importe|importo|bedrag|belopp|beløb|kwota|valor");
/** An amount before tax, a discount or something kept back: what it has of a total isn't the total. */
const BEFORE = /sub[- ]?total|zwischensumme|sous-total|subtotaal|imponib|(?<!\p{L})(?:excl|exclusive|excluding|before|without|ohne|hors|sin|sem|zzgl|plus|net|netto(?:betrag|summe)?|neto|ht|ex|bruto|carried|übertrag|items|taxable)(?!\p{L})/iu;
const TAX = word("vat|tax(?:es)?|mwst|ust|umsatzsteuer|mehrwertsteuer|steuern?|tva|taxes?|iva|irpf|btw|gst|hst|pst|qst|moms|impuestos?|impostos?|imposte|ritenuta|retenci[óo]n|hours?|hrs|stunden|horas|heures|ore|uren|qty|quantity|discount|rabatt|remise|descuento|desconto|sconto|korting|saved|paid|received|weight|page|days");
const OLDER = /(?:balance|total|amount)?\s*brought forward|(?:previous|prior|opening|old) balance|balance (?:forward|from)|vorsaldo|saldo ?vortrag|alter saldo|saldo anterior|solde (?:antérieur|précédent)|report à nouveau|saldo precedente|vorig saldo/iu;

type Kind = "left" | "due" | "with" | "plain" | "column";
export type Total = { value: number; other?: number; line: string; kind: Kind; at: number };
/** The words that name an amount: the last cell before it that has any, without what stands in brackets there. */
function kindOf(lead: string, after = ""): Kind | undefined {
  const cells = lead.split("|").map((c) => c.replace(/\((?![^)]*(?:excl|incl|inkl|net|ht|ttc|tax|vat|mwst|iva|tva|btw))[^)]*\)/giu, " ").trim()).filter((c) => /\p{L}/u.test(c) && !/^(?:[A-Z]{3}|\P{L}*)$/u.test(c));
  let label = cells.pop() ?? "";
  if (label && cells.length && (WITH.test(label) || /^\p{L}{1,3}\P{L}*$/u.test(label)) && !TOTAL.test(label) && !DUE.test(label) && !LEFT.test(label)) label = `${cells.pop()} ${label}`;
  // (a label is short; a sentence that mentions a total prints none)
  if (!label || label.length > 60 || OLDER.test(label) || /^\W*(?:excl|exclusive|plus|zzgl|ex|hors|before|netto|ht|net)(?!\p{L})/iu.test(after)) return undefined;
  // ("Balance of the design fee" and "Account balance" are no balance of this invoice, "VAT due" is no amount due)
  if (LEFT.test(label)) return label.replace(LEFT, " ").replace(LEFT_OF, " ").replace(/\P{L}/gu, "").length > 3 ? undefined : "left";
  if (new RegExp(`^\\W*(?:${TAX.source})`, "iu").test(label) || ELSE.test(label)) return undefined;
  if (DUE.test(label)) return "due";
  if (BEFORE.test(label)) return undefined;
  if ((WITH.test(label) && (TOTAL.test(label) || AMOUNT.test(label) || !/\p{L}/u.test(label.replace(new RegExp(WITH.source, "giu"), " ").replace(new RegExp(TAX.source, "giu"), " ")))) || (TOTAL.test(label) && /^\W*(?:incl|inkl|including|inclus\w*|ttc|brutto|gross)(?!\p{L})/iu.test(after))) return "with";
  return TOTAL.test(label) && !TAX.test(label) ? "plain" : undefined;
}
type Part = { lead: string; after: string; money: Money };
/** The amounts of a line, each with the words that lead up to it, and those after it. */
function parts(line: string, exact: boolean): Part[] {
  const out: Part[] = [];
  let from = 0;
  for (const money of moneyIn(line).filter((m) => !exact || m.exact)) {
    const lead = line.slice(from, money.from), last = out.at(-1);
    // (columns of figures after one label: the last one is what it is about)
    if (last && !/\p{L}/u.test(lead)) last.money = money; else { if (last) last.after = lead; out.push({ lead, after: "", money }); }
    from = money.to;
  }
  if (out.length) out.at(-1)!.after = line.slice(from);
  return out;
}
/** The lines that print a total or an amount to pay. `at`: how many amounts of the text stand before it. */
export function totals(text: string): Total[] {
  const lines = text.split("\n"), found: Total[] = [];
  const add = (kind: Kind, m: Money, line: string, at: number) => found.push({ value: m.value, ...(m.other === undefined ? {} : { other: m.other }), line: tidy(line), kind, at });
  lines.forEach((line, i) => {
    const sure = parts(line, true);
    if (sure.length) { for (const p of sure) { const kind = kindOf(p.lead, p.after); if (kind) add(kind, p.money, line, i); } return; }
    // (a bare number after a label, 2450, is an amount only when nothing else stands there)
    const bare = parts(line, false), [only] = bare;
    if (bare.length === 1 && /^\s*$/.test(only!.after) && !/\b(?:in|within|after|bis|by|on)\W*$/i.test(only!.lead)) { const kind = kindOf(only!.lead); if (kind) add(kind, only!.money, line, i); return; }
    if (bare.length) return;
    // (labels on a line of their own, with their amounts below them)
    const next = lines[i + 1], more = lines[i + 2];
    if (next === undefined || line.length > 200) return;
    const heads = line.split("|"), cells = next.split("|");
    if (heads.length !== cells.length) return;
    heads.forEach((head, n) => {
      const kind = kindOf(head), ms = kind && !/\p{L}{4}/u.test(cells[n]!) ? moneyIn(cells[n]!) : [], under = more?.split("|") ?? [];
      // (a table's column has another row under it)
      if (!kind || ms.length !== 1 || (heads.length > 1 && under.length === cells.length && moneyIn(under[n]!).length)) return;
      add(heads.length === 1 ? kind : "column", ms[0]!, `${tidy(head)} ${tidy(cells[n]!)}`, i + 1);
    });
  });
  return found;
}
const exactOn = (lines: string[]) => lines.map((l) => moneyIn(l).filter((m) => m.exact).map((m) => Math.abs(m.value)));
/** Whether amounts that follow each other in these lines add up to `sum`, the last one of each line. */
function between(on: number[][], from: number, to: number, sum: number): boolean {
  const last = on.slice(from, to).flatMap((x) => x.slice(-1)), any = on.slice(from, to).flat();
  return any.includes(sum) || last.some((_, i) => { let n = 0; for (const v of last.slice(i)) { n += v; if (n === sum) return true; if (n > sum) return false; } return false; });
}
const NUMBER = /(?<!\p{L})(?:invoice|rechnungs?|facture|factura|fattura|fatura|factuur|faktura)[ -]{0,2}(?:(?:no|number|nr|num|nummer|número|numero|n)(?!\p{L})[.°º]?|#|:)[\s|:#.]*([\p{L}\d][\p{L}\d\-/.]*)/giu;
/** What speaks against `value` as the amount this file asks for, or undefined when a line of it says it is. */
export function against(value: number, text: string): string | undefined {
  const all = totals(text), pool = (["left", "due", "with", "plain", "column"] as const).map((k) => all.filter((t) => t.kind === k)).find((p) => p.length) ?? [], lines = text.split("\n");
  const differs = pool.findLast((t) => t.value !== value && t.other !== value);
  if (differs) return `It also says “${differs.line}”.`;
  const older = lines.find((l) => OLDER.test(l) && moneyIn(l).some((m) => m.value > 0));
  if (older) return `It says “${tidy(older)}”. That part may be on another invoice too.`;
  const numbers = new Map([...datesIn(text).reduce((t, d) => t.replace(d.text, " "), text).matchAll(NUMBER)].map((m) => m[1]!.replace(/[.\-/]+$/, "")).filter((n) => /\d/.test(n)).map((n) => [n.toLowerCase(), n]));
  if (numbers.size > 1) return `It names more than one invoice, ${[...numbers.values()].slice(0, 4).join(" and ")}. Only one amount is read from a file.`;
  const exact = lines.map((l) => moneyIn(l).filter((m) => m.exact && m.value > 0));
  if (!pool.length) return new Set(exact.flat().map((m) => m.value)).size > 1 ? "It has several amounts, and none that it calls a total in words this app knows." : undefined;
  // Every other total has to be explained: it stands before this one, and what stands between them makes the difference.
  const mine = pool.at(-1)!.at, odd = all.find((t) => t.value !== value && t.other !== value && !(t.at < mine && between(exactOn(lines), t.at + 1, mine, Math.abs(t.value - value))));
  if (odd) return `It also says “${odd.line}”.`;
  // A total with a larger amount after it may be the one before tax.
  if (pool[0]!.kind === "plain" || pool[0]!.kind === "column") { const n = exact.findIndex((ms, i) => i > mine && ms.some((m) => m.value > value)); if (n >= 0) return `A larger amount comes after the total: “${tidy(lines[n]!)}”.`; }
  return undefined;
}

// ---- in which currency -----------------------------------------------------------------------------------------------

const NAMES: [RegExp, string][] = [[/^euros?$/i, "EUR"], [/^(?:british )?pounds?(?: sterling)?$/i, "GBP"], [/^US[- ]dollars?$/i, "USD"], [/^canadian dollars?$/i, "CAD"], [/^australian dollars?$/i, "AUD"], [/^new zealand dollars?$/i, "NZD"], [/^(?:swiss francs?|schweizer franken)$/i, "CHF"]];
const SAYS = /(?<!\p{L})(?:currenc(?:y|ies)|währung|devise|moneda|moeda|valuta|waluta|amounts?|prices?|fees|totals?|figures|sums?|payable|billed|betr[aä]ge?|preise?|montants?|prix|importes?|precios?|valores|importi|prezzi|bedragen|prijzen)[\s|:(]{0,4}(?:(?:are|is|sind|sont|son|due|shown|all|zijn|sono)\s+){0,2}(?:in\s+|en\s+|em\s+)?\(?([A-Z]{3}|euros?|(?:british )?pounds?(?: sterling)?|(?:US|canadian|australian|new zealand)[- ]dollars?|swiss francs?|schweizer franken)(?!\p{L})(?![ \u00a0]?\d)/giu;
/** The currency of an amount. A code, a name or a sign counts when it is said to be the invoice's currency, or stands
 *  beside this same amount: "CAD files", "about MXN 17,000" and a fee in dollars say nothing of the total. */
export function settle(cur: string, value: number, text: string): string {
  if (cur && !isShared(cur)) return cur;
  const known = new Set(currenciesIn(text, true));
  const said = new Set([...[...text.matchAll(SAYS)].map((m) => NAMES.find(([n]) => n.test(m[1]!))?.[1] ?? m[1]!).filter((c) => /^[A-Z]{3}$/.test(c) && (known.has(c) || NAMES.some(([, n]) => n === c))), ...moneyIn(text).filter((m) => m.value === value && m.cur && !isShared(m.cur)).map((m) => m.cur)]);
  if (cur) { const could = [...said].filter((c) => SHARED[cur]!.includes(c)); return could.length === 1 ? could[0]! : cur; }
  return said.size === 1 ? [...said][0]! : "";
}

// ---- when it is due --------------------------------------------------------------------------------------------------

const WHEN = word("due (?:by|on|before)|(?<!(?:amount|balance|total|sum) )due(?: date)?|(?:payable|pay(?:ment)?|pay[^.|]{0,30}?|settle[^.|]{0,20}?|paid) (?:by|before|no later than)|fällig(?:keit(?:sdatum)?)?(?: am| zum)?|(?:zahlbar|zahlen|überweis\\p{L}*|begleich\\p{L}*)[^.|]{0,40}?bis(?: zum| spätestens)*|(?:spätestens|bis) (?:zum|am)|zahlungsziel|zahlungsfrist|vence|vencimiento|vencimento|fecha límite|data limite|prazo|pag\\p{L}* (?:antes del?|até)|échéance|(?:à payer|à régler|payable|règlement|paiement)[^.|]{0,20}? (?:avant(?: le)?|au plus tard le)|date limite|scadenza|scad|entro(?: il)?|vervaldatum|(?:te )?(?:betalen|voldoen)[^.|]{0,20}? (?:vóór|voor|uiterlijk)|uiterlijk(?: op)?|betalas senast|scadenze|förfallodatum|forfaldsdato|forfallsdato|termin płatności");
const ISSUED = word("invoice date|tax point|date of (?:issue|invoice)|issue date|issued(?: on)?|invoiced(?: on)?|rechnungsdatum|ausgestellt(?: am)?|date de (?:la )?facture|date de facturation|date d['’]émission|émise? le|fecha de (?:la )?(?:factura|emisión|expedición)|fecha factura|data (?:della )?fattura|data (?:di )?emissione|data (?:da )?fatura|data de emissão|emitida em|factuurdatum|fakturadatum|fakturadato|data wystawienia");
const DATE = /^\W*(?:date|dated|datum|fecha|data|dato)(?!\p{L})/iu;
const INVOICE = /(?<!\p{L})(?:invoice|rechnung|facture|factura|fattura|fatura|factuur|faktura)(?!\p{L})/iu;
/** A day that belongs to something else than the invoice or its payment. */
const OTHER = /order|bestell|auftrag|deliver|liefer|leistung|service|supply|shipp|versand|commande|livraison|prestation|pedido|entrega|servicio|serviço|ordine|consegna|levering|period|zeitraum|quote|angebot|offerte|termin(?!\s+pł)|appointment|event|birth|valid|gültig|return|instal?ment|next |nächst|project|projekt|contract|vertrag|contrat|contratto|presupuesto|devis|preventivo|orçamento|estimate|print|druck|guarant|garant|warrant|quer(?:y|ies)|complain|reklam|dispute|cancel|storn|notify|reach us/iu;
const LESS = /discount|skonto|escompte|descuento|desconto|sconto|korting|rabatt|\d\s?%/iu;

type Day = { date: Dated; line: string; /** it may be another label's */ loose?: true; /** it holds only with a discount */ less?: true };
/** The dates that stand after a label: on its line, or under it. */
function after(text: string, label: RegExp, all = false): Day[] {
  const lines = text.split("\n");
  return lines.flatMap((line, i): Day[] => {
    const out: Day[] = [], here = datesIn(line);
    for (let at = 0, m = label.exec(line); m; at += m.index + m[0].length, m = label.exec(line.slice(at))) {
      const end = at + m.index + m[0].length, next = here.filter((d) => d.from >= end - 1), prior = here.findLast((d) => d.to <= at + m!.index)?.to ?? 0;
      // (the day of a delivery, of the next instalment)
      if (all && OTHER.test(line.slice(Math.max(line.lastIndexOf("|", at + m.index) + 1, prior), next[0]?.from ?? end)) && !INVOICE.test(line)) continue;
      // (two ways to pay on one line, with a discount until one day and without it until the other)
      for (const date of all && LESS.test(line) ? next : next.slice(0, 1)) if (!out.some((o) => o.date === date)) out.push({ date, line: tidy(line), ...(LESS.test(line) ? { less: true as const } : {}) });
    }
    if (out.length || here.length || !label.test(line) || (all && OTHER.test(line) && !INVOICE.test(line))) return out;
    const next = lines[i + 1] ?? "", heads = line.split("|"), cells = next.split("|");
    if (heads.length === cells.length) { const n = heads.findIndex((h) => label.test(h)); return datesIn(cells[n] ?? "").slice(0, 1).map((date) => ({ date, line: `${tidy(heads[n]!)} ${tidy(cells[n]!)}` })); }
    return line.length < 60 ? datesIn(next).map((date) => ({ date, line: tidy(`${line} ${next}`), loose: true as const })) : [];
  });
}
/** The dates by which the file itself says it is due. */
export const dueDates = (text: string): Day[] => after(text, WHEN, true);
const readings = (d: { iso?: string; dmy?: string; mdy?: string }) => (d.iso ? [d.iso] : [d.dmy, d.mdy]);
/** Whether two dates can be one day: 05/11/2026 and 5 November 2026 can. */
export const sameDay = (a: { iso?: string; dmy?: string; mdy?: string }, b: typeof a) => readings(a).some((x) => x && readings(b).includes(x));
/** Why the day the agent took for the day it was sent may be another one. */
export function oddIssued(date: Dated, line: string, text: string): string | undefined {
  const said = after(text, ISSUED);
  if (said.length) return said.some((d) => sameDay(d.date, date)) ? undefined : `It also says “${said[0]!.line.slice(0, 100)}”.`;
  // Without such a label: the day beside "Date" or beside the invoice's own name, when that is one day only.
  const near = text.split("\n").flatMap((l) => l.split("|").flatMap((c, i, cells) => { const here = datesIn(c)[0], label = /\p{L}/u.test(c.replace(here?.text ?? "", "")) ? c : `${cells[i - 1] ?? ""} ${c}`; return here && (DATE.test(label) || INVOICE.test(label)) && !OTHER.test(label) && !ELSE.test(label) && !WHEN.test(label) ? [here] : []; }));
  if (near.length ? near.every((d) => sameDay(d, date)) : datesIn(text).every((d) => sameDay(d, date))) return undefined;
  return `It may be another day than the one it was sent: “${tidy(line, 100)}”.`;
}

const COUNT = /(?<![\d.,\-/])(\d{1,3})(?![\d%]|[.,/-]\d|\s?%)\W{0,3}(?:calendar |kalender|working |business |net |jours |días |dias )?(?:\([^)]*\)\s*)?(?:days?|d(?!\p{L})|tage?n?|werktag\p{L}*|arbeitstag\p{L}*|kalendertag\p{L}*|jours?|d[ií]as?|giorni?|gg|dagen|dagar|dage|dager|dni)(?!\p{L})|(?<!\p{L})net(?:to)?\W{0,2}(\d{1,3})(?![\d.,%])/giu;
const MONTH_END = /end of (?:the )?month|month[- ]end|(?<!\p{L})eom(?!\p{L})|fin (?:de|du) mois|monatsende|ende des monats|(?:fin|final) de(?:l)? mes|fim do mês|fine mese|einde (?:van de )?maand|månad|måned/iu;
const WORKING = /(?:working|business|banking) days?|werktag|arbeitstag|jours? ouvr|d[ií]as (?:h[áa]biles|laborables)|dias úteis|lavorativi|werkdagen|arbetsdag|hverdag|arbejdsdag|roboczych/iu;
const LATE = /interest|zinsen|intérêt|interés|interess|juros|rente|(?<!\p{L})(?:late|overdue|penalt\p{L}*|pénalit\p{L}*|retard|mora|verzug|mahn\p{L}*|reminder|fee|fees|indemnité)(?!\p{L})/iu;
/** Due at once, in so many words. */
export const AT_ONCE = /(?:on|upon) receipt|immediate|at once|sofort|sin demora|(?<!\p{L})(?:al )?contado|réception|comptant|recepción|à vista|ricevimento|ricezione|ontvangst|per direct/iu;
const PAYS = /(?<!\p{L})(?:pay|payment|payable|paid|terms|due|net|zahl\p{L}*|überweis\p{L}*|fällig\p{L}*|paiement|payer|payable|règlement|régler|échéance|pago|pagar|pagamento|pagare|vencimiento|vencimento|prazo|scadenza|betal\p{L}*|betaling\p{L}*|invoice|rechnung\p{L}*|facture|factura|fattura|fatura|factuur\p{L}*)(?!\p{L})/iu;
const clauses = (text: string) => text.split(/\n|(?<=\p{L}{2}|\d|\))[.;]\s+|,\s+(?=(?:bis|within|net|otherwise|sonst|dann|innerhalb|then|or)(?!\p{L}))/iu).filter((c) => /\d/.test(c));
const counts = (clause: string) => [...clause.matchAll(COUNT)].map((m) => ({ n: Number(m[1] ?? m[2]), from: m.index, to: m.index + m[0].length }));
/** A line whose days to pay, counted from the day it was sent, end on another day than `due`. */
export function otherTerms(text: string, issued: string, due: string): string | undefined {
  const of = clauses(text).flatMap((c) => counts(c).map((x) => ({ ...x, c }))).filter((x) => PAYS.test(x.c) && !OTHER.test(x.c) && !LATE.test(x.c) && !LESS.test(x.c) && !MONTH_END.test(x.c) && !WORKING.test(x.c));
  return of.length && !of.some((x) => Math.abs(daysBetween(issued, due) - x.n) <= 1) ? tidy(of[0]!.c) : undefined;
}
/** Why so many days to pay can't simply be counted on from the day it was sent. `line` is the whole line it stands in. */
export function oddTerms(line: string, n: number, text: string): string | undefined {
  const terms = clauses(text).flatMap((c) => counts(c).map((x) => ({ ...x, c }))).filter((x) => !OTHER.test(x.c) && !LATE.test(x.c.slice(0, x.from)) && !LESS.test(x.c));
  if (!n) return terms.some((x) => PAYS.test(x.c)) || (OTHER.test(line) || word("deposit|anzahlung|acompte|anticipo|acconto").test(line)) ? `It says “${tidy(line)}”, but other terms too.` : undefined;
  const now = text.split("\n").find((l) => AT_ONCE.test(l) && PAYS.test(l) && l !== line && l.length < 80);
  if (now && !counts(now).length) return `It also says “${tidy(now)}”.`;
  const mine = clauses(line).find((c) => counts(c).some((x) => x.n === n));
  if (!mine) return `It says “${tidy(line)}”, which gives no days to pay.`;
  const says = `It says “${tidy(mine)}”`, at = counts(mine).find((x) => x.n === n)!, before = mine.slice(0, at.from);
  if (MONTH_END.test(mine)) return `${says}. That runs to the end of a month, so pick the day.`;
  if (WORKING.test(mine)) return `${says}. Working days aren't counted here, so pick the day.`;
  if (LATE.test(before) || /(?<!\p{L})(?:after|nach|après|tras|dopo|na|over|beyond|exceed\p{L}*)\W*$/iu.test(before)) return `${says}. That may be about paying late.`;
  const since = /^\W*(?:of|after|from|following|nach|ab|après|à compter|dopo|na|después de|desde|após|efter)(?!\p{L})(.{3,60})/iu.exec(mine.slice(at.to))?.[1];
  if (SOME.test(mine) || (since && !/invoice|date|issue|receipt|rechnung|erhalt|zugang|facture|réception|factura|fattura|ricevimento|recepción|receção|fatura|factuur|faktura|datum|fecha|data/iu.test(since))) return `${says}. That may not count from the day it was sent.`;
  if (OTHER.test(before) && !PAYS.test(before)) return `${says}. That may not be about paying.`;
  const longer = clauses(text).flatMap((c) => counts(c).map((x) => ({ ...x, c }))).filter((x) => x.n !== n && !(OTHER.test(x.c) && !PAYS.test(x.c)) && !LATE.test(x.c.slice(0, x.from)));
  if (LESS.test(mine) && counts(mine).some((x) => x.n > n) || longer.some((x) => x.n > n || !LESS.test(x.c))) return `${says}, but it also gives another number of days.`;
  return undefined;
}

// ---- what was paid ---------------------------------------------------------------------------------------------------

const DONE = "settled|gezahlt|entregad[ao]|pagad[ao]s?|payée?s?|réglée?s?|soldée?s?|acquitt[ée]e?s?|bezahlt|beglichen|pagat[aoe]|saldat[ao]|saldad[ao]|abonad[ao]|liquidad[ao]|quitad[ao]|cobrad[ao]s?|betaald|voldaan|betalt|betald|zapłacono";
const PAID = word(`paid|${DONE}`);
/** "Pago" is paid in Portuguese and payment in Spanish. */
const PAGO = /^\W*pago(?:\W+(?:em|el|a)(?!\p{L}))?[\W\d]*$/iu;
const RECEIVED = word(`paid|received|recd|rcvd|credited|erhalten|eingegangen|geleistet|reçue?s?|versée?s?|recibid[oa]s?|ricevut[oa]|versat[oa]|recebid[oa]s?|ontvangen|mottage[nt]|modtaget|${DONE}`);
const SOME = word("deposit|down ?payment|advance|retainer|instal?lments?|part|partial|partially|partly|half|anzahlung(?:en)?|abschlag(?:szahlung(?:en)?)?|teilzahlung(?:en)?|acomptes?|arrhes|avance|anticipo|señal|adelanto|parcial|cuota|acconto|caparra|sinal|adiantamento|parcela|aanbetaling|voorschot|handpenning|delbetalning|forskud|zaliczka|prepayment|prepaid|on account|a cuenta");
const NOT_PAID = word("unpaid|not|if|until|unless|to be|be|when|once|must|should|please|within|bitte|innerhalb|wird|werden|wenn|falls|si|sera|doit|nicht|sin|niet|ikke|não|deve|se");
const NAMED = word("payments?|zahlung(?:en|seingang)?|paiements?|versements?|pagos?|pagament[oi]|betaling(?:en)?");
/** What may stand beside the word paid and change nothing. */
const FILLER = /(?<!\p{L})(?:in|full|fully|on|the|del|de|du|reeds|já|ya|déjà|bereits|with|thanks?|thank|you|received|invoice|amount|total|status|am|vom|vollständig|komplett|dankend|betrag|rechnung|el|le|em|en|la|op|il|completo|intégralement|facture|factura|fattura|fatura|factuur|totalidad|importe|danke|gracias|merci|obrigado|grazie|bedankt)(?!\p{L})/giu;
const HOW = /(?<!\p{L})(?:by|via|per|par|por|mit|con|met|bank|transfer|cash|card|credit|debit|cheque|check|überweisung|bar|karte|kreditkarte|virement|carte|transferencia|transferência|tarjeta|bonifico|paypal|stripe|ideal|bancaire|bancaria|bancario|bacs|swish|spei|visa|mastercard|ending|konto)(?!\p{L})/giu;

/** A line about tax or a discount: "Cuota IVA" and "Ritenuta d'acconto" are no part payments. */
const taxed = (line: string) => TAX.test(line.replace(new RegExp(RECEIVED.source, "giu"), ""));
/** Whether a line says an invoice for `total` was paid: "all", "some" (with how much, when it says), "maybe" or not at all. */
export function paidIn(line: string, total: number | undefined): { how: "all" | "some" | "maybe"; money?: Money } | undefined {
  const all = moneyIn(line), sums = all.filter((m) => m.value !== 0), size = (m: Money) => Math.abs(m.value);
  // (nothing in it: a zero, a dash, a blank to fill in)
  if ((all.length && !sums.length) || /_{3,}|[|:][^\p{L}\p{N}]*$/u.test(line) || /[☐□]|\[ ?\]/.test(line)) return undefined;
  const less = total === undefined ? undefined : sums.findLast((m) => size(m) < total), whole = total !== undefined && sums.some((m) => size(m) === total), took = !!less && less.value < 0, received = RECEIVED.test(line) || PAGO.test(line);
  const some = { how: "some" as const, ...(less ? { money: less } : {}) };
  if (NOT_PAID.test(line)) return undefined;
  if (taxed(line) && !(SOME.test(line) && received)) return received ? { how: "maybe" } : undefined;
  if (SOME.test(line)) return received || took || (less && NAMED.test(line)) ? some : undefined;
  // (part of it, in percent, or a payment with a day or a minus)
  if (/\d\s?%/.test(line)) return received ? some : undefined;
  if (NAMED.test(line) && !received) return less?.exact && !LATE.test(line) && !kindOf(line.slice(0, less.from)) ? some : { how: "maybe" };
  if (!received) return undefined;
  if (less && !whole) return some;
  if (!PAID.test(line) && !PAGO.test(line)) return { how: "maybe" };
  let rest = line;
  const dates = datesIn(line);
  for (const d of dates) rest = rest.replace(d.text, " ");
  for (const m of sums) rest = rest.replace(m.text, " ");
  rest = rest.replace(new RegExp(PAID.source, "giu"), " ").replace(/(?<!\p{L})pago(?!\p{L})/giu, " ").replace(FILLER, " ");
  // ("Paid by bank transfer" may only say how to pay. With a day or the amount beside it, it was paid.)
  if (dates.length || whole) rest = rest.replace(HOW, " ");
  return { how: /[\p{L}\p{N}]/u.test(rest) ? "maybe" : "all" };
}
/** What the file says of payments: a part that isn't taken off `value` yet, or that it was paid. `told` is the whole line
 *  the agent pointed at. Without a value there is nothing to tell a part from the whole by, so nothing is settled. */
export function payments(text: string, value: number | undefined, told?: string): { part?: { line: string; money?: Money }; all?: string; maybe?: string } {
  const lines = text.split("\n"), values = new Set(lines.flatMap((l) => moneyIn(l)).filter((m) => m.exact).map((m) => m.value)), on = exactOn(lines), last = lines.findLastIndex((l) => value !== undefined && moneyIn(l).some((m) => m.value === value));
  // What a part is a part of: the largest total, when this amount is what is left of it.
  const most = value === undefined ? undefined : Math.max(value, ...totals(text).map((t) => t.value));
  // (a deposit that is billed adds up with the lines around it)
  const billed = (i: number) => { for (let a = i; a >= Math.max(0, i - 12); a--) { let n = 0; for (let b = a; b < on.length && b < i + 12; b++) { n += on[b]!.at(-1) ?? 0; if (b > i && a <= i && b !== a && lines.some((_, k) => k > b && on[k]!.includes(n))) return true; } } return on.some((x, k) => k > i && x.includes(on[i]!.at(-1)!)); };
  const some: { line: string; money?: Money }[] = [];
  let maybe: string | undefined;
  lines.forEach((l, i) => {
    if (l.length > 200) return;
    const p = paidIn(l, most), before = lines[i - 1] ?? "";
    if (!p) { const d = SOME.test(l) && !taxed(l) && !NOT_PAID.test(l) && value !== undefined && (i > last || !billed(i)) ? moneyIn(l).find((m) => m.exact && m.value > 0 && m.value < value) : undefined; if (d) some.push({ line: tidy(l), money: d }); }
    else if (p.how === "some") { if (p.money?.exact || p.money && /\|\s*\(?-?[^|]*$/.test(l) || !p.money && RECEIVED.test(l)) some.push({ line: tidy(l), ...(p.money ? { money: p.money } : {}) }); }
    else if (p.how === "all" ? !ELSE.test(before) : RECEIVED.test(l) && !/interest|zinsen|intérêt|late payment/iu.test(l) && l.length < 80 && !ELSE.test(l)) maybe ??= tidy(l);
  });
  const at = told ? lines.findIndex((l) => tidy(l, 999) === tidy(told, 999)) : -1;
  let mine = told ? paidIn(told, most) : undefined;
  if (mine?.how === "all" && (value === undefined || ELSE.test(lines[at - 1] ?? "") || some.length)) mine = { how: "maybe" };
  if (mine?.how === "some" && !some.length) some.push({ line: tidy(told!), ...(mine.money ? { money: mine.money } : {}) });
  // A part is off the amount already when the file also prints the two together: 1,950 still due, 500 paid, 2,450 in all.
  const sizes = some.flatMap((s) => (s.money ? [Math.abs(s.money.value)] : [])), off = (n: number) => value !== undefined && values.has(value + n);
  const open = sizes.length && off(sizes.reduce((a, b) => a + b, 0)) ? undefined : some.find((s) => !s.money || !off(Math.abs(s.money.value)));
  if (open) return { part: open };
  if (mine?.how === "all") return { all: told! };
  if (some.length) return {};
  // A line the agent took for a payment, and the app doesn't know what to make of.
  if (told && (mine || !(NOT_PAID.test(told) || moneyIn(told).some((m) => m.value === 0)))) return { maybe: tidy(told) };
  return maybe ? { maybe } : {};
}
