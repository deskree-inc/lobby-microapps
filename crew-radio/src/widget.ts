// The widget on Home: how many collisions there are right now, or how many agents are on the radio. It hears the crew
// too and keeps the roster in state, as the page does; in a crew, Lobby also keeps the page loaded unseen for that.

import { collisions, pathLabel } from './radio';
import { everyone, link, refreshContext, serveTools } from './store';

serveTools();

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const ui = { box: $('.widget'), air: $('.air'), count: $('.count'), what: $('.what'), list: $('.list'), line: $('.line') };

let drawing = false;
async function draw() {
  if (drawing) return;
  drawing = true;
  try {
    const { live, all, me } = await everyone();
    const hits = collisions(all);
    const people = new Set(all.map((i) => i.participant)).size;
    ui.box.classList.toggle('is-wide', window.innerWidth > 220);
    ui.box.classList.toggle('is-alert', hits.length > 0);
    ui.air.classList.toggle('is-on', !!live);
    ui.air.title = live ? 'In a crew session' : 'Not in a crew session';
    if (hits.length) {
      ui.count.textContent = String(hits.length);
      ui.what.textContent = hits.length === 1 ? 'collision' : 'collisions';
    } else {
      ui.count.textContent = String(all.length);
      ui.what.textContent = all.length === 1 ? 'agent on air' : 'agents on air';
    }
    ui.line.textContent = live ? `${live.people.length} in the crew${people > 1 ? `, ${people} announcing` : ''}` : 'This computer only';

    const rows = hits.length
      ? hits.slice(0, 3).map((c) => item(`${pathLabel(c.where[0])}`, `${who(c.a, me.participant)} and ${who(c.b, me.participant)}`, true))
      : all.slice(0, 3).map((i) => item(i.paths.map(pathLabel).join(', '), who(i, me.participant), false));
    if (!rows.length) rows.push(item('Quiet', 'No agent has declared an intent', false));
    ui.list.replaceChildren(...rows);
  } finally { drawing = false; }
}

const who = (i: { name: string; agent: string; participant: number }, me: number) => `${i.participant === me ? 'your' : `${i.name}’s`} ${i.agent}`;

function item(top: string, sub: string, hit: boolean) {
  const li = document.createElement('li');
  if (hit) li.className = 'is-hit';
  const a = document.createElement('span'); a.className = 'top'; a.textContent = top;
  const b = document.createElement('span'); b.className = 'sub'; b.textContent = sub;
  li.append(a, b);
  return li;
}

link(() => void draw());
const open = () => void window.lobby.openPage();
ui.box.addEventListener('click', open);
ui.box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void draw(); });
window.addEventListener('resize', () => void draw());
// Agents announce through tools that write state, so look again every few seconds; and keep the cross-checks fresh.
setInterval(() => void draw(), 5000);
setInterval(() => void refreshContext().catch(() => undefined), 5 * 60_000);
void draw();
