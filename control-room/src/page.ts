// The page: the 3D room, and beside it the session picked and the list of every session. It reads the person's agent
// sessions from Lobby and follows each change; a click on a robot, its name or its row picks that session, flies the
// view to its desk and offers what Lobby allows: copying the command that resumes it, and showing its folder.
import { Room } from "./room";
import {
  agentName, ago, atDesks, counts, MAX_DESKS, plural, projectName, Seating, sessionName, shown, STATUS_WORD,
} from "./sessions";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const stage = $(".stage"), tally = $(".tally"), list = $(".list"), more = $(".list-more");
const gate = $(".gate"), gateTitle = $(".gate-title"), gateText = $(".gate-text"), allow = $<HTMLButtonElement>(".allow"), settings = $<HTMLButtonElement>(".settings");
const detail = $(".detail"), withFinished = $<HTMLInputElement>(".with-finished");
const note = $(".detail-note"), resume = $<HTMLButtonElement>(".resume"), showFolder = $<HTMLButtonElement>(".show-folder");

let feed: SessionsFeed = { granted: false, records: [], harnesses: [] };
let picked: string | null = null;
const seating = new Seating();

let room: Room | null = null;
try {
  room = new Room(stage, $(".labels"), { pick: (key) => pick(key, false) });
  (window as unknown as { room: Room }).room = room;
} catch {
  // No WebGL: the list still works, and the gate says why the room is empty.
  stage.classList.add("no-room");
}

function render(): void {
  const all = shown(feed.records, withFinished.checked);
  const onDesks = all.slice(0, MAX_DESKS);
  const desks = seating.seat(onDesks.map((s) => s.key));
  room?.show(onDesks, desks);
  if (picked && !feed.records.some((s) => s.key === picked)) pick(null, false);

  const c = counts(feed.records);
  tally.replaceChildren();
  if (feed.granted) {
    const parts: (string | HTMLElement)[] = [];
    if (c.waiting) {
      const need = document.createElement("span");
      need.className = "need";
      need.textContent = `${c.waiting} need${c.waiting === 1 ? "s" : ""} you`;
      parts.push(need);
    }
    if (c.running) parts.push(`${c.running} working`);
    if (c.idle) parts.push(`${c.idle} idle`);
    if (parts.length === 0) parts.push("Nobody at a desk");
    parts.forEach((p, i) => tally.append(...(i ? [" · ", p] : [p])));
  }

  renderList(all);
  more.textContent = all.length > MAX_DESKS ? `${all.length - MAX_DESKS} more than fit in the room are only in this list.` : "";
  renderGate(all.length);
  renderDetail();
}

function renderList(all: SessionRecord[]): void {
  list.replaceChildren();
  if (!feed.granted) return;
  if (all.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = withFinished.checked ? "No sessions yet." : "No session is working, waiting or idle.";
    list.append(li);
    return;
  }
  let group = "";
  for (const s of all) {
    const g = STATUS_WORD[s.status];
    if (g !== group) {
      group = g;
      const h = document.createElement("li");
      h.className = "group";
      h.textContent = g;
      list.append(h);
    }
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "item";
    b.dataset.key = s.key;
    b.classList.toggle("on", s.key === picked);
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.dataset.status = s.status;
    const text = document.createElement("span");
    text.className = "item-text";
    const name = document.createElement("span");
    name.className = "item-name";
    name.textContent = sessionName(s);
    const sub = document.createElement("span");
    sub.className = "item-sub";
    const where = s.title?.trim() ? `${projectName(s.cwd)} · ` : "";
    sub.textContent = s.status === "waiting" && s.waitingTool
      ? `${where}${agentName(s.harness)} · ${s.waitingTool}`
      : `${where}${agentName(s.harness)} · ${ago(s.lastEventAt)}`;
    text.append(name, sub);
    b.append(dot, text);
    b.addEventListener("click", () => pick(s.key, true));
    li.append(b);
    list.append(li);
  }
}

