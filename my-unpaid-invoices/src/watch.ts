// Once a day, while the person has asked for it, Lobby wakes the app and it compares due dates with today: no agent, no
// folder. It speaks up only about invoices that became overdue since it last did.
import { dayOf, showDay } from "./dates";
import { changeSettings, label, mustAsk, owed, readInvoices, readSettings, rows } from "./invoices";

export async function wake(now = new Date()): Promise<void> {
  const set = await readSettings(), today = dayOf(now);
  // (until the person said who they are, a late bill may be one they owe)
  if (mustAsk(await readInvoices(), set)) return;
  if (!set.tell || set.told === today || now.getHours() < 8) return;
  let mine = false;
  // (the widget and an open page may both be woken: the first to write today's date does it)
  await changeSettings((s) => { mine = s.told !== today; return mine ? { ...s, told: today } : s; });
  if (!mine) return;
  const since = set.told ?? "", late = rows(await readInvoices(), set, today).filter((r) => r.state === "overdue" && r.due! < today && r.due! >= since);
  if (!late.length) return;
  const [r] = late, one = late.length === 1;
  await window.lobby.notify({ title: one ? `${r!.customer} is late with ${label(r!)}`.slice(0, 80) : `${late.length} invoices are now overdue`, body: (one ? `${owed(r!)} was due on ${showDay(r!.due!)}.` : late.map((x) => `${x.customer}, ${owed(x)}`).join("; ")).slice(0, 240) });
}
export const canTell = () => typeof window.lobby.onWake === "function" && typeof window.lobby.notify === "function";
export const listen = (after: () => void) => { if (canTell()) window.lobby.onWake(() => { void wake().then(after, () => undefined); }); };
