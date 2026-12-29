// The Crew radio page: hosts or joins a crew, shows every agent's intent and every collision live, with what PR radar
// and Code city say about the place two agents meet. Names, agents and summaries are other people's words, so every
// piece of text goes on with textContent.

import { collisions, minutesLeft, pathLabel, type Collision, type CrewIntent } from './radio';
import { announce, annotate, clear, declare, everyone, link, readContext, refreshContext, serveTools, type Context } from './store';

// The tools come first, before anything waits, so a page loaded unseen for a call registers them in time.
serveTools();

const shared = window.lobby.shared;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const ui = {
  net: $('.net'), netText: $('.net-text'), copy: $<HTMLButtonElement>('.copy'), leave: $<HTMLButtonElement>('.leave'),
  start: $('.start'), host: $<HTMLButtonElement>('.host'), join: $<HTMLButtonElement>('.join'), problem: $('.problem'),
  hits: $('.hits'), hitsTitle: $('.hits-title'), hitList: $('.hit-list'),
  crewCount: $('.crew-count'), quiet: $('.quiet'), people: $('.people'),
  aPaths: $<HTMLInputElement>('.a-paths'), aProject: $<HTMLInputElement>('.a-project'), aAgent: $<HTMLInputElement>('.a-agent'), aGo: $<HTMLButtonElement>('.a-go'), aSaid: $('.a-said'),
  refresh: $<HTMLButtonElement>('.refresh'), checkPrs: $('.check-prs'), checkHot: $('.check-hot'),
  share: $<HTMLButtonElement>('.share'), shareSaid: $('.share-said'),
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const chip = (p: string, hit = false) => el('span', hit ? 'chip is-hit' : 'chip', pathLabel(p));
const ago = (iso: string | null | number) => {
  if (iso === null) return 'never';
  const m = Math.round((Date.now() - (typeof iso === 'number' ? iso : Date.parse(iso))) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`;
};

let lastHits = -1;

// --- drawing --------------------------------------------------------------------------------------------------

let drawing = false;
async function draw() {
  if (drawing) return;
  drawing = true;
  try {
    const [{ live, all, me }, ctx] = await Promise.all([everyone(), readContext()]);
    drawTop(live);
    const hits = collisions(all);
    drawHits(hits, me.participant, ctx);
    drawCrew(all, hits, me.participant);
    drawChecks(ctx);
    // A new collision is worth a fresh look at the other apps.
    if (hits.length > lastHits && lastHits >= 0) void refreshContext().then(draw, () => undefined);
    lastHits = hits.length;
  } finally { drawing = false; }
}

function drawTop(live: SharedNow | undefined) {
  ui.start.hidden = !!live;
  ui.copy.hidden = live?.role !== 'host';
  ui.leave.hidden = !live;
  ui.leave.textContent = live?.role === 'host' ? 'End crew' : 'Leave crew';
  ui.net.classList.toggle('is-on', live?.state === 'live');
  ui.net.classList.toggle('is-down', live?.state === 'reconnecting');
  ui.netText.textContent = !live ? 'This computer only' : live.state === 'reconnecting' ? 'Reconnecting' : `${live.people.length} in the crew: ${live.people.map((p) => p.name).join(', ')}`;
}

const whose = (i: CrewIntent, me: number) => (i.participant === me ? 'You' : i.name);

function drawHits(hits: Collision[], me: number, ctx: Context) {
  ui.hits.hidden = hits.length === 0;
  ui.hitsTitle.textContent = hits.length === 1 ? '1 collision' : `${hits.length} collisions`;
  ui.hitList.replaceChildren(...hits.map((hit) => {
    // This Lobby's own agent reads first.
    const c = hit.b.participant === me && hit.a.participant !== me ? { ...hit, a: hit.b, b: hit.a } : hit;
    const li = el('li', 'hit');
    const where = el('div', 'hit-where');
    where.append(el('span', undefined, c.a.project || c.b.project ? `${c.a.project || c.b.project}:` : 'Both at'), ...c.where.map((p) => chip(p, true)));
    const who = el('div', 'hit-who');
    for (const i of [c.a, c.b]) {
      const s = el('div', 'side-of');
      s.append(el('b', undefined, `${whose(i, me)} · ${i.agent}`), el('span', undefined, i.summary || i.paths.map(pathLabel).join(', ')));
      who.append(s);
    }
    li.append(where, who);
    const notes = annotate(ctx, c.a.project || c.b.project, c.where);
    if (notes.hot.length || notes.prs.length) {
      const facts = el('ul', 'facts');
      if (notes.hot.length) {
        const f = el('li');
        f.append(el('span', 'label', 'Busy files (Code city): '), document.createTextNode(notes.hot.map((h) => `${h.path} (${h.commits} commits)`).join(', ')));
        facts.append(f);
      }
      for (const p of notes.prs) {
        const f = el('li');
        const a = el('button', 'pr-link', `${p.repo}#${p.number}`);
        a.type = 'button';
        a.addEventListener('click', () => void window.lobby.openLink(p.url));
        f.append(el('span', 'label', 'Open PR that may touch it (PR radar): '), a, document.createTextNode(` ${p.title}`));
        facts.append(f);
      }
      li.append(facts);
    }
    return li;
  }));
}

