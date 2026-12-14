// The chat that takes the panel's place: a conversation with the person's agent about the map, the box a question
// is written in, and the list of a project's conversations. It is built from Lobby's own components (Panel header,
// Message, Prose, Source card, Chat input), so it is set as they are everywhere else. A reply comes in as it is
// written and is set as text (said.ts): what the agent says on the way, dimmed, and then its answer; when the agent
// drew a map, the answer ends in a rectangle with the map's name, and a click shows it.
// What is kept, one value a project: its newest conversations, and the maps they made.
import { count } from './card';
import { el, icon, spinner } from './icons';
import { mapOf, type About, type ArchMap } from './read';
import { plain, said, type Said } from './said';

// One exchange: what was asked, about what, what the agent said on the way to its answer, the answer's words, the
// map it made (by id), and a line on how it ended when it did not end well.
export interface Turn { q: string; about?: About; way?: string[]; a: string; made?: string; note?: string; at: number }
export const WAY = 24, WAY_TEXT = 4000;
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
      const way = (Array.isArray(u.way) ? u.way : []).map((w) => text(w, WAY_TEXT)).filter(Boolean).slice(0, WAY);
      return q ? { q, ...(about ? { about } : {}), ...(way.length ? { way } : {}), a: text(u.a, 48 * 1024), ...(made ? { made } : {}), ...(note ? { note } : {}), at: typeof u.at === 'number' ? u.at : 0 } : undefined;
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
  list(): void;                  // the list of conversations
  show(made: string): void;      // a map a conversation made, on the stage
  forget(): void;                // ask about nothing in particular
}
// What it shows: the list of conversations (where the chat opens) or the open conversation, each with the box to
// ask in under it; the exchange on its way in it, if one is; whether any task of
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
  let state: ChatState | null = null, drawn = '', wasRunning = false;
  // The reply on its way: one element for each message the agent has written so far, and the line under them
  // that says what the agent is doing.
  let live: { saids: Said[]; doing: HTMLElement; tick: HTMLElement; at: number; drawing: boolean; size: number; wrote: number } | null = null;
  // What the agent said on the way to an answer (Lobby's Prose, as words on the way).
  const onTheWay = (words: string) => { const s = said(); s.set(words); s.node.classList.add('interim'); return s.node; };

  // ---- the box a question is written in (Lobby's Chat input): one line to start; past a line the words take the
  // box's width and the button sits under them. Return sends, Shift and Return starts a line. While an answer is
  // on its way and nothing is written, the button stops it.
  // (a microapp's page is sandboxed without forms, so nothing here is sent by a form's submit)
  const form = el('div', 'x-composer'), grid = el('div', 'grid'), ed = el('div', 'ed'), go = el('button', 'cb send');
  go.type = 'button';
  ed.setAttribute('contenteditable', 'plaintext-only');
  ed.setAttribute('role', 'textbox');
  ed.setAttribute('aria-multiline', 'true');
  ed.setAttribute('aria-label', 'Ask anything');
  grid.append(ed, go);
  form.append(grid);
  const written = () => ed.innerText.replace(/ /g, ' ').trim();
  const button = () => {
    const filled = !!written(), stop = !!state?.running && !filled, ready = filled && !state?.busy, label = stop ? 'Stop' : 'Send';
    go.className = `cb send${stop ? ' stop' : ready ? ' ready' : ''}`;
    go.disabled = !stop && !ready;
    if (go.title !== label) { go.title = label; go.setAttribute('aria-label', label); go.replaceChildren(icon(stop ? 'stop' : 'send', stop ? 12 : 18, 1.8)); }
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
    // (over the list, the header holds only Close, with no line under it)
    if (!listing) names.append(el('div', 't', s.talk?.turns.length ? titleOf(s.talk) : s.running ? plain(s.running.q, 60) : 'New conversation'));
    head.classList.toggle('bare', listing);
    log.classList.toggle('is-list', listing);
    if (!listing) btns.append(ibtn('history', 'Conversations', acts.list));
    if (!listing && s.talk) btns.append(ibtn('plus', 'New conversation', acts.fresh));
    btns.append(ibtn('close', 'Close chat', acts.close));
    head.replaceChildren(names, btns);
    // (drawn again for the same conversation, as when a map is picked from it or an answer ends: the log stays where
    // it was read, unless it was read to the end; a question just asked, or another conversation, opens at the end)
    const what = `${s.view}|${s.talk?.id ?? ''}`, justAsked = !!s.running && !wasRunning;
    const end = !listing && log.scrollHeight - log.scrollTop - log.clientHeight < 48;
    const at = what === drawn && !justAsked && !end ? log.scrollTop : -1;
    drawn = what;
    wasRunning = !!s.running;

    // What an empty chat says, in the list's place or a new conversation's.
    const none = () => {
      const d = el('div', 'chat-none');
      d.append(el('p', '', 'Ask about this map, or ask for a new one. Click anything on the map to ask about it.'));
      return d;
    };
    const thread = el('div', 'x-thread');
    if (listing) {
      // Under a History label (Lobby's Section header), a conversation a line: its first question, and when it was
      // last asked in.
      const ul = el('ul', 'talks'), label = el('div', 'c-sh normal', 'History');
      for (const t of s.talks) {
        const li = el('li'), b = el('button', `c-item${t.id === s.talk?.id ? ' on' : ''}`);
        b.type = 'button';
        b.append(el('div', 't', titleOf(t)), el('div', 'd', s.ago(t.at)));
        b.addEventListener('click', () => acts.open(t.id));
        li.append(b);
        ul.append(li);
      }
      if (s.talks.length) log.replaceChildren(label, ul); else log.replaceChildren(none());
      log.classList.toggle('is-empty', !s.talks.length);
      log.scrollTop = Math.max(at, 0);
    } else {
      for (const t of s.talk?.turns ?? []) {
        const d = el('div', 'x-turn'), made = t.made ? s.made.find((m) => m.id === t.made) : undefined;
        d.append(...asked(t.q, t.about), ...(t.way ?? []).map(onTheWay));
        if (t.a) { const a = said(); a.set(t.a); d.append(a.node); }
        if (made) d.append(mapButton(made, made.id === s.shown));
        if (t.note) d.append(el('p', 'note', t.note));
        thread.append(d);
      }
      if (s.running) {
        const d = el('div', 'x-turn'), doing = el('p', 'doing'), tick = el('span');
        doing.append(spinner(), tick);
        d.append(...asked(s.running.q, s.running.about), doing);
        thread.append(d);
        live = { saids: [], doing, tick, at: s.running.at, drawing: false, size: 0, wrote: 0 };
        beat();
      }
      log.replaceChildren(thread.childElementCount ? thread : none());
      log.classList.toggle('is-empty', !thread.childElementCount);
      log.scrollTop = at >= 0 ? at : log.scrollHeight;
    }

    // (the box is put back in place, and keeps the caret if it had it: a question may be under way while an
    // answer ends)
    const typing = document.activeElement === ed;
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
    ed.dataset.ph = s.about ? `Ask about ${s.about.name}` : 'Ask anything';
    foot.append(form);
    if (typing) ed.focus({ preventScroll: true });
    size();
    button();
  }

  // The line under a reply on its way: what the agent is at, and for how long. Lobby says nothing of the tools a
  // task uses, so a pause in the words is taken as the agent reading.
  function beat() {
    if (!live) return;
    live.tick.textContent = `${live.drawing ? 'Drawing the map' : Date.now() - live.wrote < 1500 ? 'Writing' : 'Reading the project'}… ${Math.round((Date.now() - live.at) / 1000)}s`;
  }
  setInterval(beat, 1000);

  return {
    root,
    draw,
    // The reply so far, a string for each message the agent has written. The last is the one being written; each
    // one before it turned out to be something said on the way, and is dimmed once the next begins. The log follows
    // the words down unless the person has scrolled up to read.
    stream(parts: string[], drawing: boolean) {
      if (!live) return;
      const now = live, follow = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
      parts.forEach((words, i) => {
        let s = now.saids[i];
        if (!s) { s = said(); now.saids.push(s); now.doing.before(s.node); }
        if (i === parts.length - 1) s.set(words, true);
        else if (!s.node.classList.contains('interim')) { s.set(words); s.node.classList.add('interim'); }
      });
      const size = parts.reduce((n, p) => n + p.length, parts.length);
      if (size !== now.size || (drawing && !now.drawing)) now.wrote = Date.now();
      now.size = size;
      now.drawing = drawing;
      beat();
      if (follow) log.scrollTop = log.scrollHeight;
    },
    focus() { ed.focus({ preventScroll: true }); },
  };
}
