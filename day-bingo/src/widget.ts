// The widget: the card at a glance. Small shows the card as dots and how far to bingo; medium adds the next squares
// worth chasing; large shows the whole card with each square's name. Click it to open the page.

import { FREE, dayOf, lines, score, squareOf } from './squares';
import { activeCard, link, onChange, readDay, run, serveTools } from './store';

serveTools();

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const ui = { w: $('.widget'), dot: $('.race-dot'), mini: $('.mini'), big: $('.big'), what: $('.what'), next: $('.next'), line: $('.line') };

function sizeClass() {
  const wide = window.innerWidth > 200, tall = window.innerHeight > 200;
  ui.w.classList.toggle('is-wide', wide && !tall);
  ui.w.classList.toggle('is-large', wide && tall);
  return wide && tall ? 'large' : wide ? 'medium' : 'small';
}

let drawing = false, again = false;
async function draw() {
  if (drawing) { again = true; return; }
  drawing = true;
  try {
    do {
      again = false;
      const size = sizeClass();
      const [{ card, race }, day] = await Promise.all([activeCard(), readDay()]);
      ui.dot.hidden = !race.live;
      if (!card) {
        ui.mini.replaceChildren();
        ui.big.textContent = '';
        ui.what.textContent = 'No card yet';
        ui.next.textContent = '';
        ui.line.textContent = 'Open to set it up';
        continue;
      }
      const done = new Set(day.day === dayOf() ? Object.keys(day.got) : []);
      const s = score(card, done);
      const inLine = new Set(s.bingos.flatMap((n) => lines(card.size)[n]));
      const wanted = new Set(s.bingos.length ? [] : s.wanted);
      ui.mini.dataset.size = String(card.size);
      ui.mini.replaceChildren(...card.cells.map((id, i) => {
        const c = document.createElement('span');
        c.className = 'dot';
        if (id === FREE || done.has(id)) c.classList.add('is-on');
        if (inLine.has(i)) c.classList.add('is-line');
        if (wanted.has(i)) c.classList.add('is-wanted');
        if (size === 'large') c.textContent = id === FREE ? 'Free' : squareOf(id)!.short;
        return c;
      }));
      ui.big.textContent = s.bingos.length ? 'Bingo!' : `${s.toGo} to go`;
      ui.what.textContent = `${s.ticked} of ${s.total} ticked`;
      const chase = s.wanted.map((i) => squareOf(card.cells[i])?.short).filter(Boolean).slice(0, 3);
      ui.next.textContent = s.bingos.length ? '' : chase.length ? `Next: ${chase.join(', ')}` : '';
      const me = race.players.find((p) => p.participant === race.you);
      const best = race.players.filter((p) => p.participant !== race.you).sort((a, b) => b.done.length - a.done.length)[0];
      ui.line.textContent = race.live
        ? race.winner ? (race.winner.participant === race.you ? 'You won the race' : `${race.winner.name} won the race`) : best ? `Race: you ${me?.done.length ?? 0}, ${best.name} ${best.done.length}` : 'Race: waiting for your crew'
        : s.bingos.length ? `${s.bingos.length} line${s.bingos.length === 1 ? '' : 's'} today` : 'Ticks itself as you work';
    } while (again);
  } finally { drawing = false; }
}

ui.w.addEventListener('click', () => void window.lobby.openPage());
ui.w.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void window.lobby.openPage(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void draw(); });
window.addEventListener('resize', () => void draw());

onChange(() => void draw());
link();
run();
void draw();
setInterval(() => void draw(), 60_000);
