// The board widget: the mark and one line on where the standup stands. A click opens the page, where voice lives.

import { serveTool } from './past';
import { mark } from './mark';
import { clock, type Room } from './protocol';

// The tool comes first, before anything waits.
serveTool();

const shared = window.lobby.shared;
const line = document.querySelector('.line')!;
document.querySelector('.mark')!.append(mark(40));

let inside = false;
let room: Room | null = null;
let skew = 0;

function show() {
  if (!inside) { line.textContent = 'Not in a standup'; return; }
  if (!room) { line.textContent = 'In a standup'; return; }
  if (room.phase === 'gathering') {
    line.textContent = `${room.seats.filter((s) => s.update).length} of ${room.seats.length} ready`;
  } else if (room.phase === 'running') {
    const who = room.seats.find((s) => s.p === room!.order[room!.turn]);
    const left = room.startedAt === null ? 0 : room.seconds * 1000 - (Date.now() + skew - room.startedAt);
    line.textContent = `${who?.name ?? 'Next'} · ${left >= 0 ? clock(left) : `+${clock(-left)}`}`;
  } else line.textContent = 'Standup done';
}
setInterval(() => { if (room?.phase === 'running') show(); }, 1000);

shared.onChange((now) => {
  if (now && !inside) void shared.send({ t: 'ask' });
  inside = now !== undefined;
  if (!inside) room = null;
  show();
});
shared.onMessage((data) => {
  const m = data as Partial<Room> | null;
  if (m && typeof m === 'object' && m.t === 'room' && Array.isArray(m.seats) && Array.isArray(m.order)) { room = m as Room; skew = room.now - Date.now(); show(); }
});
void shared.current().then((now) => {
  inside = now !== undefined;
  if (inside) void shared.send({ t: 'ask' });
  show();
}, () => show());

document.addEventListener('click', () => { void window.lobby.openPage?.().catch(() => undefined); });
