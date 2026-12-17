// The board widget: the deck's mark and one line on where the table stands. A click opens the page.
// The line is built from host.js's table, so names never reach it: only counts and a card.

import { serveTool } from './history';
import { mark } from './mark';
import type { Table } from './protocol';

// The tool comes first, before anything waits.
serveTool();

const shared = window.lobby.shared;
const line = document.querySelector('.line')!;
document.querySelector('.mark')!.append(mark(40));

let inside = false;
let table: Table | null = null;

function show() {
  if (!inside) { line.textContent = 'Not in a session'; return; }
  if (!table) { line.textContent = 'In a session'; return; }
  const voters = table.seats.filter((s) => !s.watching);
  const voted = voters.filter((s) => s.voted).length;
  if (table.phase === 'revealed') line.textContent = `Estimate ${table.estimate ?? table.summary?.suggest ?? '–'}`;
  else line.textContent = `${voted} of ${voters.length} voted`;
}

shared.onChange((now) => {
  if (now && !inside) void shared.send({ t: 'ask' });
  inside = now !== undefined;
  if (!inside) table = null;
  show();
});
shared.onMessage((data) => {
  const m = data as Partial<Table> | null;
  if (m && typeof m === 'object' && m.t === 'table' && Array.isArray(m.seats)) { table = m as Table; show(); }
});
void shared.current().then((now) => {
  inside = now !== undefined;
  if (inside) void shared.send({ t: 'ask' });
  show();
}, () => show());

document.addEventListener('click', () => { void window.lobby.openPage?.().catch(() => undefined); });
