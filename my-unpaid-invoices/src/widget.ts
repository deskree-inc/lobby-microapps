// The widget: what is overdue, and for how long. It is worked out from the saved invoices and today's date each time the
// board shows it. A click opens the page.
import { dayOf, showDay } from "./dates";
import { mustAsk, readInvoices, readSettings, rows, sums } from "./invoices";
import { show } from "./money";
import { serveTools } from "./tools";
import { listen } from "./watch";

serveTools();
listen(() => void refresh());

const $ = (id: string) => document.getElementById(id)!;
async function refresh(): Promise<void> {
  try {
    const all = await readInvoices(), set = await readSettings(), today = dayOf(new Date()), of = rows(all, set, today);
    const late = of.filter((r) => r.state === "overdue"), check = of.filter((r) => r.state === "check").length, coming = of.filter((r) => r.state === "coming").sort((a, b) => b.late - a.late);
    const total = sums(of, "overdue"), ask = mustAsk(all, set);
    const big = !all.length ? ["Who still owes you?"] : ask ? ["Which are yours?"] : total.length ? total.map((s) => show(s.value, s.cur)) : [check ? `${check} to check` : "Nothing overdue"];
    const oldest = Math.max(0, ...late.map((r) => r.late));
    const small = !all.length ? "Pick your invoices folder" : ask ? "One question, then it counts" : total.length ? `overdue ${late.length === 1 ? "for" : `on ${late.length} invoices, for up to`} ${oldest === 1 ? "1 day" : `${oldest.toLocaleString()} days`}` : coming[0]?.due ? `Next due ${showDay(coming[0].due)}` : "";
    $("big").replaceChildren(...big.slice(0, 3).map((t) => { const b = document.createElement("b"); b.textContent = t; return b; }));
    $("big").dataset["size"] = String(Math.max(...big.map((t) => t.length)) > 11 || big.length > 1 ? "s" : "l");
    $("text").textContent = small + (big.length > 3 ? `, and ${big.length - 3} more currencies` : "");
    $("check").textContent = total.length && check ? `${check} more to check` : "";
    $("open").className = total.length && !ask ? "late" : "";
  } catch (e) {
    $("text").textContent = e instanceof Error ? e.message : "Your invoices could not be read.";
  }
}
$("open").addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void refresh(); });
// (a new day starts with the widget still on show)
setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 60_000);
void refresh();
