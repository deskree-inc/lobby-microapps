// The board widget: the mark and one line on where office hours stand. A click opens the page.
// The line is built from counts only, so no name or question reaches it.

import { serveTool } from './log';
import { mark } from './mark';
import { isItem, type Item, type Room } from './protocol';

// The tool comes first, before anything waits.
serveTool();

const shared = window.lobby.shared;
const line = document.querySelector('.line')!;
document.querySelector('.mark')!.append(mark(40));

let now: SharedNow | undefined;
let room: Room | null = null;
const items = new Map<string, Item['status']>();

function show() {
  if (!now) { line.textContent = 'Closed'; return; }
  const count = (s: Item['status']) => [...items.values()].filter((x) => x === s).length;
  const toLet = count('waiting');
  const answering = count('answering');
  if (now.role === 'host' && toLet > 0) line.textContent = `${toLet} to let through`;
  else if (answering > 0) line.textContent = 'Answering…';
  else if (count('queued') > 0) line.textContent = `${count('queued')} up next`;
  else line.textContent = room && !room.taking ? 'Paused' : `Open · ${now.people.length} here`;
}

shared.onChange((next) => {
  if (next && !now) void shared.send({ t: 'hello' });
  now = next;
  if (!now) { room = null; items.clear(); }
  show();
});
shared.onMessage((data) => {
  const m = data as Record<string, unknown> | null;
  if (!m || typeof m !== 'object') return;
  if (m.t === 'room' && Array.isArray(m.people)) room = m as unknown as Room;
  else if (m.t === 'item' && isItem(m.item)) items.set(m.item.id, m.item.status);
  show();
});
void shared.current().then((next) => {
  now = next;
  if (now) void shared.send({ t: 'hello' });
  show();
}, () => show());

document.addEventListener('click', () => { void window.lobby.openPage?.().catch(() => undefined); });
