// The tool agents can call: what is owed, as the page shows it. Nothing here marks an invoice paid or changes one.
import { dayOf } from "./dates";
import { fileOf, mustAsk, readInvoices, readSettings, rows, type Row } from "./invoices";
import { show } from "./money";

export function serveTools(): void {
  document.modelContext.registerTool({
    name: "list_unpaid",
    execute: async ({ customer }: { customer?: string }) => {
      const today = dayOf(new Date()), known = await readInvoices(), set = await readSettings(), all = rows(known, set, today), want = customer?.trim().toLowerCase();
      if (mustAsk(known, set)) return { today, unpaid: [], note: "Not known yet: the folder holds invoices from several senders, and the person still has to open the app and say which of them they are." };
      const of = all.filter((r) => (r.state === "overdue" || r.state === "coming" || r.state === "check") && (!want || r.customer.toLowerCase().includes(want))).sort((a, b) => b.late - a.late);
      const tell = (r: Row) => ({
        customer: r.customer, ...(r.number ? { number: r.number } : {}), ...(r.left === undefined ? {} : { still_owed: show(r.left, r.cur, "en-GB"), currency: r.cur || "not known" }), ...(r.due ? { due: r.due, days_late: Math.max(0, r.late) } : {}),
        ...(r.state === "check" ? { to_check: r.doubts.map((d) => d.text) } : {}), ...(r.inv.reminded.length ? { reminded_on: r.inv.reminded.slice(-5) } : {}), file: fileOf(r.inv.path) || "entered by hand",
      });
      const told = (n: number) => ({ today, unpaid: of.slice(0, n).map(tell), ...(of.length > n ? { not_shown: of.length - n } : {}), note: "Invoices with to_check are doubtful: do not state their amount or date as certain. Payments are only known when the person marked them." });
      for (let n = Math.min(of.length, 200); ; n = Math.floor(n / 2)) { const r = told(n); if (n === 0 || new TextEncoder().encode(JSON.stringify(r)).length < 90_000) return r; }
    },
  });
}
