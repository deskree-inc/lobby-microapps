// The chat that takes the panel's place: a conversation with the person's agent about the map, the box a question
// is written in, and the list of a project's conversations. It is built from Lobby's own components (Panel header,
// Message, Prose, Source card, Chat input), so it is set as they are everywhere else. An answer comes in as it is written and is set as text
// (said.ts); when the agent drew a map, the answer ends in a rectangle with the map's name, and a click shows it.
// What is kept, one value a project: its newest conversations, and the maps they made.
import { count } from './card';
import { el, icon, spinner } from './icons';
import { mapOf, type About, type ArchMap } from './read';
import { plain, said, type Said } from './said';

// One exchange: what was asked, about what, the answer's words, the map it made (by id), and a line on how it
// ended when it did not end well.
export interface Turn { q: string; about?: About; a: string; made?: string; note?: string; at: number }
export interface Talk { id: string; at: number; turns: Turn[] }
export interface Made { id: string; name: string; at: number; talk: string; map: ArchMap }
export interface Kept { v: 1; talks: Talk[]; made: Made[] }
export const TALKS = 20;

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const ABOUT = ['part', 'flow', 'decision', 'weak', 'rule'] as const;
export function keptOf(raw: unknown): Kept {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const each = <T>(v: unknown, read: (x: Record<string, unknown>) => T | undefined): T[] =>
    (Array.isArray(v) ? v.flatMap((x) => { const got = x && typeof x === 'object' ? read(x as Record<string, unknown>) : undefined; return got ? [got] : []; }) : []);
  if (o.v !== 1) return { v: 1, talks: [], made: [] };
  const talks = each(o.talks, (t): Talk | undefined => {
    const id = text(t.id, 40), turns = each(t.turns, (u): Turn | undefined => {
      const q = text(u.q, 4000), a = (u.about && typeof u.about === 'object' ? u.about : {}) as Record<string, unknown>;
      const about = ABOUT.includes(a.what as About['what']) && text(a.id, 40) ? { what: a.what as About['what'], id: text(a.id, 40), name: text(a.name, 80) } : undefined;
      const made = text(u.made, 40), note = text(u.note, 200);
      return q ? { q, ...(about ? { about } : {}), a: text(u.a, 48 * 1024), ...(made ? { made } : {}), ...(note ? { note } : {}), at: typeof u.at === 'number' ? u.at : 0 } : undefined;
    });
    return id && turns.length ? { id, at: typeof t.at === 'number' ? t.at : 0, turns } : undefined;
  }).slice(0, TALKS);
  const made = each(o.made, (m): Made | undefined => {
    const id = text(m.id, 40), map = mapOf(m.map), talk = text(m.talk, 40);
    return id && map && talks.some((t) => t.id === talk) ? { id, name: text(m.name, 48) || 'Map', at: typeof m.at === 'number' ? m.at : 0, talk, map } : undefined;
  });
  return { v: 1, talks, made };
}
export const titleOf = (t: Talk | null) => plain(t?.turns[0]?.q ?? '', 60) || 'New conversation';

// What the chat can do to the page.
export interface ChatActs {
  send(words: string): void;
  stop(): void;
  close(): void;
  fresh(): void;                 // a new conversation
  open(talk: string): void;      // an earlier one
  list(on: boolean): void;       // the list of conversations, or back to the open one
  show(made: string): void;      // a map a conversation made, on the stage
  forget(): void;                // ask about nothing in particular
}
// What it shows: the list or the open conversation; the exchange on its way in it, if one is; whether any task of
// this page runs (one question at a time); what the question will be about; which made map is on the stage.
export interface ChatState {
  view: 'talk' | 'list';
  talk: Talk | null;
  talks: Talk[];
  made: Made[];
  running: { q: string; about?: About; at: number } | null;
  busy: boolean;
  about: About | null;
  shown: string | null;
  trouble?: { text: string; allow?: () => void };
  ago(at: number): string;
}

