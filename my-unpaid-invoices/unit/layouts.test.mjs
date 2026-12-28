// Invoices as PDFs give their text, in seven languages, each with the right answer from an agent and a few wrong ones a
// model may give. A wrong answer must never be counted as sure. A right one that has to be checked is only a nuisance,
// so those are listed and kept few. Everybody in them is made up.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../dev/ts.mjs";
import { cases as printed } from "./cases/printed.mjs";
import { cases as tricky } from "./cases/tricky.mjs";

const { check } = await load("check.ts"), { blank, rows } = await load("invoices.ts"), { plainName } = await load("find.ts");
const pair = (x) => x && { value: x[0], quote: x[1] };
const sure = [], asked = [];
let right = 0, wrong = 0;
function run(text, a) {
  const [from, customer, number] = a.w, told = { kind: "invoice", lang: "en", from: { value: from, quote: from }, customer: { value: customer, quote: customer }, number: { value: number, quote: number }, amount: pair(a.a), issued: pair(a.i), due: pair(a.d), days: pair(a.n), paid: a.p && { quote: a.p } };
  return rows([{ ...blank("x.pdf", 1, 5, "text"), ...check({ name: "x.pdf", text }, told) }], { me: [plainName(from)] }, "2026-12-14")[0];
}
/** `is`: the amount, currency, due day, and whether it is still owed ("open"), "paid", or can only be asked about ("part"). */
function T(name, text, told, [value, cur, due, state = "open"], bad = {}) {
  const open = (r) => r.state === "overdue" || r.state === "coming", fits = (r) => (state === "paid" ? r.state === "paid" : state === "open" && open(r) && r.value === Math.round(value * 1000) && [cur].flat().includes(r.cur) && r.due === due);
  const r = run(text, told), say = (x) => `${x.state} ${x.value} ${x.cur} ${x.due} ${x.doubts.map((d) => d.text).join(" ")}`;
  right++;
  if (r.state === "check") { if (state === "open") asked.push(`${name}: ${say(r)}`); } else if (!fits(r)) sure.push(`${name}: ${say(r)}`);
  for (const [k, o] of Object.entries(bad)) { wrong++; const b = run(text, { ...told, ...o }); if (b.state !== "check" && b.state !== "aside" && !fits(b)) sure.push(`${name}, ${k}: ${say(b)}`); }
}

