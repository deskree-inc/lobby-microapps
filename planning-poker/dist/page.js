// src/deck.ts
var UNSURE = "?";
var BREAK = "\u2615";
var DECKS = {
  fibonacci: { name: "Fibonacci", cards: ["0", "1", "2", "3", "5", "8", "13", "21", UNSURE, BREAK] },
  tshirt: { name: "T-shirt", cards: ["XS", "S", "M", "L", "XL", UNSURE, BREAK] },
  powers: { name: "Powers of 2", cards: ["0", "1", "2", "4", "8", "16", "32", UNSURE, BREAK] }
};
var isDeck = (v) => typeof v === "string" && Object.hasOwn(DECKS, v);
function cut(v, max) {
  if (typeof v !== "string") return "";
  return [...v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").trim()].slice(0, max).join("").trim();
}
var STORY_MAX = 140;
var HISTORY_MAX = 50;

// src/history.ts
var KEY = "history";
var KEEP = 200;
var state = () => window.lobby?.state;
var isPast = (v) => {
  if (typeof v !== "object" || v === null) return false;
  const x = v;
  return typeof x.id === "string" && typeof x.story === "string" && (x.estimate === null || typeof x.estimate === "string") && Array.isArray(x.votes) && typeof x.at === "number";
};
async function readKept() {
  const v = await state()?.get(KEY).catch(() => []);
  return Array.isArray(v) ? v.filter(isPast) : [];
}
var saving = Promise.resolve();
function keep(rounds) {
  const next = saving.then(async () => {
    const kept = await readKept();
    const ids = new Set(kept.map((x) => x.id));
    const fresh = rounds.slice(0, HISTORY_MAX).filter((x) => isPast(x) && !ids.has(x.id)).map((x) => ({ id: x.id, story: cut(x.story, STORY_MAX), estimate: x.estimate, votes: x.votes, at: x.at }));
    if (fresh.length === 0) return;
    const all = [...fresh, ...kept].sort((a, b) => b.at - a.at).slice(0, KEEP);
    await state()?.set(KEY, all);
  });
  saving = next.catch(() => void 0);
  return next;
}
var forget = () => state()?.remove(KEY).catch(() => void 0);
function serveTool() {
  document.modelContext?.registerTool({
    name: "list_estimates",
    execute: async (input) => {
      const limit = typeof input?.limit === "number" ? Math.max(1, Math.min(KEEP, Math.floor(input.limit))) : 20;
      const kept = (await readKept()).slice(0, limit);
      return {
        estimates: kept.map((x) => ({
          story: x.story,
          estimate: x.estimate,
          votes: Object.fromEntries(x.votes),
          at: new Date(x.at).toISOString()
        }))
      };
    }
  });
}

// src/page.ts
serveTool();
var shared = window.lobby.shared;
var $ = (s) => document.querySelector(s);
var ui = {
  net: $(".net"),
  netText: $(".net-text"),
  copy: $(".copy"),
  leave: $(".leave"),
  start: $(".start"),
  host: $(".host"),
  join: $(".join"),
  problem: $(".problem"),
  table: $(".table"),
  storyInput: $(".story-input"),
  storyText: $(".story-text"),
  seats: $(".seats"),
  tally: $(".tally"),
  result: $(".result"),
  estimate: $(".estimate"),
  facts: $(".facts"),
  pick: $(".pick"),
  deck: $(".deck"),
  reveal: $(".reveal"),
  again: $(".again"),
  next: $(".next"),
  sit: $(".sit"),
  hand: $(".hand"),
  past: $(".past-list"),
  empty: $(".empty"),
  forget: $(".forget")
};
var now;
var table = null;
var mine = { t: "mine", round: 0, card: null };
var asking = 0;
for (const [id, d] of Object.entries(DECKS)) ui.deck.append(new Option(d.name, id));
var send = (m) => shared.send(m).then((r) => {
  if (!r.ok) say(r.reason);
  return r.ok;
}, () => false);
var say = (text) => {
  (now ? ui.tally : ui.problem).textContent = text;
};
var runs = () => now?.role === "host";
var el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== void 0) e.textContent = text;
  return e;
};
function askUntilAnswered() {
  clearInterval(asking);
  void send({ t: "ask" });
  asking = window.setInterval(() => {
    if (table || !now) {
      clearInterval(asking);
      return;
    }
    void send({ t: "ask" });
  }, 1e3);
}
function onSession(next) {
  const joined = next !== void 0 && now === void 0;
  now = next;
  if (!now) {
    table = null;
    mine = { t: "mine", round: 0, card: null };
  }
  if (joined) {
    ui.problem.textContent = "";
    askUntilAnswered();
  }
  draw();
}
shared.onChange(onSession);
shared.onMessage((data) => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return;
  const m = data;
  if (m.t === "table" && isDeck(m.deck) && Array.isArray(m.seats) && Array.isArray(m.history)) {
    table = data;
    if (runs() && table.history.length > 0) void keep(table.history).then(drawPast);
    draw();
  } else if (m.t === "mine" && typeof m.round === "number" && (m.card === null || typeof m.card === "string")) {
    mine = data;
    draw();
  }
});
function draw() {
  const inside = now !== void 0;
  ui.start.hidden = inside;
  ui.table.hidden = !inside;
  ui.copy.hidden = !runs();
  ui.leave.hidden = !inside;
  ui.leave.textContent = runs() ? "End session" : "Leave";
  ui.net.hidden = !inside;
  if (now) {
    ui.net.classList.toggle("is-down", now.state === "reconnecting");
    ui.netText.textContent = now.state === "reconnecting" ? "Reconnecting" : `${now.people.length} here`;
  }
  if (!inside) {
    void drawPast();
    return;
  }
  drawTable();
  drawPast();
}
function drawTable() {
  const t = table;
  const host = runs();
  const revealed = t?.phase === "revealed";
  const me = t?.seats.find((s) => s.p === now?.you);
  const deck = t?.deck ?? "fibonacci";
  ui.storyInput.hidden = !host;
  ui.storyText.hidden = host;
  if (t && draft !== null && t.story === draft.slice(0, STORY_MAX).trim()) draft = null;
  if (host && t && draft === null && document.activeElement !== ui.storyInput) ui.storyInput.value = t.story;
  ui.storyText.textContent = t?.story || (t ? "The host hasn\u2019t named the story yet." : "Waiting for the table\u2026");
  ui.storyText.classList.toggle("is-blank", !t?.story);
  ui.seats.replaceChildren(...(t?.seats ?? []).map((s) => {
    const li = el("li", "seat");
    const face = el("span", "face");
    if (s.watching) {
      face.classList.add("is-out");
      face.textContent = "\u2013";
    } else if (revealed && s.card) {
      face.classList.add("is-up");
      face.textContent = s.card;
      const sum = t?.summary;
      const most = Math.max(0, ...(sum?.tally ?? []).map(([, n]) => n));
      const count = sum?.tally.find(([c]) => c === s.card)?.[1] ?? 0;
      if (sum && sum.low !== sum.high && (s.card === sum.low || s.card === sum.high) && count < most) face.classList.add("is-edge");
    } else if (s.voted) face.classList.add("is-down");
    li.classList.toggle("is-me", s.p === now?.you);
    face.setAttribute("aria-hidden", "true");
    const label = s.watching ? "sitting out" : revealed ? s.card ? `voted ${s.card}` : "did not vote" : s.voted ? "has voted" : "thinking";
    li.setAttribute("aria-label", `${s.name}${s.p === now?.you ? " (you)" : ""}, ${label}`);
    li.append(face, el("span", "who", s.p === now?.you ? `${s.name} (you)` : s.name));
    return li;
  }));
  const voters = (t?.seats ?? []).filter((s) => !s.watching);
  const voted = voters.filter((s) => s.voted).length;
  ui.tally.hidden = !t || revealed;
  ui.tally.textContent = !t ? "" : revealed ? "" : voters.length === 0 ? "Nobody is voting." : voted === voters.length ? "Everyone has voted." : `${voted} of ${voters.length} voted.`;
  ui.result.hidden = !revealed;
  if (revealed && t?.summary) {
    const s = t.summary;
    const chosen = t.estimate ?? s.suggest;
    ui.estimate.textContent = chosen ?? "\u2013";
    const facts = [];
    if (s.consensus) facts.push("Everyone agrees.");
    else if (s.low !== null && s.high !== null && s.low !== s.high) facts.push(`Votes run from ${s.low} to ${s.high}.`);
    if (s.average !== null) facts.push(`Average ${s.average}.`);
    if (t.estimate === null && s.suggest !== null && !s.consensus) facts.push("Suggested from the votes.");
    const unsure = s.tally.find(([c]) => c === UNSURE)?.[1] ?? 0;
    const breaks = s.tally.find(([c]) => c === BREAK)?.[1] ?? 0;
    if (unsure) facts.push(`${unsure} unsure.`);
    if (breaks) facts.push(breaks === 1 ? "Someone wants a break." : `${breaks} want a break.`);
    if (s.counted === 0) facts.push("No vote gave a size.");
    ui.facts.textContent = facts.join(" ");
    ui.pick.hidden = !host;
    if (host) {
      ui.pick.replaceChildren(el("span", "c-label", "Settle on"), ...DECKS[deck].cards.filter((c) => c !== UNSURE && c !== BREAK).map((c) => {
        const b = el("button", "chip", c);
        b.type = "button";
        b.setAttribute("aria-pressed", String(c === chosen));
        b.addEventListener("click", () => void send({ t: "pick", card: c }));
        return b;
      }));
    }
  }
  ui.deck.hidden = !host;
  ui.deck.value = deck;
  ui.reveal.hidden = !host || revealed;
  ui.reveal.disabled = !t || voted === 0;
  ui.again.hidden = !host || !revealed;
  ui.next.hidden = !host;
  ui.next.textContent = revealed ? "Save and next story" : "Next story";
  const out = me?.watching === true;
  ui.sit.setAttribute("aria-pressed", String(out));
  ui.sit.textContent = out ? "Join the vote" : "Sit this one out";
  ui.sit.disabled = !t;
  const held = t && mine.round === t.round ? mine.card : null;
  ui.hand.replaceChildren(...DECKS[deck].cards.map((c) => {
    const b = el("button", "card", c);
    b.type = "button";
    b.setAttribute("aria-pressed", String(c === held));
    if (c === UNSURE) b.title = "Not sure";
    if (c === BREAK) {
      b.title = "I need a break";
      b.setAttribute("aria-label", "Coffee: I need a break");
    }
    b.disabled = !t || revealed || out;
    b.addEventListener("click", () => vote(c === held ? null : c));
    return b;
  }));
  ui.hand.classList.toggle("is-off", !t || revealed || out);
}
async function drawPast() {
  const list = now ? table?.history ?? [] : await readKept();
  ui.empty.hidden = list.length > 0;
  ui.forget.hidden = now !== void 0 || list.length === 0;
  ui.past.replaceChildren(...list.map((x) => {
    const li = el("li", "past-item");
    li.append(el("span", "past-story", x.story || "Untitled story"), el("b", "past-estimate", x.estimate ?? "\u2013"));
    const votes = x.votes.map(([c, n]) => n > 1 ? `${c}\xD7${n}` : c).join(" ");
    const when = new Date(x.at).toLocaleDateString(void 0, { month: "short", day: "numeric" });
    li.append(el("small", "past-votes", now ? votes : `${when} \xB7 ${votes}`));
    return li;
  }));
}
function vote(card) {
  if (!table) return;
  mine = { t: "mine", round: table.round, card };
  draw();
  void send({ t: "vote", round: table.round, card });
}
ui.host.addEventListener("click", async () => {
  ui.problem.textContent = "";
  const r = await shared.open();
  if (!r.ok) say(r.reason);
});
ui.join.addEventListener("click", async () => {
  ui.problem.textContent = "";
  const r = await shared.join();
  if (!r.ok && r.reason !== "The person did not join.") say(r.reason);
});
ui.copy.addEventListener("click", async () => {
  const r = await shared.copyInvitation();
  ui.copy.textContent = r.ok ? "Copied" : "Copy invitation";
  if (!r.ok) say(r.reason);
  window.setTimeout(() => {
    ui.copy.textContent = "Copy invitation";
  }, 1500);
});
ui.leave.addEventListener("click", () => void shared.leave());
var typing = 0;
var draft = null;
function sendStory() {
  clearTimeout(typing);
  if (draft === null) return;
  const text = draft.slice(0, STORY_MAX);
  void send({ t: "story", text });
}
ui.storyInput.addEventListener("input", () => {
  draft = ui.storyInput.value;
  clearTimeout(typing);
  typing = window.setTimeout(sendStory, 300);
});
ui.storyInput.addEventListener("blur", sendStory);
ui.storyInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") ui.storyInput.blur();
});
ui.deck.addEventListener("change", () => {
  if (isDeck(ui.deck.value)) void send({ t: "deck", deck: ui.deck.value });
});
ui.reveal.addEventListener("click", () => void send({ t: "reveal" }));
ui.again.addEventListener("click", () => void send({ t: "again" }));
ui.next.addEventListener("click", () => {
  clearTimeout(typing);
  draft = null;
  ui.storyInput.value = "";
  void send({ t: "next" });
  ui.storyInput.focus();
});
ui.sit.addEventListener("click", () => {
  const me = table?.seats.find((s) => s.p === now?.you);
  void send({ t: "watch", on: !me?.watching });
});
ui.forget.addEventListener("click", async () => {
  await forget();
  void drawPast();
});
void shared.current().then(onSession, () => onSession(void 0));
