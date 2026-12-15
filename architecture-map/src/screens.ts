// The Screens map: what a person sees in a project and how they move between its screens. A short read of its own
// by the agent, made the first time that map is asked for: the pages, windows and dialogs with work of their own,
// each with the line that declares it, and the moves from one to another, each with the line that makes it. A
// project with nothing a person sees (a library, an API) has none, and says so.
import { answerOf, atOf, list, named, obj, slug, str, type ArchMap, type At } from './read';

export const SCR = 'scr:';   // (a screen's id on the map, apart from any part's)
// first: where the product opens. part: the part of the map whose code makes it.
export interface Screen { id: string; name: string; route?: string; area?: string; about: string; part?: string; first?: true; at?: At }
export interface Move { from: string; to: string; how: string; at?: At }   // no line: a guess
export interface Screens { summary: string; screens: Screen[]; moves: Move[]; more?: number }
export interface KeptScreens extends Screens { v: 1; project: string; map: number; at: number }

const MOST = 24;
const AT = '{"file": "<path relative to the project folder>", "line": <number>, "text": "<that line, as it is in the file>"}';
export function screensPrompt(folder: string): string {
  return [
    `You map the screens of a software project, for a person who did not write its code and has to direct the work on it. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    '',
    'The data below is one JSON object. "parts" is the project\'s parts as an earlier read named them: each with its id, its name and the code that makes it.',
    '',
    `1. "screens": what a person opens and sees. A page or route of a website or web app, a window, a screen of a phone app, a tab or a step that fills the view, and a dialog, sheet, popover or menu that has work of its own (sign in, checkout, a picker, settings). Not a button, a toast, a confirmation, or a component used inside screens; not a CLI's commands or an API's endpoints. Find them where the project declares them: a router's routes or its pages folder (app/, pages/, routes/), where windows and view controllers are made, navigation stacks, storyboards. ${MOST} at most, the ones most of the use goes through first; pages made from one template (every blog post, every product) are one screen. For each: "id"; "name", 1 to 3 words, as the person would call it; "route", the path or the name the code opens it by ("/settings/billing", "PreferencesWindow"); "area", 1 or 2 words for the area of the product it belongs to (Sign in, Settings, Checkout), the same words for the same area; "about", one plain sentence on what the person does there; "part", the id of the part in the data whose code makes it; "first": true where the product opens, on one screen or two; and "at", the line that declares it (the route's line, the page's or window's definition), with its file, its line number and its text copied from the file as you read it, never from memory.`,
    '2. "moves": how a person gets from one screen to another: a link, a button, a menu item, a redirect, a hotkey, the step after a form. "from" and "to" are screen ids; "how" is what the person does or what sends them, in a few words ("clicks Save", "after signing in", "the hotkey"); "at" is the line that makes the move (the link, the navigate or push call, the redirect). A move you believe and cannot show: leave its "at" out, and it is drawn as a guess. 60 at most, one for each pair of screens and direction. Every screen but the first is reached by a move when the code shows one.',
    `3. "more": how many screens you left out past ${MOST}.`,
    '4. "summary": one plain sentence on what a person can do in it.',
    '',
    'A project with nothing a person sees (a library, an API, a command-line tool): answer {"screens": []}.',
    '',
    'About 30 tool calls, however big the project is. Answer with one JSON object and nothing else, in this shape:',
    `{"summary": "<one plain sentence>", "screens": [{"id": "<short-kebab-id>", "name": "<1-3 words>", "route": "<path or name>", "area": "<1-2 words>", "about": "<one plain sentence>", "part": "<part id>", "first": true, "at": ${AT}}], "moves": [{"from": "<screen id>", "to": "<screen id>", "how": "<a few words>", "at": ${AT}}], "more": <number>}`,
    'Words are plain and short. Leave out a field that would be empty.',
  ].join('\n');
}
export const screensData = (m: ArchMap): string => JSON.stringify({ parts: m.parts.filter((p) => p.kind !== 'outside').map(({ id, name, paths }) => ({ id, name, paths })) });

// Checking what came back, as for a map: only these fields, each of its type and cut to size; every move between
// screens that are there. No screens is an answer: the project has none.
function checked(raw: unknown, parts?: Set<string>): Screens | undefined {
  const o = obj(raw);
  if (!o || !Array.isArray(o.screens)) return undefined;
  const screens = named(list(o.screens, MOST, (x): Screen | undefined => {
    const name = str(x.name, 40);
    if (!name) return undefined;
    const route = str(x.route, 80), area = str(x.area, 30), part = slug(str(x.part, 40)), at = atOf(x.at);
    return { id: slug(str(x.id, 40)) || slug(name), name, about: str(x.about, 300), ...(route ? { route } : {}), ...(area ? { area } : {}), ...(part && (!parts || parts.has(part)) ? { part } : {}), ...(x.first === true ? { first: true as const } : {}), ...(at ? { at } : {}) };
  }), 'screen');
  const ids = new Set(screens.map((s) => s.id)), id = (v: unknown) => { const s = slug(str(v, 40)); return ids.has(s) ? s : undefined; };
  const seen = new Set<string>();
  const moves = list(o.moves, 60, (x): Move | undefined => {
    const from = id(x.from), to = id(x.to), key = `${from}>${to}`;
    if (!from || !to || from === to || seen.has(key)) return undefined;
    seen.add(key);
    const at = atOf(x.at);
    return { from, to, how: str(x.how, 80), ...(at ? { at } : {}) };
  });
  const more = typeof o.more === 'number' && Number.isFinite(o.more) && o.more > 0 ? Math.round(o.more) : 0;
  return { summary: str(o.summary, 300), screens, moves, ...(more ? { more } : {}) };
}
export const screensOf = (text: string, m: ArchMap): Screens | undefined => answerOf(text, (raw) => checked(raw, new Set(m.parts.map((p) => p.id))));

// As it is kept, one per project, until the project is read again or this is.
// (map: when the map it was read for was built, as for what the project depends on)
export function keptScreensOf(raw: unknown): KeptScreens | undefined {
  const o = obj(raw), got = o?.v === 1 ? checked(o) : undefined;
  return o && got && typeof o.project === 'string' && typeof o.map === 'number' && typeof o.at === 'number' ? { v: 1, project: o.project, map: o.map, at: o.at, ...got } : undefined;
}

// How far each screen is from where the product opens, in moves: 0 for a first screen and for one that leads
// somewhere and no move reaches (a way in of its own, as a first-run screen; with neither, the first listed), and
// one more than the farthest for a screen no move touches.
export function depthsOf(sc: Screens): Map<string, number> {
  const into = new Set(sc.moves.map((m) => m.to)), out = new Set(sc.moves.map((m) => m.from));
  let starts = sc.screens.filter((s) => s.first || (out.has(s.id) && !into.has(s.id)));
  if (!starts.length) starts = sc.screens.slice(0, 1);
  const depth = new Map(starts.map((s) => [s.id, 0])), queue = starts.map((s) => s.id);
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    for (const m of sc.moves) if (m.from === at && !depth.has(m.to)) { depth.set(m.to, depth.get(at)! + 1); queue.push(m.to); }
  }
  const far = Math.max(0, ...depth.values()) + 1;
  for (const s of sc.screens) if (!depth.has(s.id)) depth.set(s.id, far);
  return depth;
}