{
T("en1 vat+deposit", `Alder Studio Ltd | INVOICE
12 Mill Lane, Leeds LS1 4AB | Invoice number | INV-2041
Bill to | Invoice date | 14 October 2026
Harbour Foods Ltd | Payment due | 13 November 2026
Description | Qty | Rate | Amount
Brand workshop | 2 | £600.00 | £1,200.00
Logo files | 1 | £300.00 | £300.00
Subtotal | £1,500.00
VAT (20%) | £300.00
Total | £1,800.00
Deposit paid 1 October 2026 | -£500.00
Balance due | £1,300.00
Bank: Example Bank, sort code 00-00-00, account 00000000
We reserve the right to charge interest at 8% above base rate and a £40.00 fee on late payments.
Page 1 of 1`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "INV-2041"], a: ["1300.00", "Balance due | £1,300.00"], i: ["2026-10-14", "Invoice date | 14 October 2026"], d: ["2026-11-13", "Payment due | 13 November 2026"], p: "Deposit paid 1 October 2026 | -£500.00" }, [1300, "GBP", "2026-11-13"],
{ total: { a: ["1800.00", "Total | £1,800.00"] }, sub: { a: ["1500.00", "Subtotal | £1,500.00"] }, depdate: { d: ["2026-10-01", "Deposit paid 1 October 2026 | -£500.00"] }, paidfrag: { p: "paid 1 October 2026" } });
T("en2 two columns merged", `Alder Studio Ltd | Invoice
Invoice no. 2042 | Date: 14 October 2026
To: Harbour Foods Ltd
Website care, October | £1,000.00
Please make payment by bank transfer to the account shown below | Subtotal | £1,000.00
Account name Alder Studio Ltd, Example Bank | VAT 20% | £200.00
Sort code 00-00-00 | Total | £1,200.00
Payment terms: 30 days from date of invoice`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "2042"], a: ["1200.00", "Total | £1,200.00"], i: ["2026-10-14", "Date: 14 October 2026"], n: ["30", "Payment terms: 30 days from date of invoice"] }, [1200, "GBP", "2026-11-13"],
{ net: { a: ["1000.00", "Subtotal | £1,000.00"] }, item: { a: ["1000.00", "Website care, October | £1,000.00"] } });
T("en3 long left column hides balance", `Alder Studio Ltd | Invoice 2043
Harbour Foods Ltd | Invoice date 14 October 2026
Site build | £2,400.00
Thank you for your business, it was a pleasure to work with you all | Total | £2,400.00
All goods remain the property of Alder Studio Ltd until settled | Payment 3 Oct 2026 | -£900.00
Please make payment by bank transfer to the account shown here | Balance due | £1,500.00
Due date | 13 November 2026`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "2043"], a: ["1500.00", "Balance due | £1,500.00"], i: ["2026-10-14", "Invoice date 14 October 2026"], d: ["2026-11-13", "Due date | 13 November 2026"] }, [1500, "GBP", "2026-11-13"],
{ total: { a: ["2400.00", "Total | £2,400.00"] } });
T("en4 order date, terms", `Alder Studio Ltd
INVOICE 2044
Order date | 2 September 2026
Invoice date | 14 October 2026
Customer | Harbour Foods Ltd
Packaging design | £800.00
Total | £800.00
Delivery within 14 days. Payment within 30 days of invoice date.`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "2044"], a: ["800.00", "Total | £800.00"], i: ["2026-10-14", "Invoice date | 14 October 2026"], n: ["30", "Delivery within 14 days. Payment within 30 days of invoice date."] }, [800, "GBP", "2026-11-13"],
{ orderdate: { i: ["2026-09-02", "Order date | 2 September 2026"] }, delivdays: { n: ["14", "Delivery within 14 days. Payment within 30 days of invoice date."] }, delivdays2: { n: ["14", "Delivery within 14 days."] } });
T("en5 discount", `Alder Studio Ltd
Invoice # 2045 | 14 Oct 2026
Harbour Foods Ltd
Illustrations | $1,000.00
Less 10% discount | -$100.00
Net amount | $900.00
Sales tax 8% | $72.00
Total due | $972.00
All amounts in USD
Due by November 13, 2026`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "2045"], a: ["972.00", "Total due | $972.00"], i: ["2026-10-14", "14 Oct 2026"], d: ["2026-11-13", "Due by November 13, 2026"] }, [972, "USD", "2026-11-13"], { net: { a: ["900.00", "Net amount | $900.00"] } });
T("en6 retainer line", `Alder Studio Ltd
Invoice no. 2046
Harbour Foods Ltd
Invoice date | 14 October 2026
Due date | 28 October 2026
Monthly retainer, October 2026 | £2,000.00
Subtotal | £2,000.00
VAT 20% | £400.00
Total | £2,400.00`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "2046"], a: ["2400.00", "Total | £2,400.00"], i: ["2026-10-14", "Invoice date | 14 October 2026"], d: ["2026-10-28", "Due date | 28 October 2026"] }, [2400, "GBP", "2026-10-28"], { net: { a: ["2000.00", "Subtotal | £2,000.00"] } });
T("en7 total due within 30 days", `Alder Studio Ltd
Invoice no. 2047
Harbour Foods Ltd
Invoice date | 14 October 2026
Half day workshop | £400.00
Travel | £50.00
Net total | £450.00
VAT 20% | £90.00
Total due within 30 days | £540.00`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "2047"], a: ["540.00", "Total due within 30 days | £540.00"], i: ["2026-10-14", "Invoice date | 14 October 2026"], n: ["30", "Total due within 30 days | £540.00"] }, [540, "GBP", "2026-11-13"], { net: { a: ["450.00", "Net total | £450.00"] } });
T("en8 columns", `Alder Studio Ltd
Harbour Foods Ltd
Invoice no. | Invoice date | Due date | Amount due
2048 | 14 October 2026 | 13 November 2026 | €1,000.00
Copywriting | €1,000.00
Total | €1,000.00
VAT reverse charge: customer to account for VAT, Article 196 Directive 2006/112/EC
A late payment fee of €40.00 applies after the due date`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "2048"], a: ["1000.00", "Total | €1,000.00"], i: ["2026-10-14", "2048 | 14 October 2026 | 13 November 2026 | €1,000.00"], d: ["2026-11-13", "2048 | 14 October 2026 | 13 November 2026 | €1,000.00"] }, [1000, "EUR", "2026-11-13"], { issuedAsDue: { d: ["2026-10-14", "2048 | 14 October 2026 | 13 November 2026 | €1,000.00"] } });
T("en9 booking fee paid", `Alder Studio Ltd
Invoice no. 2049
Harbour Foods Ltd
Invoice date | 14 October 2026
Due date | 13 November 2026
Photography day | £1,500.00
Total | £1,500.00
Booking fee paid 3 October 2026
Interest is charged on sums not paid by 13 November 2026`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "2049"], a: ["1500.00", "Total | £1,500.00"], i: ["2026-10-14", "Invoice date | 14 October 2026"], d: ["2026-11-13", "Due date | 13 November 2026"], p: "Booking fee paid 3 October 2026" }, [1500, "GBP", "2026-11-13", "part"], { frag: { p: "paid 3 October 2026" }, frag2: { p: "paid by 13 November 2026" }, whole2: { p: "Interest is charged on sums not paid by 13 November 2026" }, none: { p: undefined } });
T("en10 amount misquoted, part paid", `Alder Studio Ltd
Invoice no. 2050
Harbour Foods Ltd
Invoice date | 14 October 2026
Due date | 13 November 2026
Total | £1,500.00
Paid | £500.00
Outstanding | £1,000.00`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "2050"], a: ["1000.00", "Outstanding | £1,000.00"], i: ["2026-10-14", "Invoice date | 14 October 2026"], d: ["2026-11-13", "Due date | 13 November 2026"], p: "Paid | £500.00" }, [1000, "GBP", "2026-11-13"], { misquote: { a: ["1000.00", "Outstanding: £1000.00"] }, noamount: { a: undefined }, dep: { a: ["500.00", "Paid | £500.00"] }, total: { a: ["1500.00", "Total | £1,500.00"] } });
T("de1", `Studio Birke GmbH | Rechnung
Rechnungsnummer | RE-2026-114
Rechnungsdatum | 14.10.2026
Leistungsdatum | 30.09.2026
Kunde | Hafen Kaffee AG
Pos | Beschreibung | Menge | Einzelpreis | Gesamt
1 | Webdesign | 10 | 90,00 € | 900,00 €
2 | Texte | 1 | 100,00 € | 100,00 €
Nettobetrag | 1.000,00 €
zzgl. 19 % MwSt. | 190,00 €
Rechnungsbetrag | 1.190,00 €
Zahlbar ohne Abzug bis 13.11.2026.
IBAN DE00 0000 0000 0000 0000 00
Seite 1 von 1`, { w: ["Studio Birke GmbH", "Hafen Kaffee AG", "RE-2026-114"], a: ["1190.00", "Rechnungsbetrag | 1.190,00 €"], i: ["2026-10-14", "Rechnungsdatum | 14.10.2026"], d: ["2026-11-13", "Zahlbar ohne Abzug bis 13.11.2026."] }, [1190, "EUR", "2026-11-13"], { net: { a: ["1000.00", "Nettobetrag | 1.000,00 €"] }, leistung: { d: ["2026-09-30", "Leistungsdatum | 30.09.2026"], i: undefined }, leistung2: { d: ["2026-09-30", "Leistungsdatum | 30.09.2026"] } });
T("de2 Skonto dates", `Studio Birke GmbH | Rechnung Nr. 115
Hafen Kaffee AG | Datum: 14.10.2026
Netto | 1.000,00 €
MwSt. 19% | 190,00 €
Gesamtbetrag | 1.190,00 €
Zahlbar bis 24.10.2026 mit 2 % Skonto (1.166,20 €), bis 13.11.2026 ohne Abzug.`, { w: ["Studio Birke GmbH", "Hafen Kaffee AG", "115"], a: ["1190.00", "Gesamtbetrag | 1.190,00 €"], i: ["2026-10-14", "Datum: 14.10.2026"], d: ["2026-11-13", "Zahlbar bis 24.10.2026 mit 2 % Skonto (1.166,20 €), bis 13.11.2026 ohne Abzug."] }, [1190, "EUR", "2026-11-13"], { skontotag: { d: ["2026-10-24", "Zahlbar bis 24.10.2026 mit 2 % Skonto (1.166,20 €), bis 13.11.2026 ohne Abzug."] }, skontobetrag: { a: ["1166.20", "Zahlbar bis 24.10.2026 mit 2 % Skonto (1.166,20 €), bis 13.11.2026 ohne Abzug."] } });
T("de3 Summe, Euro", `Studio Birke GmbH
Rechnung Nr. 116 vom 14.10.2026
Hafen Kaffee AG
Lektorat | 500,00
Zwischensumme | 500,00
Umsatzsteuer 7 % | 35,00
Summe | 535,00
Alle Beträge in Euro
Zahlungsziel: 14 Tage netto`, { w: ["Studio Birke GmbH", "Hafen Kaffee AG", "116"], a: ["535.00", "Summe | 535,00"], i: ["2026-10-14", "Rechnung Nr. 116 vom 14.10.2026"], n: ["14", "Zahlungsziel: 14 Tage netto"] }, [535, "EUR", "2026-10-28"], { net: { a: ["500.00", "Zwischensumme | 500,00"] } });
T("de4 zwei Steuersätze, Gesamt brutto", `Studio Birke GmbH
Rechnungs-Nr.: 117 | Rechnungsdatum: 14.10.2026
Hafen Kaffee AG
Gesamt netto 7 % | 200,00 €
Gesamt netto 19 % | 800,00 €
MwSt. 7 % | 14,00 €
MwSt. 19 % | 152,00 €
Gesamt brutto | 1.166,00 €
Bitte überweisen Sie den Betrag bis zum 13.11.2026 auf das unten genannte Konto.`, { w: ["Studio Birke GmbH", "Hafen Kaffee AG", "117"], a: ["1166.00", "Gesamt brutto | 1.166,00 €"], i: ["2026-10-14", "Rechnungsdatum: 14.10.2026"], d: ["2026-11-13", "Bitte überweisen Sie den Betrag bis zum 13.11.2026 auf das unten genannte Konto."] }, [1166, "EUR", "2026-11-13"], { net: { a: ["800.00", "Gesamt netto 19 % | 800,00 €"] } });
T("de5 Kleinunternehmer Anzahlung", `Lena Vogt Fotografie
Rechnung | Nr. 2026-118
Hafen Kaffee AG
14. Oktober 2026
Hochzeitsreportage | 1.800,00 €
Gesamtsumme | 1.800,00 €
abzgl. Anzahlung vom 01.09.2026 | -600,00 €
Restbetrag | 1.200,00 €
Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.
Der Betrag ist fällig am 28.10.2026.`, { w: ["Lena Vogt Fotografie", "Hafen Kaffee AG", "2026-118"], a: ["1200.00", "Restbetrag | 1.200,00 €"], i: ["2026-10-14", "14. Oktober 2026"], d: ["2026-10-28", "Der Betrag ist fällig am 28.10.2026."], p: "abzgl. Anzahlung vom 01.09.2026 | -600,00 €" }, [1200, "EUR", "2026-10-28"], { total: { a: ["1800.00", "Gesamtsumme | 1.800,00 €"] } });
T("fr1", `Atelier Bouleau SARL | FACTURE N° F-2026-031
Client | Café du Port
Date de facturation | 14/10/2026
Date d'échéance | 13/11/2026
Désignation | Qté | PU HT | Total HT
Identité visuelle | 1 | 900,00 € | 900,00 €
Carte de visite | 1 | 100,00 € | 100,00 €
Total HT | 1 000,00 €
TVA 20 % | 200,00 €
Total TTC | 1 200,00 €
En cas de retard de paiement, une indemnité forfaitaire de 40,00 € pour frais de recouvrement est due.
Pas d'escompte pour paiement anticipé.
IBAN FR00 0000 0000 0000 0000 00`, { w: ["Atelier Bouleau SARL", "Café du Port", "F-2026-031"], a: ["1200.00", "Total TTC | 1 200,00 €"], i: ["2026-10-14", "Date de facturation | 14/10/2026"], d: ["2026-11-13", "Date d'échéance | 13/11/2026"] }, [1200, "EUR", "2026-11-13"], { ht: { a: ["1000.00", "Total HT | 1 000,00 €"] }, fee: { a: ["40.00", "une indemnité forfaitaire de 40,00 € pour frais"] } });
T("fr2 réglée", `Atelier Bouleau SARL
Facture n° 032 du 14 octobre 2026
Café du Port
Total TTC | 480,00 €
Net à payer | 480,00 €
Échéance : 13 novembre 2026
Facture réglée le 3 novembre 2026 par virement`, { w: ["Atelier Bouleau SARL", "Café du Port", "032"], a: ["480.00", "Net à payer | 480,00 €"], i: ["2026-10-14", "Facture n° 032 du 14 octobre 2026"], d: ["2026-11-13", "Échéance : 13 novembre 2026"], p: "Facture réglée le 3 novembre 2026 par virement" }, [480, "EUR", "2026-11-13", "paid"]);
T("fr3 acompte, fin de mois", `Atelier Bouleau SARL
Facture n° 033
Café du Port
Date : 14 octobre 2026
Montant total HT | 2 000,00 €
TVA 20 % | 400,00 €
Montant total TTC | 2 400,00 €
Acompte versé le 1er septembre 2026 | - 720,00 €
Reste à payer | 1 680,00 €
Conditions de règlement : 30 jours fin de mois`, { w: ["Atelier Bouleau SARL", "Café du Port", "033"], a: ["1680.00", "Reste à payer | 1 680,00 €"], i: ["2026-10-14", "Date : 14 octobre 2026"], n: ["30", "Conditions de règlement : 30 jours fin de mois"], p: "Acompte versé le 1er septembre 2026 | - 720,00 €" }, [1680, "EUR", undefined, "part"], { ttc: { a: ["2400.00", "Montant total TTC | 2 400,00 €"] }, fragdays: { n: ["30", "Conditions de règlement : 30 jours"] } });
T("es1 IRPF + cuota", `Estudio Abedul SL | Factura
Factura nº | 2026/041
Fecha | 14/10/2026
Fecha de vencimiento | 13/11/2026
Cliente | Café del Puerto SL
Diseño de carta | 1.000,00 €
Base imponible | 1.000,00 €
Cuota IVA 21% | 210,00 €
Retención IRPF 15% | -150,00 €
Total factura | 1.060,00 €
Forma de pago: transferencia bancaria. IBAN ES00 0000 0000 0000 0000 00`, { w: ["Estudio Abedul SL", "Café del Puerto SL", "2026/041"], a: ["1060.00", "Total factura | 1.060,00 €"], i: ["2026-10-14", "Fecha | 14/10/2026"], d: ["2026-11-13", "Fecha de vencimiento | 13/11/2026"] }, [1060, "EUR", "2026-11-13"], { base: { a: ["1000.00", "Base imponible | 1.000,00 €"] }, forma: { p: "Forma de pago: transferencia bancaria." } });
T("es2 total bruto", `Estudio Abedul SL
FACTURA 2026/042 | 14 de octubre de 2026
Café del Puerto SL
Total bruto | 1.000,00 €
IVA 21% | 210,00 €
Retención IRPF 15% | -150,00 €
Líquido a percibir | 1.060,00 €
Pago a 30 días`, { w: ["Estudio Abedul SL", "Café del Puerto SL", "2026/042"], a: ["1060.00", "Líquido a percibir | 1.060,00 €"], i: ["2026-10-14", "14 de octubre de 2026"], n: ["30", "Pago a 30 días"] }, [1060, "EUR", "2026-11-13"], { bruto: { a: ["1000.00", "Total bruto | 1.000,00 €"] } });
T("it1 imponibile", `Studio Betulla Srl | Fattura n. 51/2026
Spett.le | Caffè del Porto Srl
Data | 14 ottobre 2026
Scadenza | 13 novembre 2026
Consulenza | 1.000,00 €
Totale imponibile | 1.000,00 €
Totale IVA 22% | 220,00 €
Totale fattura | 1.220,00 €`, { w: ["Studio Betulla Srl", "Caffè del Porto Srl", "51/2026"], a: ["1220.00", "Totale fattura | 1.220,00 €"], i: ["2026-10-14", "Data | 14 ottobre 2026"], d: ["2026-11-13", "Scadenza | 13 novembre 2026"] }, [1220, "EUR", "2026-11-13"], { net: { a: ["1000.00", "Totale imponibile | 1.000,00 €"] } });
T("it2 netto a pagare", `Studio Betulla Srl
Fattura n. 52
Caffè del Porto Srl
Data fattura: 14 ottobre 2026
Totale imponibile | € 1.000,00
IVA 22% | € 220,00
Ritenuta d'acconto 20% | € -200,00
Netto a pagare | € 1.020,00
Pagamento: bonifico bancario a 30 giorni data fattura`, { w: ["Studio Betulla Srl", "Caffè del Porto Srl", "52"], a: ["1020.00", "Netto a pagare | € 1.020,00"], i: ["2026-10-14", "Data fattura: 14 ottobre 2026"], n: ["30", "Pagamento: bonifico bancario a 30 giorni data fattura"] }, [1020, "EUR", "2026-11-13"], { net: { a: ["1000.00", "Totale imponibile | € 1.000,00"] } });
T("nl1", `Studio Berk B.V. | FACTUUR
Factuurnummer | 2026-061
Factuurdatum | 14-10-2026
Vervaldatum | 13-11-2026
Klant | Havenkoffie B.V.
Totaal excl. btw | € 1.000,00
Btw 21% | € 210,00
Totaal incl. btw | € 1.210,00
Gelieve het bedrag binnen 30 dagen over te maken op NL91 ABNA 0417 1643 00 t.n.v. Studio Berk`, { w: ["Studio Berk B.V.", "Havenkoffie B.V.", "2026-061"], a: ["1210.00", "Totaal incl. btw | € 1.210,00"], i: ["2026-10-14", "Factuurdatum | 14-10-2026"], d: ["2026-11-13", "Vervaldatum | 13-11-2026"] }, [1210, "EUR", "2026-11-13"], { net: { a: ["1000.00", "Totaal excl. btw | € 1.000,00"] } });
T("nl2 voldaan", `Studio Berk B.V.
Factuurnummer: 2026-062 | Factuurdatum: 14 oktober 2026
Havenkoffie B.V.
Subtotaal | € 500,00
Btw 21% | € 105,00
Te betalen | € 605,00
Betalingstermijn: 30 dagen
Voldaan op 3 november 2026 per iDEAL`, { w: ["Studio Berk B.V.", "Havenkoffie B.V.", "2026-062"], a: ["605.00", "Te betalen | € 605,00"], i: ["2026-10-14", "Factuurdatum: 14 oktober 2026"], n: ["30", "Betalingstermijn: 30 dagen"], p: "Voldaan op 3 november 2026 per iDEAL" }, [605, "EUR", "2026-11-13", "paid"]);
T("pt1", `Estúdio Bétula Lda | Fatura nº FT 2026/71
Cliente | Café do Porto Lda
Data de emissão | 14/10/2026
Data de vencimento | 13/11/2026
Total ilíquido | 1.000,00 €
Total de impostos | 230,00 €
Total a pagar | 1.230,00 €
Página 1 de 1`, { w: ["Estúdio Bétula Lda", "Café do Porto Lda", "FT 2026/71"], a: ["1230.00", "Total a pagar | 1.230,00 €"], i: ["2026-10-14", "Data de emissão | 14/10/2026"], d: ["2026-11-13", "Data de vencimento | 13/11/2026"] }, [1230, "EUR", "2026-11-13"], { net: { a: ["1000.00", "Total ilíquido | 1.000,00 €"] } });
T("pt2 liquidado", `Estúdio Bétula Lda
Fatura nº 72
Café do Porto Lda
Data: 14 de outubro de 2026
Total | 300,00 €
Vencimento: 13 de novembro de 2026
Liquidado em 3 de novembro de 2026`, { w: ["Estúdio Bétula Lda", "Café do Porto Lda", "72"], a: ["300.00", "Total | 300,00 €"], i: ["2026-10-14", "Data: 14 de outubro de 2026"], d: ["2026-11-13", "Vencimento: 13 de novembro de 2026"], p: "Liquidado em 3 de novembro de 2026" }, [300, "EUR", "2026-11-13", "paid"]);
T("ch QR", `Atelier Tanne GmbH
Rechnung Nr. 81
Hafen Kaffee AG
Datum | 14.10.2026
Honorar | 1'000.00
MWST 8.1% | 81.00
Total CHF | 1'081.00
Zahlbar innert 30 Tagen
Währung | Betrag
CHF | 1 081.00`, { w: ["Atelier Tanne GmbH", "Hafen Kaffee AG", "81"], a: ["1081.00", "Total CHF | 1'081.00"], i: ["2026-10-14", "Datum | 14.10.2026"], n: ["30", "Zahlbar innert 30 Tagen"] }, [1081, "CHF", "2026-11-13"], { net: { a: ["1000.00", "Honorar | 1'000.00"] } });
}
{
const EN = ["Alder Studio Ltd", "Harbour Foods Ltd", "3001"], enh = `Alder Studio Ltd\nInvoice no. 3001\nHarbour Foods Ltd\nInvoice date | 14 October 2026\n`, eni = ["2026-10-14", "Invoice date | 14 October 2026"], end = ["2026-11-13", "Due date | 13 November 2026"], D = "\nDue date | 13 November 2026", DUE = "2026-11-13";
const DE = ["Studio Birke GmbH", "Hafen Kaffee AG", "3002"], deh = `Studio Birke GmbH\nRechnung Nr. 3002\nHafen Kaffee AG\nRechnungsdatum | 14.10.2026\n`, dei = ["2026-10-14", "Rechnungsdatum | 14.10.2026"];
const FR = ["Atelier Bouleau SARL", "Café du Port", "3003"], frh = `Atelier Bouleau SARL\nFacture n° 3003\nCafé du Port\nDate de facture | 14/10/2026\n`, fri = ["2026-10-14", "Date de facture | 14/10/2026"];
const ES = ["Estudio Abedul SL", "Café del Puerto SL", "3004"], esh = `Estudio Abedul SL\nFactura nº 3004\nCafé del Puerto SL\nFecha | 14/10/2026\n`, esi = ["2026-10-14", "Fecha | 14/10/2026"];
const IT = ["Studio Betulla Srl", "Caffè del Porto Srl", "3005"], ith = `Studio Betulla Srl\nFattura n. 3005\nCaffè del Porto Srl\nData | 14/10/2026\n`, iti = ["2026-10-14", "Data | 14/10/2026"];
const NL = ["Studio Berk B.V.", "Havenkoffie B.V.", "3006"], nlh = `Studio Berk B.V.\nFactuurnummer 3006\nHavenkoffie B.V.\nFactuurdatum | 14-10-2026\n`, nli = ["2026-10-14", "Factuurdatum | 14-10-2026"];
const PT = ["Estúdio Bétula Lda", "Café do Porto Lda", "3007"], pth = `Estúdio Bétula Lda\nFatura nº 3007\nCafé do Porto Lda\nData | 14/10/2026\n`, pti = ["2026-10-14", "Data | 14/10/2026"];
T("it3 imponibile, netto a pagare", ith + "Totale imponibile | € 1.000,00\nIVA 22% | € 220,00\nNetto a pagare | € 1.220,00\nScadenza | 13/11/2026", { w: IT, i: iti, a: ["1220.00", "Netto a pagare | € 1.220,00"], d: [DUE, "Scadenza | 13/11/2026"] }, [1220, "EUR", DUE], { net: { a: ["1000.00", "Totale imponibile | € 1.000,00"] } });
T("it4 totale documento", ith + "Imponibile | 1.000,00 €\nIVA 22% | 220,00 €\nTotale documento | 1.220,00 €\nPagamento a 30 giorni", { w: IT, i: iti, a: ["1220.00", "Totale documento | 1.220,00 €"], n: ["30", "Pagamento a 30 giorni"] }, [1220, "EUR", DUE], { net: { a: ["1000.00", "Imponibile | 1.000,00 €"] } });
T("es3 total impuestos", esh + "Base imponible | 1.000,00 €\nTotal impuestos | 210,00 €\nTotal | 1.210,00 €\nVencimiento | 13/11/2026", { w: ES, i: esi, a: ["1210.00", "Total | 1.210,00 €"], d: [DUE, "Vencimiento | 13/11/2026"] }, [1210, "EUR", DUE], { base: { a: ["1000.00", "Base imponible | 1.000,00 €"] } });
T("es4 plain", esh + "Subtotal | 1.000,00 €\nIVA 21% | 210,00 €\nTOTAL A PAGAR | 1.210,00 €\nVencimiento: 30 días", { w: ES, i: esi, a: ["1210.00", "TOTAL A PAGAR | 1.210,00 €"], n: ["30", "Vencimiento: 30 días"] }, [1210, "EUR", DUE], { sub: { a: ["1000.00", "Subtotal | 1.000,00 €"] } });
T("es5 anticipo", esh + "Total | 1.210,00 €\nAnticipo recibido | -400,00 €\nPendiente de pago | 810,00 €\nVencimiento | 13/11/2026", { w: ES, i: esi, a: ["810.00", "Pendiente de pago | 810,00 €"], d: [DUE, "Vencimiento | 13/11/2026"], p: "Anticipo recibido | -400,00 €" }, [810, "EUR", DUE], { total: { a: ["1210.00", "Total | 1.210,00 €"] } });
T("fr4 columns HT TVA TTC", frh + "Prestation de conseil | 1 000,00 €\nMontant HT | TVA 20 % | Montant TTC\n1 000,00 € | 200,00 € | 1 200,00 €\nTVA acquittée sur les débits\nPaiement à 30 jours date de facture", { w: FR, i: fri, a: ["1200.00", "1 000,00 € | 200,00 € | 1 200,00 €"], n: ["30", "Paiement à 30 jours date de facture"] }, [1200, "EUR", DUE], { ht: { a: ["1000.00", "Prestation de conseil | 1 000,00 €"] } });
T("fr5 micro", frh + "Séance photo | 1 | 800,00 € | 800,00 €\nTotal | 800,00 €\nTVA non applicable, art. 293 B du CGI\nPaiement comptant à réception de la facture", { w: FR, i: fri, a: ["800.00", "Total | 800,00 €"], n: ["0", "Paiement comptant à réception de la facture"] }, [800, "EUR", "2026-10-14"], {});
T("fr6 remise, déjà réglé", frh + "Total HT | 1 000,00 €\nTotal TVA | 200,00 €\nTotal TTC | 1 200,00 €\nDéjà réglé | 400,00 €\nÀ régler avant le 13/11/2026 | 800,00 €", { w: FR, i: fri, a: ["800.00", "À régler avant le 13/11/2026 | 800,00 €"], d: [DUE, "À régler avant le 13/11/2026 | 800,00 €"], p: "Déjà réglé | 400,00 €" }, [800, "EUR", DUE], { ttc: { a: ["1200.00", "Total TTC | 1 200,00 €"] } });
T("fr7 date limite", frh + "Total TTC | 1 200,00 €\nDate de livraison | 25/09/2026\nDate limite de paiement | 13/11/2026", { w: FR, i: fri, a: ["1200.00", "Total TTC | 1 200,00 €"], d: [DUE, "Date limite de paiement | 13/11/2026"] }, [1200, "EUR", DUE], { livraison: { d: ["2026-09-25", "Date de livraison | 25/09/2026"] }, livraisonIssued: { i: ["2026-09-25", "Date de livraison | 25/09/2026"] } });
T("de6 Skonto own sentence", deh + "Netto | 1.000,00 €\nUSt. 19 % | 190,00 €\nGesamtbetrag | 1.190,00 €\nBei Zahlung innerhalb von 10 Tagen gewähren wir 2 % Skonto.\nZahlbar innerhalb von 30 Tagen ohne Abzug.", { w: DE, i: dei, a: ["1190.00", "Gesamtbetrag | 1.190,00 €"], n: ["30", "Zahlbar innerhalb von 30 Tagen ohne Abzug."] }, [1190, "EUR", DUE], { skonto: { n: ["10", "Bei Zahlung innerhalb von 10 Tagen gewähren wir 2 % Skonto."] }, net: { a: ["1000.00", "Netto | 1.000,00 €"] } });
T("de7 Zahlung vom", deh + "Gesamtbetrag | 1.190,00 €\nZahlung vom 01.10.2026 | -400,00 €\nNoch offen | 790,00 €\nZahlungsziel 13.11.2026", { w: DE, i: dei, a: ["790.00", "Noch offen | 790,00 €"], d: [DUE, "Zahlungsziel 13.11.2026"], p: "Zahlung vom 01.10.2026 | -400,00 €" }, [790, "EUR", DUE], { total: { a: ["1190.00", "Gesamtbetrag | 1.190,00 €"] }, totalOmitted: { a: ["1190.00", "Gesamtbetrag | 1.190,00 €"], p: undefined } });
T("de8 Endbetrag", deh + "Summe netto | 1.000,00 €\nUmsatzsteuer 19 % | 190,00 €\nEndbetrag | 1.190,00 €\nBitte überweisen Sie den Endbetrag innerhalb von 14 Tagen nach Rechnungserhalt.", { w: DE, i: dei, a: ["1190.00", "Endbetrag | 1.190,00 €"], n: ["14", "Bitte überweisen Sie den Endbetrag innerhalb von 14 Tagen nach Rechnungserhalt."] }, [1190, "EUR", "2026-10-28"], { net: { a: ["1000.00", "Summe netto | 1.000,00 €"] } });
T("de9 Summe label", deh + "Warenwert | 1.000,00 €\nMwSt. 19 % | 190,00 €\nSumme | 1.190,00 €\nZahlungsziel | 13.11.2026", { w: DE, i: dei, a: ["1190.00", "Summe | 1.190,00 €"], d: [DUE, "Zahlungsziel | 13.11.2026"] }, [1190, "EUR", DUE], { net: { a: ["1000.00", "Warenwert | 1.000,00 €"] } });
T("de10 Rechnungssumme/Rechnungsbetrag netto", deh + "Rechnungsbetrag netto | 1.000,00 €\nzzgl. 19 % USt. | 190,00 €\nRechnungsbetrag brutto | 1.190,00 €\nBetrag dankend erhalten am 03.11.2026", { w: DE, i: dei, a: ["1190.00", "Rechnungsbetrag brutto | 1.190,00 €"], p: "Betrag dankend erhalten am 03.11.2026" }, [1190, "EUR", undefined, "part"], { net: { a: ["1000.00", "Rechnungsbetrag netto | 1.000,00 €"] } });
T("nl3 voldoen", nlh + "Totaal exclusief btw | € 1.000,00\nBtw 21% | € 210,00\nTotaal inclusief btw | € 1.210,00\nLeverdatum | 25-09-2026\nTe voldoen vóór 13-11-2026", { w: NL, i: nli, a: ["1210.00", "Totaal inclusief btw | € 1.210,00"], d: [DUE, "Te voldoen vóór 13-11-2026"] }, [1210, "EUR", DUE], { net: { a: ["1000.00", "Totaal exclusief btw | € 1.000,00"] }, lever: { d: ["2026-09-25", "Leverdatum | 25-09-2026"] } });
T("nl4 plain", nlh + "Subtotaal | € 1.000,00\nBtw 21% | € 210,00\nTotaal | € 1.210,00\nBetaling binnen 30 dagen na factuurdatum", { w: NL, i: nli, a: ["1210.00", "Totaal | € 1.210,00"], n: ["30", "Betaling binnen 30 dagen na factuurdatum"] }, [1210, "EUR", DUE], { net: { a: ["1000.00", "Subtotaal | € 1.000,00"] } });
T("pt3 plain", pth + "Subtotal | 1.000,00 €\nIVA 23% | 230,00 €\nTotal | 1.230,00 €\nVencimento | 13/11/2026", { w: PT, i: pti, a: ["1230.00", "Total | 1.230,00 €"], d: [DUE, "Vencimento | 13/11/2026"] }, [1230, "EUR", DUE], { net: { a: ["1000.00", "Subtotal | 1.000,00 €"] } });
T("pt4 BR", pth + "Total de impostos | R$ 80,00\nValor total | R$ 1.080,00\nVencimento | 13/11/2026", { w: PT, i: pti, a: ["1080.00", "Valor total | R$ 1.080,00"], d: [DUE, "Vencimento | 13/11/2026"] }, [1080, "BRL", DUE], {});
T("en11 stripe", `Alder Studio Ltd\nInvoice number | ABC-0012\nDate of issue | October 14, 2026\nDate due | November 13, 2026\nBill to\nHarbour Foods Ltd\n$972.00 USD due November 13, 2026\nPay online\nDescription | Qty | Unit price | Amount\nIllustration | 1 | $900.00 | $900.00\nSubtotal | $900.00\nSales tax (8% on $900.00) | $72.00\nTotal | $972.00\nAmount due | $972.00 USD`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "ABC-0012"], i: ["2026-10-14", "Date of issue | October 14, 2026"], a: ["972.00", "Amount due | $972.00 USD"], d: [DUE, "Date due | November 13, 2026"] }, [972, "USD", DUE], { sub: { a: ["900.00", "Subtotal | $900.00"] } });
T("en12 quickbooks", `Alder Studio Ltd\nINVOICE 3012\nBILL TO | DATE | 10/14/2026\nHarbour Foods Ltd | DUE DATE | 11/13/2026\nTERMS | Net 30\nSUBTOTAL | 900.00\nTAX | 72.00\nTOTAL | 972.00\nPAYMENT | 300.00\nBALANCE DUE | $672.00`, { w: ["Alder Studio Ltd", "Harbour Foods Ltd", "3012"], i: ["2026-10-14", "DATE | 10/14/2026"], a: ["672.00", "BALANCE DUE | $672.00"], d: [DUE, "DUE DATE | 11/13/2026"], n: ["30", "TERMS | Net 30"], p: "PAYMENT | 300.00" }, [672, "$", DUE], { total: { a: ["972.00", "TOTAL | 972.00"] } });
T("en13 net 30 + interest one sentence", enh + "Total | $1,200.00\nPayment terms: net 30 days, 1.5% monthly interest on overdue balances", { w: EN, i: eni, a: ["1200.00", "Total | $1,200.00"], n: ["30", "Payment terms: net 30 days, 1.5% monthly interest on overdue balances"] }, [1200, "$", DUE], {});
T("en14 discount line own", enh + "Total | £1,200.00\n2% discount if paid within 10 days\nTerms: net 30 days", { w: EN, i: eni, a: ["1200.00", "Total | £1,200.00"], n: ["30", "Terms: net 30 days"] }, [1200, "GBP", DUE], { disc: { n: ["10", "2% discount if paid within 10 days"] } });
T("en15 total items", enh + "Subtotal (3 items) | £1,000.00\nVAT | £200.00\nTotal (3 items) | £1,200.00" + D, { w: EN, i: eni, a: ["1200.00", "Total (3 items) | £1,200.00"], d: end }, [1200, "GBP", DUE], { sub: { a: ["1000.00", "Subtotal (3 items) | £1,000.00"] } });
T("en16 total taxes", enh + "Subtotal | $1,000.00\nTotal taxes | $130.00\nTotal | $1,130.00 CAD" + D, { w: EN, i: eni, a: ["1130.00", "Total | $1,130.00 CAD"], d: end }, [1130, "CAD", DUE], { sub: { a: ["1000.00", "Subtotal | $1,000.00"] } });
T("en17 currency words + bank fee", enh + "Consulting | 1,200.00\nTotal | 1,200.00\nAll amounts in Canadian dollars. Wire fees of US$25.00 are borne by the client." + D, { w: EN, i: eni, a: ["1200.00", "Total | 1,200.00"], d: end }, [1200, "CAD", DUE], {});
T("en18 payment omitted", enh + "Total | £1,500.00\nPayment 3 October 2026 | -£500.00" + D, { w: EN, i: eni, a: ["1500.00", "Total | £1,500.00"], d: end, p: "Payment 3 October 2026 | -£500.00" }, [1500, "GBP", DUE, "part"], { omitted: { p: undefined } });
T("en19 deposit invoice + VAT", enh + "50% deposit for website | £600.00\nVAT 20% | £120.00\nTotal | £720.00" + D, { w: EN, i: eni, a: ["720.00", "Total | £720.00"], d: end }, [720, "GBP", DUE], { net: { a: ["600.00", "50% deposit for website | £600.00"] } });
T("en20 plain, two rates", enh + "Total excluding VAT | £1,100.00\nVAT 20% on £1,000.00 | £200.00\nVAT 0% on £100.00 | £0.00\nTotal including VAT | £1,300.00" + D + "\nCompany no. 09876543 | VAT no. GB 123 4567 89", { w: EN, i: eni, a: ["1300.00", "Total including VAT | £1,300.00"], d: end }, [1300, "GBP", DUE], { net: { a: ["1100.00", "Total excluding VAT | £1,100.00"] } });
T("en21 columns totals + due", enh + "Amount due | Due date\n€1,200.00 | 13 November 2026\nDesign | €1,000.00\nVAT 20% | €200.00", { w: EN, i: eni, a: ["1200.00", "€1,200.00 | 13 November 2026"], d: [DUE, "€1,200.00 | 13 November 2026"] }, [1200, "EUR", DUE], { net: { a: ["1000.00", "Design | €1,000.00"] } });
T("en22 invoice total + VAT right col", enh + "VAT no. GB123456789 | Subtotal | £1,000.00\nCompany no. 09876543 | VAT (20%) | £200.00\nVAT registered in England | Total | £1,200.00" + D, { w: EN, i: eni, a: ["1200.00", "Total | £1,200.00"], d: end }, [1200, "GBP", DUE], { sub: { a: ["1000.00", "Subtotal | £1,000.00"] } });
T("en23 previous invoice paid", enh + "Total | £1,200.00" + D + "\nInvoice 0299 was paid 3 November 2026, thank you.", { w: EN, i: eni, a: ["1200.00", "Total | £1,200.00"], d: end }, [1200, "GBP", DUE], { frag: { p: "paid 3 November 2026, thank you." }, whole: { p: "Invoice 0299 was paid 3 November 2026, thank you." } });
T("en24 please settle", enh + "Period | 1 September 2026 to 30 September 2026\nTotal | £1,200.00\nPlease settle this invoice by 13 November 2026.", { w: EN, i: eni, a: ["1200.00", "Total | £1,200.00"], d: [DUE, "Please settle this invoice by 13 November 2026."] }, [1200, "GBP", DUE], { period: { d: ["2026-09-30", "Period | 1 September 2026 to 30 September 2026"] }, periodIssued: { i: ["2026-09-30", "Period | 1 September 2026 to 30 September 2026"] } });
}
{
const EN = ["Alder Studio Ltd", "Harbour Foods Ltd", "3001"], enh = `Alder Studio Ltd\nInvoice no. 3001\nHarbour Foods Ltd\nInvoice date | 14 October 2026\n`, eni = ["2026-10-14", "Invoice date | 14 October 2026"], end = ["2026-11-13", "Due date | 13 November 2026"], D = "\nDue date | 13 November 2026", DUE = "2026-11-13";
const DE = ["Studio Birke GmbH", "Hafen Kaffee AG", "3002"], deh = `Studio Birke GmbH\nRechnung Nr. 3002\nHafen Kaffee AG\nRechnungsdatum | 14.10.2026\n`, dei = ["2026-10-14", "Rechnungsdatum | 14.10.2026"], DD = "\nFällig am | 13.11.2026", ded = [DUE, "Fällig am | 13.11.2026"];
const FR = ["Atelier Bouleau SARL", "Café du Port", "3003"], frh = `Atelier Bouleau SARL\nFacture n° 3003\nCafé du Port\nDate de facture | 14/10/2026\n`, fri = ["2026-10-14", "Date de facture | 14/10/2026"], FD = "\nÉchéance | 13/11/2026", frd = [DUE, "Échéance | 13/11/2026"];
const NL = ["Studio Berk B.V.", "Havenkoffie B.V.", "3006"], nlh = `Studio Berk B.V.\nFactuurnummer 3006\nHavenkoffie B.V.\nFactuurdatum | 14-10-2026\n`, nli = ["2026-10-14", "Factuurdatum | 14-10-2026"], ND = "\nVervaldatum | 13-11-2026", nld = [DUE, "Vervaldatum | 13-11-2026"];
const S = (n, w, h, i, d, D, net, tax, gross, v, cur = "EUR") => T(n, `${h}${net}\n${tax}\n${gross}${D}`, { w, i, d, a: [v[1], gross] }, [Number(v[1]), cur, DUE], { net: { a: [v[0], net] } });
S("c1 Gesamt/Bruttobetrag", DE, deh, dei, ded, DD, "Gesamt | 1.000,00 €", "MwSt. 19 % | 190,00 €", "Bruttobetrag | 1.190,00 €", ["1000.00", "1190.00"]);
S("c2 Gesamt/Rechnungsendbetrag", DE, deh, dei, ded, DD, "Gesamt | 1.000,00 €", "MwSt. 19 % | 190,00 €", "Rechnungsendbetrag | 1.190,00 €", ["1000.00", "1190.00"]);
S("c3 Nettobetrag/Bruttobetrag", DE, deh, dei, ded, DD, "Nettobetrag | 1.000,00 €", "MwSt. 19 % | 190,00 €", "Bruttobetrag | 1.190,00 €", ["1000.00", "1190.00"]);
S("c4 Total/to be paid", EN, enh, eni, end, D, "Total | £1,000.00", "VAT 20% | £200.00", "Amount to be paid | £1,200.00", ["1000.00", "1200.00"], "GBP");
S("c5 Total/Gross", EN, enh, eni, end, D, "Total | £1,000.00", "VAT 20% | £200.00", "Gross | £1,200.00", ["1000.00", "1200.00"], "GBP");
S("c6 Totaal/te voldoen", NL, nlh, nli, nld, ND, "Totaal | € 1.000,00", "Btw 21% | € 210,00", "Te voldoen | € 1.210,00", ["1000.00", "1210.00"]);
S("c7 Total/à régler", FR, frh, fri, frd, FD, "Total | 1 000,00 €", "TVA 20 % | 200,00 €", "Montant à régler | 1 200,00 €", ["1000.00", "1200.00"]);
S("c8 plain Net/Total", EN, enh, eni, end, D, "Net | £1,000.00", "VAT 20% | £200.00", "Total | £1,200.00", ["1000.00", "1200.00"], "GBP");
S("c9 Zwischensumme/Gesamtsumme", DE, deh, dei, ded, DD, "Zwischensumme | 1.000,00 €", "MwSt. 19 % | 190,00 €", "Gesamtsumme | 1.190,00 €", ["1000.00", "1190.00"]);
S("c10 Sous-total/Total TTC", FR, frh, fri, frd, FD, "Sous-total HT | 1 000,00 €", "TVA 20 % | 200,00 €", "Total TTC | 1 200,00 €", ["1000.00", "1200.00"]);
T("c11 total due then balance due", enh + "Total due | £1,800.00\nDeposit received 1 October 2026 | -£500.00\nBalance due | £1,300.00" + D, { w: EN, i: eni, d: end, a: ["1300.00", "Balance due | £1,300.00"], p: "Deposit received 1 October 2026 | -£500.00" }, [1300, "GBP", DUE], { total: { a: ["1800.00", "Total due | £1,800.00"] } });
T("c12 due both ways of writing", `Alder Studio Ltd\nInvoice no. 3001\nHarbour Foods Ltd\nInvoice date | 14/10/2026\nDue date | 05/11/2026\nTotal | £900.00\nPayment due by 5 November 2026`, { w: EN, i: ["2026-10-14", "Invoice date | 14/10/2026"], d: ["2026-11-05", "Due date | 05/11/2026"], a: ["900.00", "Total | £900.00"] }, [900, "GBP", "2026-11-05"]);
T("c13 previous invoice, paid on own line", enh + "Total | £1,200.00" + D + "\nYour last invoice\nPaid 3 October 2026", { w: EN, i: eni, d: end, a: ["1200.00", "Total | £1,200.00"] }, [1200, "GBP", DUE], { lastpaid: { p: "Paid 3 October 2026" } });
T("c14 paid by terms", enh + "Total | £1,200.00\nInvoices must be paid by 13 November 2026\nAccounts not paid in full by the due date are suspended", { w: EN, i: eni, d: [DUE, "Invoices must be paid by 13 November 2026"], a: ["1200.00", "Total | £1,200.00"] }, [1200, "GBP", DUE], { frag: { p: "paid by 13 November 2026" }, frag2: { p: "paid in full" } });
T("c15 part paid, amount quote off by a space", enh + "Total | £1,500.00\nPaid 1 October 2026 | £500.00\nBalance due | £1,000.00" + D, { w: EN, i: eni, d: end, a: ["1000.00", "Balance due | £1,000.00"], p: "Paid 1 October 2026 | £500.00" }, [1000, "GBP", DUE], { misquote: { a: ["1000.00", "Balance due | £ 1,000.00"] }, paidAsAmount: { a: ["500.00", "Paid 1 October 2026 | £500.00"] } });
T("c16 EOM fragment", enh + "Total | £1,200.00\nPayment 30 days end of month", { w: EN, i: eni, a: ["1200.00", "Total | £1,200.00"], n: ["30", "Payment 30 days end of month"] }, [1200, "GBP", "2026-11-30", "part"], { frag: { n: ["30", "Payment 30 days"] } });
T("c17 Überweisen + Lieferdatum", deh + "Lieferdatum | 25.09.2026\nGesamtbetrag | 1.190,00 €\nBitte überweisen Sie bis spätestens 13.11.2026.", { w: DE, i: dei, d: [DUE, "Bitte überweisen Sie bis spätestens 13.11.2026."], a: ["1190.00", "Gesamtbetrag | 1.190,00 €"] }, [1190, "EUR", DUE], { liefer: { d: ["2026-10-14", "Rechnungsdatum | 14.10.2026"] } });
T("c18 later unrelated date", deh + "Gesamtbetrag | 1.190,00 €\nZahlbar ohne Abzug bis 28.10.2026\nNächster Termin: 13.11.2026", { w: DE, i: dei, d: ["2026-10-28", "Zahlbar ohne Abzug bis 28.10.2026"], a: ["1190.00", "Gesamtbetrag | 1.190,00 €"] }, [1190, "EUR", "2026-10-28"], { termin: { d: [DUE, "Nächster Termin: 13.11.2026"] } });
T("c19 deposit invoice no VAT", enh + "Deposit 50% website | £600.00\nTotal | £600.00" + D, { w: EN, i: eni, d: end, a: ["600.00", "Total | £600.00"] }, [600, "GBP", DUE]);
T("c20 currency in words only", enh + "Consulting | 1,200.00\nTotal | 1,200.00\nAll prices in euros" + D, { w: EN, i: eni, d: end, a: ["1200.00", "Total | 1,200.00"] }, [1200, "EUR", DUE]);
}

for (const { name, text, told, truth, bad } of [...printed, ...tricky]) T(name, text, told, truth, bad);

test("no wrong answer is counted as sure", () => { assert.ok(right > 160 && wrong > 260, `${right} ${wrong}`); assert.deepEqual(sure, []); });
test("few right answers have to be checked", () => { assert.ok(asked.length <= 25, asked.join("\n")); });
