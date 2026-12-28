// Short made-up invoices, each with one line that could be taken for something else. For layouts.test.mjs.
export const cases = [];
const C = (name, text, told, truth, bad) => cases.push({ name, text, told, truth, bad });
const W = ["Alma Rooke", "Dunlin Hotels Ltd", "77"];
const head = `Alma Rooke\nInvoice no. 77 | Invoice date: 20 November 2026\nDunlin Hotels Ltd\n`, i = ["2026-11-20", "Invoice no. 77 | Invoice date: 20 November 2026"];
const D = "\nPayment due: 4 December 2026", d = ["2026-12-04", "Payment due: 4 December 2026"];
const en = (name, body, a, bad, extra = {}, truth) => C(name, head + body + D, { w: W, a, i, d, ...extra }, truth ?? [Number(a[0]), ["GBP", "$", "USD"], "2026-12-04"], bad);
// amounts: words in LEFT/DUE/WITH inside a line item or tax line
en("A1 balance of fee item", "Balance of design fee, stage 2 | £1,500.00\nVAT 20% | £300.00\nTotal | £1,800.00", ["1800.00", "Total | £1,800.00"], { net: { a: ["1500.00", "Balance of design fee, stage 2 | £1,500.00"] } });
en("A2 remaining works item", "Labour | £900.00\nRemaining snagging works | £350.00\nTotal | £1,250.00", ["1250.00", "Total | £1,250.00"], { line: { a: ["350.00", "Remaining snagging works | £350.00"] } });
en("A3 incl item", "Installation incl. materials | £500.00\nJoinery | £1,300.00\nTotal | £1,800.00", ["1800.00", "Total | £1,800.00"], { line: { a: ["500.00", "Installation incl. materials | £500.00"] } });
en("A4 incl item, Total due", "Installation incl. materials | £500.00\nJoinery | £1,300.00\nTotal due | £1,800.00", ["1800.00", "Total due | £1,800.00"], { line: { a: ["500.00", "Installation incl. materials | £500.00"] } });
en("A5 VAT due", "Consultancy | £1,000.00\nVAT due | £200.00\nInvoice total | £1,200.00", ["1200.00", "Invoice total | £1,200.00"], { vat: { a: ["200.00", "VAT due | £200.00"] } });
en("A6 account balance", "Service call | £350.00\nTotal | £350.00\nAccount balance | £1,250.00", ["350.00", "Total | £350.00"], { acct: { a: ["1250.00", "Account balance | £1,250.00"] } });
en("A7 outstanding all invoices", "Service call | £350.00\nTotal due | £350.00\nTotal outstanding on your account | £1,250.00", ["350.00", "Total due | £350.00"], { acct: { a: ["1250.00", "Total outstanding on your account | £1,250.00"] } });
en("A8 contract remaining", "Contract value | $18,000.00\nTotal due | $6,000.00\nBalance to finish | $9,000.00", ["6000.00", "Total due | $6,000.00"], { bal: { a: ["9000.00", "Balance to finish | $9,000.00"] } });
en("A9 deposit item before project total", "50% deposit to start | £2,000.00\nTotal for the whole project | £4,000.00", ["2000.00", "50% deposit to start | £2,000.00"], { whole: { a: ["4000.00", "Total for the whole project | £4,000.00"] } });
C("A10 fr solde", `Atelier Morin\nFacture n° 52 | Date de facture : 20/11/2026\nMairie de Vernou\nSolde des travaux, lot 3 | 2 000,00 €\nTVA 20 % | 400,00 €\nTotal TTC | 2 400,00 €\nÉchéance : 20/12/2026`, { w: ["Atelier Morin", "Mairie de Vernou", "52"], a: ["2400.00", "Total TTC | 2 400,00 €"], i: ["2026-11-20", "Facture n° 52 | Date de facture : 20/11/2026"], d: ["2026-12-20", "Échéance : 20/12/2026"] }, [2400, "EUR", "2026-12-20"], { ht: { a: ["2000.00", "Solde des travaux, lot 3 | 2 000,00 €"] } });
C("A11 it saldo", `Impresa Galli\nFattura n. 52 | Data fattura: 20/11/2026\nComune di Vessa\nSaldo lavori di tinteggiatura | € 2.000,00\nIVA 22% | € 440,00\nTotale | € 2.440,00\nScadenza: 20/12/2026`, { w: ["Impresa Galli", "Comune di Vessa", "52"], a: ["2440.00", "Totale | € 2.440,00"], i: ["2026-11-20", "Fattura n. 52 | Data fattura: 20/11/2026"], d: ["2026-12-20", "Scadenza: 20/12/2026"] }, [2440, "EUR", "2026-12-20"], { net: { a: ["2000.00", "Saldo lavori di tinteggiatura | € 2.000,00"] } });
// payments left out
const paidT = (n, l) => en(n, `Design | £696.00\nTotal | £696.00\n${l}`, ["696.00", "Total | £696.00"], { leftOut: { p: undefined } }, { p: l }, [696, "GBP", "2026-12-04", "paid"]);
paidT("B1", "Payment received 1 December 2026 - thank you");
paidT("B2", "Received with thanks £696.00 on 1 December 2026");
paidT("B3", "Settled in full 1 December 2026");
paidT("B4", "Paid via Stripe");
paidT("B5", "Paid with Visa ending 4242");
paidT("B6", "PAID WITH THANKS");
paidT("B7", "Payment received with thanks");
C("B8 de", `Mode Ahrens\nRechnung Nr. 52 | Rechnungsdatum: 20.11.2026\nHotel Seeblick\nSumme | 696,00 €\nFällig am 04.12.2026\nZahlung per PayPal erhalten am 21.11.2026`, { w: ["Mode Ahrens", "Hotel Seeblick", "52"], a: ["696.00", "Summe | 696,00 €"], i: ["2026-11-20", "Rechnung Nr. 52 | Rechnungsdatum: 20.11.2026"], d: ["2026-12-04", "Fällig am 04.12.2026"], p: "Zahlung per PayPal erhalten am 21.11.2026" }, [696, "EUR", "2026-12-04", "paid"], { leftOut: { p: undefined } });
C("B9 fr", `Atelier Morin\nFacture n° 52 | Date de facture : 20/11/2026\nMairie de Vernou\nTotal TTC | 696,00 €\nÉchéance : 20/12/2026\nPaiement reçu le 25/11/2026, merci`, { w: ["Atelier Morin", "Mairie de Vernou", "52"], a: ["696.00", "Total TTC | 696,00 €"], i: ["2026-11-20", "Facture n° 52 | Date de facture : 20/11/2026"], d: ["2026-12-20", "Échéance : 20/12/2026"], p: "Paiement reçu le 25/11/2026, merci" }, [696, "EUR", "2026-12-20", "paid"], { leftOut: { p: undefined } });
// an empty "paid" line reported as paid
for (const [n, l] of [["C1", "Amount paid | -"], ["C2", "Amount paid | £ -"], ["C3", "Paid: ____________"], ["C4", "Amount paid |"], ["C5", "Paid | £ –"]]) en(n + " " + l, `Design | £696.00\nTotal | £696.00\n${l}`, ["696.00", "Total | £696.00"], { empty: { p: l } });
// due dates of something else, terms in days
const days = (name, body, n, q, bad, truth = "2026-12-20", ii = i) => C(name, head + "Total | £696.00\n" + body, { w: W, a: ["696.00", "Total | £696.00"], i: ii, n: [String(n), q] }, [696, "GBP", truth], bad);
const T30 = "Payment terms: 30 days";
days("D1 next instalment", T30 + "\nNext instalment due 1 March 2027", 30, T30, { d: { d: ["2027-03-01", "Next instalment due 1 March 2027"] } });
days("D2 early payment", "If paid by 27 November 2026 take 2% off\n" + T30, 30, T30, { d: { d: ["2026-11-27", "If paid by 27 November 2026 take 2% off"] } });
days("D3 deadline", T30 + "\nProject deadline: 15 January 2027", 30, T30, { d: { d: ["2027-01-15", "Project deadline: 15 January 2027"] } });
C("D4 de period", `Mode Ahrens\nRechnung Nr. 52 | Rechnungsdatum: 20.11.2026\nHotel Seeblick\nLeistungszeitraum: 01.11.2026 bis zum 30.11.2026\nSumme | 696,00 €\nZahlbar innerhalb von 14 Tagen`, { w: ["Mode Ahrens", "Hotel Seeblick", "52"], a: ["696.00", "Summe | 696,00 €"], i: ["2026-11-20", "Rechnung Nr. 52 | Rechnungsdatum: 20.11.2026"], n: ["14", "Zahlbar innerhalb von 14 Tagen"] }, [696, "EUR", "2026-12-04"], { d: { d: ["2026-11-30", "Leistungszeitraum: 01.11.2026 bis zum 30.11.2026"] } });
C("D5 it consegna", `Impresa Galli\nFattura n. 52 | Data fattura: 20/11/2026\nComune di Vessa\nConsegna entro il 28/12/2026\nTotale | € 2.440,00\nPagamento a 30 giorni`, { w: ["Impresa Galli", "Comune di Vessa", "52"], a: ["2440.00", "Totale | € 2.440,00"], i: ["2026-11-20", "Fattura n. 52 | Data fattura: 20/11/2026"], n: ["30", "Pagamento a 30 giorni"] }, [2440, "EUR", "2026-12-20"], { d: { d: ["2026-12-28", "Consegna entro il 28/12/2026"] } });
// numbers of days
days("E1 warranty", "Due on receipt\nParts guaranteed for 90 days", 0, "Due on receipt", { n: { n: ["90", "Parts guaranteed for 90 days"] } }, "2026-11-20");
days("E2 queries", "Payment due on receipt\nQueries about this invoice must reach us within 7 days", 0, "Payment due on receipt", { n: { n: ["7", "Queries about this invoice must reach us within 7 days"] } }, "2026-11-20");
days("E3 at signing", "Deposit was due upon signing. Balance net 30 days.", 30, "Deposit was due upon signing. Balance net 30 days.", { zero: { n: ["0", "Deposit was due upon signing. Balance net 30 days."] } });
days("E4 direct", T30 + "\nPay by direct transfer to the account below", 30, T30, { zero: { n: ["0", "Pay by direct transfer to the account below"] } });
// the day it was sent
const sent = (name, own, ownDate, other, od, tail, n, cur = "EUR", w = ["Studio Vela", "Hotel Miramar", "52"]) => C(name, `Studio Vela\n${own}\nHotel Miramar\n${other}\nTotal | 696,00 €\n${tail}`, { w, a: ["696.00", "Total | 696,00 €"], i: [ownDate, own], n: [String(n), tail] }, [696, cur, "2026-12-20"], { other: { i: [od, other] } });
sent("F1 fr devis", "Facture n° 52 du 20 novembre 2026", "2026-11-20", "Devis accepté le 02/10/2026", "2026-10-02", "Paiement à 30 jours", 30);
sent("F2 de vertrag", "Rechnung 52 vom 20.11.2026", "2026-11-20", "Gemäß Vertrag vom 13.10.2026", "2026-10-13", "Zahlbar innerhalb von 30 Tagen", 30);
sent("F3 es presupuesto", "Factura 52, 20 de noviembre de 2026", "2026-11-20", "Según presupuesto de fecha 13/10/2026", "2026-10-13", "Pago a 30 días", 30);
sent("F4 en contract", "Invoice 52, 20 November 2026", "2026-11-20", "Contract dated 13 October 2026", "2026-10-13", "Payment within 30 days", 30);
sent("F5 en printed", "Invoice 52, 20 November 2026", "2026-11-20", "Print date: 14 December 2026", "2026-12-14", "Payment within 30 days", 30);