function renderGate(onShow: number): void {
  allow.hidden = true;
  settings.hidden = true;
  if (!room) {
    show("The room cannot be drawn", "Lobby could not start 3D drawing on this computer. The list beside it still shows every session.");
  } else if (!feed.granted) {
    show("Who's at work?", "Let the control room see your agent sessions, and each one takes a desk: typing while it works, a hand up when it needs you, asleep when it's idle.");
    allow.hidden = false;
  } else if (onShow > 0) {
    gate.hidden = true;
  } else if (!feed.harnesses.some((h) => h.state === "receiving")) {
    show("No agents connected yet", "Connect an agent in Lobby's settings (Claude Code, Codex, Grok Build, OpenCode or Antigravity), and each session you start takes a desk here.");
    settings.hidden = false;
  } else {
    show("The room is empty", withFinished.checked
      ? "No agent sessions yet. Start one and it takes a desk."
      : "No session is working, waiting or idle. Start one and it takes a desk, or tick Finished too.");
  }
}

function show(title: string, text: string): void {
  gate.hidden = false;
  gateTitle.textContent = title;
  gateText.textContent = text;
}

function renderDetail(): void {
  const s = feed.records.find((r) => r.key === picked);
  detail.hidden = !s;
  if (!s) return;
  $(".detail .dot").dataset.status = s.status;
  $(".detail-name").textContent = sessionName(s);
  const status = $(".detail-status");
  status.dataset.status = s.status;
  status.textContent = s.status === "waiting"
    ? s.waitingTool ? `Needs you: ${s.waitingTool} is waiting for your answer.` : "Needs you."
    : s.status === "running" ? "Working." : s.status === "idle" ? "Idle, waiting for its next prompt."
    : s.status === "finished" ? "Finished." : "Gone quiet: no word from it for a while.";
  $(".fact-project").textContent = projectName(s.cwd);
  $(".fact-folder").textContent = s.cwd;
  $(".fact-harness").textContent = `${agentName(s.harness)}${s.origin === "lobby" ? ", started in Lobby" : ""}`;
  $(".fact-last").textContent = ago(s.lastEventAt);
  resume.hidden = s.harness !== "claude-code";
}

function pick(key: string | null, fly: boolean): void {
  if (key !== picked) note.textContent = "";
  picked = key;
  room?.select(key);
  if (key) room?.focus(key);
  else if (fly) room?.overview();
  for (const b of list.querySelectorAll<HTMLElement>(".item")) b.classList.toggle("on", b.dataset.key === key);
  renderDetail();
}

const taken = (f: SessionsFeed): SessionsFeed => ({ ...f, records: atDesks(f.records) });

async function read(): Promise<void> {
  try {
    feed = taken(await window.lobby.sessions.read());
  } catch {
    feed = { granted: false, records: [], harnesses: [] };
  }
  render();
}

allow.addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["sessions"]);
  if (yes) await read();
  else {
    gateText.textContent = "The room stays empty until it can see your sessions. You can switch See your agent sessions on in settings.";
    settings.hidden = false;
  }
});
settings.addEventListener("click", () => void window.lobby.openSettings());
resume.addEventListener("click", async () => {
  if (!picked) return;
  const ok = await window.lobby.sessions.copyResumeCommand(picked);
  note.textContent = ok ? "Copied. Paste it in a terminal to pick this session up." : "Nothing was copied: Lobby no longer knows this session.";
});
showFolder.addEventListener("click", async () => {
  const s = feed.records.find((r) => r.key === picked);
  if (!s) return;
  const ok = await window.lobby.showFolder(s.cwd);
  if (!ok) note.textContent = "That folder could not be shown. It may have moved.";
});
$(".close").addEventListener("click", () => pick(null, true));
$(".overview").addEventListener("click", () => {
  pick(null, false);
  room?.overview();
});
withFinished.addEventListener("change", () => {
  void window.lobby.state.set("withFinished", withFinished.checked).catch(() => {});
  render();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && picked) pick(null, true);
});
// "4 min ago" moves on by itself.
setInterval(() => {
  if (document.visibilityState === "visible") render();
}, 30_000);

window.lobby.sessions.onChange((f) => {
  feed = taken(f);
  render();
});
withFinished.checked = (await window.lobby.state.get("withFinished").catch(() => false)) === true;
await read();