const ibtn = (name: Parameters<typeof icon>[0], label: string, onClick: () => void) => {
  const b = el('button', 'c-ibtn');
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.append(icon(name, 16));
  b.addEventListener('click', onClick);
  return b;
};

export function chatPanel(acts: ChatActs) {
  const root = el('div', 'chat'), head = el('div', 'x-ph'), log = el('div', 'chat-log'), foot = el('footer');
  root.append(head, log, foot);
  let state: ChatState | null = null, drawn = '';
  // The answer on its way, and the line under it that says what the agent is doing.
  let live: { said: Said; tick: HTMLElement; at: number; drawing: boolean } | null = null;

  // ---- the box a question is written in (Lobby's Chat input): one line to start; past a line the words take the
  // box's width and the button sits under them. Return sends, Shift and Return starts a line. While an answer is
  // on its way and nothing is written, the button stops it.
  // (a microapp's page is sandboxed without forms, so nothing here is sent by a form's submit)
  const form = el('div', 'x-composer'), grid = el('div', 'grid'), ed = el('div', 'ed'), go = el('button', 'cb send');
  go.type = 'button';
  ed.setAttribute('contenteditable', 'plaintext-only');
  ed.setAttribute('role', 'textbox');
  ed.setAttribute('aria-multiline', 'true');
  ed.setAttribute('aria-label', 'Ask about this map');
  grid.append(ed, go);
  form.append(grid);
  const written = () => ed.innerText.replace(/ /g, ' ').trim();
  const button = () => {
    const filled = !!written(), stop = !!state?.running && !filled, ready = filled && !state?.busy, label = stop ? 'Stop' : 'Send';
    go.className = `cb send${stop ? ' stop' : ready ? ' ready' : ''}`;
    go.disabled = !stop && !ready;
    if (go.title !== label) { go.title = label; go.setAttribute('aria-label', label); go.replaceChildren(icon(stop ? 'stop' : 'send', stop ? 12 : 18, stop ? 2.4 : 1.8)); }
  };
  const send = () => {
    const words = written();
    if (!words || state?.busy) return;
    ed.replaceChildren();
    size();
    acts.send(words);
  };
  const size = () => {
    if (!ed.textContent) { ed.replaceChildren(); form.classList.remove('stacked'); }   // (emptied, a line break may be left in it: the placeholder shows only in a box with nothing in it)
    else if (ed.scrollHeight > 34) form.classList.add('stacked');
  };
  ed.addEventListener('input', () => { size(); button(); });
  ed.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    if (e.key === 'Escape') { e.stopPropagation(); ed.blur(); }   // (the page's own Escape puts a picked part away)
  });
  go.addEventListener('click', () => { if (go.classList.contains('stop')) acts.stop(); else send(); });

  // A map a conversation made (Lobby's Source card): its name and what it holds. A click puts it on the stage.
  const mapButton = (m: Made, on: boolean) => {
    const b = el('button', `x-src${on ? ' on' : ''}`), top = el('div', 'top');
    b.type = 'button';
    b.title = on ? 'On the map now' : 'Show this map';
    top.append(el('div', 't', m.name), icon('layers', 14));
    b.append(top, el('div', 'd', `${count(m.map.parts.length, 'part')} · ${count(m.map.links.length, 'link')}`));
    b.addEventListener('click', () => acts.show(m.id));
    return b;
  };
  const asked = (q: string, about?: About) => [...(about ? [el('p', 'asked-about', about.name)] : []), el('div', 'x-user', q)];

  function draw(s: ChatState) {
    state = s;
    live = null;
    const listing = s.view === 'list', names = el('div'), btns = el('div', 'acts');
    names.append(el('div', 't', listing ? 'Conversations' : s.talk ? titleOf(s.talk) : 'Chat'));
    if (!listing && s.talks.length) btns.append(ibtn('history', 'Conversations', () => acts.list(true)));
    if (listing || s.talk) btns.append(ibtn('plus', 'New conversation', acts.fresh));
    btns.append(ibtn('close', 'Close chat', acts.close));
    head.replaceChildren(names, btns);
    // (drawn again for the same conversation, as when a map is picked from it: the log stays where it was read)
    const what = `${s.view}|${s.talk?.id ?? ''}|${s.talk?.turns.length ?? 0}|${!!s.running}`, at = what === drawn ? log.scrollTop : -1;
    drawn = what;

    if (listing) {
      const ul = el('ul', 'talks');
      for (const t of s.talks) {
        const li = el('li'), b = el('button', `c-item${t.id === s.talk?.id ? ' on' : ''}`), body = el('div', 'body');
        b.type = 'button';
        body.append(el('div', 't', titleOf(t)), el('div', 'd', `${s.ago(t.at)} · ${count(t.turns.length, 'question')}`));
        b.append(body);
        b.addEventListener('click', () => acts.open(t.id));
        li.append(b);
        for (const m of s.made.filter((x) => x.talk === t.id)) li.append(mapButton(m, m.id === s.shown));
        ul.append(li);
      }
      log.replaceChildren(ul);
      log.scrollTop = Math.max(at, 0);
      foot.replaceChildren();
      return;
    }

    const thread = el('div', 'x-thread');
    for (const t of s.talk?.turns ?? []) {
      const d = el('div', 'x-turn'), made = t.made ? s.made.find((m) => m.id === t.made) : undefined;
      d.append(...asked(t.q, t.about));
      if (t.a) { const a = said(); a.set(t.a); d.append(a.node); }
      if (made) d.append(mapButton(made, made.id === s.shown));
      if (t.note) d.append(el('p', 'note', t.note));
      thread.append(d);
    }
    if (s.running) {
      const d = el('div', 'x-turn'), a = said(), doing = el('p', 'doing'), tick = el('span');
      doing.append(spinner(), tick);
      d.append(...asked(s.running.q, s.running.about), a.node, doing);
      thread.append(d);
      live = { said: a, tick, at: s.running.at, drawing: false };
      beat();
    }
    if (!thread.childElementCount) {
      const none = el('div', 'chat-none');
      none.append(el('p', '', 'Ask about anything on this map, or ask for another map of the project: one feature, one flow, the inside of a part.'), el('p', '', 'To ask about one thing, pick it on the map first.'));
      log.replaceChildren(none);
    } else log.replaceChildren(thread);
    log.scrollTop = at >= 0 ? at : log.scrollHeight;

    foot.replaceChildren();
    if (s.trouble) {
      const t = el('p', 'trouble', s.trouble.text);
      t.setAttribute('role', 'alert');
      foot.append(t);
      if (s.trouble.allow) { const b = el('button', 'c-btn primary', 'Allow'); b.type = 'button'; b.addEventListener('click', s.trouble.allow); foot.append(b); }
    }
    if (s.about) {
      const chip = el('div', 'x-chip'), x = el('button');
      x.type = 'button';
      x.title = 'Ask about the whole map';
      x.setAttribute('aria-label', x.title);
      x.append(icon('close', 12));
      x.addEventListener('click', acts.forget);
      chip.append(el('span', '', 'About'), el('b', '', s.about.name), x);
      foot.append(chip);
    }
    ed.dataset.ph = s.about ? `Ask about ${s.about.name}` : 'Ask about this map';
    foot.append(form);
    size();
    button();
  }

  // The line under an answer on its way: what the agent is at, and for how long.
  function beat() {
    if (!live) return;
    live.tick.textContent = `${live.drawing ? 'Drawing the map' : live.said.node.childElementCount ? 'Writing' : 'Reading the project'}… ${Math.round((Date.now() - live.at) / 1000)}s`;
  }
  setInterval(beat, 1000);

  return {
    root,
    draw,
    // The answer so far. The log follows it down unless the person has scrolled up to read.
    stream(words: string, drawing: boolean) {
      if (!live) return;
      const follow = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
      live.said.set(words, true);
      live.drawing = drawing;
      beat();
      if (follow) log.scrollTop = log.scrollHeight;
    },
    focus() { ed.focus({ preventScroll: true }); },
  };
}
