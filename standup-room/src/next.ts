// The next standup, on the start screen: when the team meets, who planned it, a form to plan or change it, and
// reminders. What it shows comes from the folder the team shares (plan.ts), so it is there with nobody else online.

import { type Change, type Plan, type Repeat, REPEATS, askToRemind, current, dayAndTime, nextOf, onWake, pick, reminding, save, status, stopReminding, supported, zoneHere } from './plan';

type Btn = HTMLButtonElement;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const ui = {
  box: $('.next'), none: $('.next-none'), pick: $<Btn>('.next-pick'),
  has: $('.next-has'), when: $('.next-when'), about: $('.next-about'), plan: $<Btn>('.next-plan'), off: $<Btn>('.next-off'),
  form: $<HTMLFormElement>('.next-form'), at: $<HTMLInputElement>('.next-at'), repeat: $<HTMLSelectElement>('.next-repeat'), save: $<Btn>('.next-save'), back: $<Btn>('.next-back'),
  foot: $('.next-foot'), where: $('.next-where'), change: $<Btn>('.next-change'), remind: $<Btn>('.next-remind'), problem: $('.next-problem'),
};
const REPEAT: Record<Repeat, string> = { once: '', weekdays: 'every weekday', weekly: 'every week' };

let shown: Change | null = null;
let ready = false;
let editing = false;
let busy = false;
let openedAt = '';             // the time the form opened with

const two = (n: number) => String(n).padStart(2, '0');
const local = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };

// What the form opens with: the plan as it stands, else 10 in the morning on the next weekday.
function suggested(): { at: number; repeat: Repeat } {
  const at = nextOf(shown?.plan ?? null, Date.now());
  if (at !== null) return { at, repeat: shown!.plan!.repeat };
  const d = new Date();
  do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6);
  d.setHours(10, 0, 0, 0);
  return { at: d.getTime(), repeat: 'weekdays' };
}

function show() {
  const at = nextOf(shown?.plan ?? null, Date.now());
  ui.none.hidden = ready;
  ui.has.hidden = !ready || editing;
  ui.form.hidden = !ready || !editing;
  ui.foot.hidden = !ready || editing;
  ui.when.textContent = at === null ? 'No standup planned' : dayAndTime(at);
  const about = at === null ? [] : [REPEAT[shown!.plan!.repeat], shown!.by && `planned by ${shown!.by}`].filter(Boolean).join(', ');
  ui.about.textContent = about.length === 0 ? '' : `${about[0]!.toUpperCase()}${about.slice(1)}`;
  ui.about.hidden = about.length === 0;
  ui.plan.textContent = at === null ? 'Plan a standup' : 'Change time';
  ui.off.hidden = at === null;
}

let drawn = 0;
export async function drawNext(): Promise<void> {
  if (!supported()) { ui.box.hidden = true; return; }
  const mine = ++drawn;
  const [f, c, on] = await Promise.all([status(), current(), reminding()]);
  if (mine !== drawn) return;   // a later call has newer data
  ui.box.hidden = false;
  ready = f.ready;
  shown = c;
  if (!ready) editing = false;
  ui.where.textContent = `Everyone who picks “${f.name ?? 'this folder'}” sees this.`;
  ui.remind.textContent = on ? 'Stop reminding me' : 'Remind me before it starts';
  show();
}

function edit(on: boolean) {
  editing = on;
  ui.problem.textContent = '';
  if (on) {
    const s = suggested();
    ui.at.value = openedAt = local(s.at);
    ui.repeat.value = s.repeat;
  }
  show();
  (on ? ui.at : ui.plan).focus();
}

async function keep(plan: Plan | null) {
  if (busy) return;
  busy = true;
  ui.problem.textContent = '';
  try {
    shown = await save(plan);
    drawn++;                    // a read that began before this change would show the old plan
    if (editing) edit(false); else show();
  } catch {
    ui.problem.textContent = 'The folder could not be written. Check that you can change files in it.';
  }
  busy = false;
}

export function startNext(): void {
  onWake();
  // Lobby opens its folder dialog only right after a click, so nothing waits before this call.
  const choose = async () => { ui.problem.textContent = ''; if (await pick()) await drawNext(); };
  ui.pick.addEventListener('click', () => void choose());
  ui.change.addEventListener('click', () => void choose());
  ui.plan.addEventListener('click', () => edit(true));
  ui.back.addEventListener('click', () => edit(false));
  ui.off.addEventListener('click', () => void keep(null));
  // Lobby's sandbox sends no form, so a form's submit never fires. But Return in a field still presses the form's submit
  // button, and only where the browser means it to: not on the calendar button, say. So Save is that button, its click
  // saves, and no form is sent.
  ui.save.addEventListener('click', (e) => {
    e.preventDefault();
    const at = new Date(ui.at.value).getTime();
    const repeat = REPEATS.find((r) => r === ui.repeat.value) ?? 'once';
    if (!Number.isFinite(at)) { ui.problem.textContent = 'Pick a day and a time.'; return; }
    if (repeat === 'once' && at <= Date.now()) { ui.problem.textContent = 'That time has passed. Pick a later one.'; return; }
    // The time left as it was keeps the zone it was planned in: its clock changes are the ones to follow.
    void keep({ at, repeat, zone: ui.at.value === openedAt && shown?.plan ? shown.plan.zone : zoneHere() });
  });
  // A Return held down saves once: the button that has the focus next must not open the form again.
  ui.box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); });
  ui.form.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); edit(false); } });
  ui.remind.addEventListener('click', () => {
    void (async () => {
      ui.problem.textContent = '';
      if (await reminding()) await stopReminding();
      else if (!(await askToRemind())) ui.problem.textContent = 'Lobby has notifications or running in the background switched off for Standup room, so there are no reminders.';
      await drawNext();
    })();
  });
  // The folder tells nobody when a teammate's change arrives, so it is read again while someone looks.
  addEventListener('focus', () => void drawNext());
  setInterval(() => { if (!document.hidden && !editing && !busy) void drawNext(); }, 30_000);
  void drawNext();
}
