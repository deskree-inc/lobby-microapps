// The board widget: the table, green with a circle for each person while a standup is on, and one line saying so, or
// when the next one is. It has no
// buttons: a click opens the page, where the meeting is run and left.

import { serveTool } from './past';
import { mark } from './mark';
import { current, dayAndTime, nextOf, onWake } from './plan';
import { type Room } from './protocol';

// The tool comes first, before anything waits.
serveTool();

const shared = window.lobby.shared;
const line = document.querySelector('.line')!;
const dot = document.querySelector<HTMLElement>('.dot')!;
const state = document.querySelector('.state')!;
const pic = document.querySelector('.mark')!;

// In the session, and how many are in it: those the host let in once the standup says so, else everyone connected.
let inside = false;
let here = 0;
let room: Room | null = null;
let planned: number | null = null;   // when the team's next standup starts, from the folder it shares

function show() {
  const n = room ? room.seats.length : here;
  // The picture says the same: the table green with a circle for each person, or the table alone.
  const drawn = `${inside ? n : -1}`;
  if (pic.getAttribute('data-drawn') !== drawn) { pic.setAttribute('data-drawn', drawn); pic.replaceChildren(mark(56, inside ? n : 0, inside)); }
  dot.hidden = !inside;
  line.classList.toggle('is-live', inside);
  state.textContent = inside ? `Live · ${n} ${n === 1 ? 'person' : 'people'}` : planned === null ? 'No standup' : dayAndTime(planned);
}

shared.onChange((now) => {
  if (now && !inside) void shared.send({ t: 'ask' });
  inside = now !== undefined;
  here = now?.people.length ?? 0;
  if (!inside) room = null;
  show();
});
shared.onMessage((data) => {
  const m = data as Partial<Room> | null;
  if (m && typeof m === 'object' && m.t === 'room' && Array.isArray(m.seats) && Array.isArray(m.order)) { room = m as Room; show(); }
});
void shared.current().then((now) => {
  inside = now !== undefined;
  here = now?.people.length ?? 0;
  if (inside) void shared.send({ t: 'ask' });
  show();
}, () => show());

// The folder tells nobody when a teammate changes the plan, so it is read again every minute.
async function readPlan() {
  planned = nextOf((await current().catch(() => null))?.plan ?? null, Date.now());
  show();
}
void readPlan();
setInterval(() => void readPlan(), 60_000);
onWake();

document.addEventListener('click', () => { void window.lobby.openPage?.().catch(() => undefined); });