function drawCrew(all: CrewIntent[], hits: Collision[], me: number) {
  ui.quiet.hidden = all.length > 0;
  const people = new Map<number, CrewIntent[]>();
  for (const i of all) people.set(i.participant, [...(people.get(i.participant) ?? []), i]);
  ui.crewCount.textContent = all.length ? `${all.length} agent${all.length === 1 ? '' : 's'}` : '';
  const order = [...people.keys()].sort((a, b) => (a === me ? -1 : b === me ? 1 : a - b));
  ui.people.replaceChildren(...order.map((p) => {
    const list = people.get(p)!;
    const li = el('li', 'person');
    li.append(el('h3', 'person-name', p === me ? 'You' : list[0].name));
    const agents = el('ul', 'agents');
    for (const i of list) {
      const met = hits.filter((h) => h.a === i || h.b === i);
      const where = new Set(met.flatMap((h) => h.where.map((w) => w.toLowerCase())));
      const row = el('li', met.length ? 'agent is-hit' : 'agent');
      const title = el('div', 'agent-title');
      title.append(el('b', undefined, i.agent));
      if (i.project) title.append(el('span', undefined, i.project));
      const end = el('div', 'agent-end');
      end.append(el('span', undefined, `${minutesLeft(i.until)} left`));
      if (p === me) {
        const b = el('button', 'c-btn ghost', 'Clear');
        b.type = 'button';
        b.setAttribute('aria-label', `Clear ${i.agent}`);
        b.addEventListener('click', () => void clear(i.agent).then(draw));
        end.append(b);
      }
      const paths = el('div', 'agent-paths');
      paths.append(...i.paths.map((x) => chip(x, [...where].some((w) => w === x.toLowerCase() || w.startsWith(`${x.toLowerCase()}/`) || x === ''))));
      row.append(title, end, paths);
      if (i.summary) row.append(el('p', 'agent-summary', i.summary));
      agents.append(row);
    }
    li.append(agents);
    return li;
  }));
}

function drawChecks(ctx: Context) {
  ui.checkPrs.textContent = ctx.problems.prs ?? (ctx.prs ? `PR radar: ${ctx.prs.list.length} open pull requests, read ${ago(ctx.prs.readAt)}.` : 'PR radar: not asked yet.');
  ui.checkHot.textContent = ctx.problems.hot ?? (ctx.hot ? `Code city: busiest files of ${ctx.hot.project}, drawn ${ago(ctx.hot.readAt)}.` : 'Code city: no city drawn yet.');
}

// --- actions --------------------------------------------------------------------------------------------------

const say = (text: string) => { ui.problem.textContent = text; };

ui.host.addEventListener('click', async () => {
  say('');
  const r = await shared.open().catch(() => ({ ok: false as const, reason: 'The crew could not be opened.' }));
  if (!r.ok) say(r.reason);
});
ui.join.addEventListener('click', async () => {
  say('');
  const r = await shared.join().catch(() => ({ ok: false as const, reason: '' }));
  if (!r.ok && r.reason && r.reason !== 'The person did not join.') say(r.reason);
});
ui.copy.addEventListener('click', async () => {
  const r = await shared.copyInvitation();
  ui.copy.textContent = r.ok ? 'Copied' : 'Copy invitation';
  setTimeout(() => { ui.copy.textContent = 'Copy invitation'; }, 1500);
});
ui.leave.addEventListener('click', () => void shared.leave());

ui.aGo.addEventListener('click', async () => {
  const paths = ui.aPaths.value.split(/[,\n]/).map((p) => p.trim()).filter(Boolean);
  if (!paths.length) { ui.aSaid.textContent = 'Name at least one file or folder.'; ui.aPaths.focus(); return; }
  try {
    const i = await declare({ agent: ui.aAgent.value.trim() || 'by hand', paths, project: ui.aProject.value.trim() });
    ui.aSaid.textContent = `On air as ${i.agent} until ${new Date(i.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
    ui.aPaths.value = '';
  } catch (e) { ui.aSaid.textContent = e instanceof Error ? e.message : 'That could not be announced.'; }
  void draw();
});
ui.aPaths.addEventListener('keydown', (e) => { if (e.key === 'Enter') ui.aGo.click(); });

ui.refresh.addEventListener('click', async () => {
  ui.refresh.disabled = true;
  await refreshContext().catch(() => undefined);
  ui.refresh.disabled = false;
  void draw();
});

ui.share.addEventListener('click', async () => {
  const ok = await window.lobby.permissions.request(['outside-tools', 'notifications']);
  ui.shareSaid.textContent = ok ? 'Agents outside Lobby can call Crew radio’s tools now, and you get a notification when yours collide.' : 'Not turned on. You can turn it on in Crew radio’s settings.';
});

// While the microapp is in a crew, Lobby keeps this page loaded unseen for the whole session: there it tells the
// person, and other apps, about each new collision as soon as the roster brings it, with nothing open on Home.
const where = typeof window.lobby.surface === 'function' ? window.lobby.surface().catch(() => 'page' as const) : Promise.resolve('page' as const);
link(() => {
  void draw();
  void where.then(async (surface) => {
    if (surface !== 'background') return;
    const { live, all, me } = await everyone();
    if (live) await announce(collisions(all), me.participant);
  });
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void draw(); });
// Agents announce through tools that write state; look again every few seconds, and keep the cross-checks fresh.
setInterval(() => { if (document.visibilityState === 'visible') void draw(); }, 3000);
setInterval(() => void refreshContext().then(draw, () => undefined), 2 * 60_000);
void refreshContext().then(draw, () => undefined);
void draw();
