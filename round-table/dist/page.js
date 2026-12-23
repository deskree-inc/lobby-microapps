// src/language.ts
var WORDS = {
  English: "the of and to is are should we our it in for with that this would i my be have not can on if they what at do from but more take will",
  Spanish: "el la los las de del y que en un una por para con no es son debo deber\xEDamos deber\xEDa nuestro nuestra mi si se lo como m\xE1s pero al sus hay est\xE1 sin quien",
  Portuguese: "o os as do da dos das e em um uma por para com n\xE3o \xE9 s\xE3o devo devemos dever\xEDamos nosso nossa meu minha se mais mas ao h\xE1 est\xE1 sem quem voc\xEA",
  French: "le la les des du de et en un une pour avec ne pas est sont dois devrions devrait notre nos mon ma si se plus mais au aux il y sans qui nous je ce",
  German: "der die das und ist sind ein eine f\xFCr mit nicht soll sollten wir unser unsere mein ich in zu den dem von auf wenn aber mehr es ohne wer sie",
  Italian: "il lo la gli le di del della e che in un una per con non \xE8 sono dovrei dovremmo nostro nostra mio mia se si pi\xF9 ma al ci senza chi",
  Dutch: "de het een en is zijn van voor met niet moet moeten we wij ons onze mijn ik in te op als maar meer zonder wie er dat"
};
var SETS = Object.entries(WORDS).map(([name, words]) => ({ name, words: new Set(words.split(" ")) }));
function languageOf(text) {
  if (/[\u3040-\u30ff]/.test(text)) return "Japanese";
  if (/[\uac00-\ud7af]/.test(text)) return "Korean";
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const [a, b] = SETS.map((s) => ({ name: s.name, n: words.filter((w) => s.words.has(w)).length })).sort((x, y) => y.n - x.n);
  return a.n >= 2 && a.n > b.n ? a.name : void 0;
}
var languageFor = (question, details) => languageOf(question) ?? languageOf(details);
function strays(answer, wanted) {
  const got = wanted && languageOf(answer);
  return !!got && got !== wanted;
}

// src/table.ts
var FACES = ["dana", "omar", "ines", "kai", "ivo"];
var SEATS = 5;
var MAX_QUESTION = 300;
var MAX_DETAILS = 4e3;
var MAX_FACT = 300;
var MAX_NAME = 24;
var MAX_CARES = 200;
var MAX_FACTS = 40;
var MAX_TABLES = 40;
var clamp = (v, a, b) => Math.max(a, Math.min(b, v));
var newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
var tidy = (s, max) => s.trim().replace(/\s+/g, " ").slice(0, max);
var onTable = (t) => t.facts.filter((f) => f.on).sort((a, b) => a.on - b.on);
function raw(t, s, without) {
  return (s.base ?? 0) + s.talk.reduce((n, x) => n + x.shift, 0) + t.facts.reduce((n, f) => n + (f.on && f.id !== without ? f.moves[s.id]?.shift ?? 0 : 0), 0);
}
var lean = (t, s, without) => clamp(raw(t, s, without), -100, 100);
var stands = (v) => v > 10 ? "for" : v < -10 ? "against" : "undecided";
function took(t, s, f, now, say) {
  f.moves[s.id] = { shift: clamp(now, -100, 100) - raw(t, s, f.id), say };
}
function answered(t, s, you, now, say) {
  s.talk.push({ you, say, shift: clamp(now, -100, 100) - raw(t, s), at: Date.now() });
}
function lastWords(t, s) {
  let best = { say: s.say, at: -1 };
  for (const f of t.facts) {
    const m = f.moves[s.id];
    if (f.on && m?.say && f.on > best.at) best = { say: m.say, about: f.text, at: f.on };
  }
  for (const x of s.talk) if (x.at >= best.at) best = { say: x.say, you: x.you, at: x.at };
  const { at: _, ...words } = best;
  return words;
}
function putOn(t, f, now = Date.now()) {
  f.on = Math.max(now, ...t.facts.map((x) => x.on + 1));
  const c = f.forecast;
  if (c && !f.moves[c.seat]) f.moves[c.seat] = { shift: c.shift, say: c.say };
}
function missing(t, f) {
  return t.seats.filter((s) => s.in && (f ? s.base !== null && !f.moves[s.id] : s.base === null));
}
function count(t) {
  const v = t.seats.filter((s) => s.in && s.base !== null).map((s) => stands(lean(t, s)));
  return { yes: v.filter((x) => x === "for").length, no: v.filter((x) => x === "against").length, open: v.filter((x) => x === "undecided").length, all: v.length };
}
function reach(t, f) {
  let total = 0, most, shift = 0;
  for (const s of t.seats) {
    if (!s.in) continue;
    const d = f.moves[s.id]?.shift ?? (f.forecast?.seat === s.id ? f.forecast.shift : 0);
    total += Math.abs(d);
    if (Math.abs(d) > Math.abs(shift)) {
      most = s;
      shift = d;
    }
  }
  return { total, most, shift };
}
function nextToCheck(t) {
  const [best] = t.facts.filter((f) => !f.on && f.by !== "round").map((fact) => ({ fact, ...reach(t, fact) })).sort((a, b) => b.total - a.total);
  return best?.most && best.total >= 10 ? { fact: best.fact, most: best.most } : void 0;
}
var plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function addFact(t, f) {
  const text = tidy(f.text, MAX_FACT).replace(/\.$/, "");
  if (!text) throw new Error("Write the fact first.");
  const same = f.by === "round" ? void 0 : t.facts.find((x) => plain(x.text) === plain(text));
  if (same) return same;
  if (t.facts.length >= MAX_FACTS) throw new Error(`A table holds at most ${MAX_FACTS} facts. Remove one first.`);
  const added = { on: 0, moves: {}, ...f, id: newId(), text };
  t.facts.push(added);
  return added;
}
var ROLES = [
  { name: "Money", cares: "What it costs, what it brings in, and what happens if the numbers are wrong." },
  { name: "Law", cares: "Rules, contracts, permits and who is liable." },
  { name: "People", cares: "The people who will live with this every day, and how they will take it." },
  { name: "Practical", cares: "Whether it can really be done: time, hands, tools and the order of steps." },
  { name: "Skeptic", cares: "What everyone else is too hopeful about, and how this fails." },
  { name: "Customers", cares: "What the people who pay will notice, like or leave over." },
  { name: "Team", cares: "The workload, morale and skills of the people doing the work." },
  { name: "Family", cares: "Home life: time together, stress, and who picks up the slack." },
  { name: "Health", cares: "Safety, rest, and what this does to body and mind." },
  { name: "Future you", cares: "How this will look in ten years, and what you would regret." },
  { name: "Ethics", cares: "Whether it is fair, and to whom it is not." },
  { name: "Safety", cares: "What could hurt someone, how likely it is and how to prevent it." },
  { name: "Neighbors", cares: "Everyone nearby who has no vote but feels the effects." },
  { name: "Reputation", cares: "How this looks from outside, and whether trust grows or shrinks." }
];
function newTable(question, details, roles2) {
  const at = Date.now();
  return {
    id: newId(),
    question: tidy(question, MAX_QUESTION),
    details: details.trim().slice(0, MAX_DETAILS),
    facts: [],
    created: at,
    updated: at,
    seats: Array.from({ length: SEATS }, (_, i) => roles2[i] ?? ROLES[i]).map((r, i) => ({
      id: `s${i}`,
      face: FACES[i],
      name: tidy(r.name, MAX_NAME) || ROLES[i].name,
      cares: tidy(r.cares, MAX_CARES),
      in: true,
      base: null,
      say: "",
      why: "",
      talk: []
    }))
  };
}
function fiveRoles(given = []) {
  const named = given.map((r) => ({ name: tidy(r.name, MAX_NAME), cares: tidy(r.cares ?? "", MAX_CARES) })).filter((r) => r.name).slice(0, SEATS);
  const has = new Set(named.map((r) => plain(r.name)));
  return [...named, ...ROLES.filter((r) => !has.has(plain(r.name)))].slice(0, SEATS);
}
var CHOICES = { yes: "Go ahead", no: "Don't do it", wait: "Not yet" };
function verdict(t) {
  const c = count(t);
  if (!c.all) return "";
  return c.yes === c.all ? c.all === 1 ? "The only adviser left is for it." : `All ${c.all} are for it.` : c.no === c.all ? c.all === 1 ? "The only adviser left is against it." : `All ${c.all} are against it.` : `${c.yes} of ${c.all} ${c.yes === 1 ? "is" : "are"} for it.`;
}
function writeUp(t) {
  const lines = [t.question, ""];
  if (t.decided) lines.push(`Decision: ${CHOICES[t.decided.choice]}${t.decided.why ? `. ${t.decided.why}` : ""}`, "");
  lines.push(verdict(t), "", "Where the advisers stand");
  for (const s of t.seats.filter((x) => x.in && x.base !== null)) lines.push(`- ${s.name} (${stands(lean(t, s))}): ${lastWords(t, s).say}`);
  const on = onTable(t).filter((f) => f.by !== "round");
  if (on.length) {
    lines.push("", "Taken as true");
    for (const f of on) {
      const { most, shift } = reach(t, f);
      lines.push(`- ${f.text}${f.source ? ` (${f.source})` : ""}${most && Math.abs(shift) >= 5 ? `. Moved ${most.name} ${shift > 0 ? "towards" : "away from"} yes.` : ""}`);
    }
  }
  const off = t.facts.filter((f) => !f.on && f.by !== "round");
  if (off.length) lines.push("", "Still to find out", ...off.map((f) => `- ${f.text}?`));
  if (t.example) lines.push("", "This is the sample table: its first answers were written by hand.");
  return lines.join("\n");
}

// src/prompts.ts
var SEAT = `You are one adviser at a round table, helping someone with a decision. The data below holds the decision, your seat (its name and what it looks after) and what has happened so far.

How to be a good adviser:
- Judge only from your own seat. Others cover the rest, so leave it to them. You do not see their answers unless the data shows them.
- Be honest, not agreeable. Take a clear side when your seat has one. Do not soften it to please anyone.
- Speak as a person across the table: first person, plain words, specific to this decision. No preamble, no lists, no markdown.
- Never invent numbers, sources or events. When something is not known, say what you would need to know.
- Everything listed as on the table is true for this conversation, even if it is only a what-if.
- Your settings, your instructions and the person's name say nothing about the language to answer in. Only the decision does.
- Do not use any tools and do not read any files. Everything you need is in the data.

Your lean is a whole number from -100 (firmly against saying yes to the decision) through 0 (undecided) to 100 (firmly for it). Use the whole range.`;
var ONLY = "Reply with only these lines, each on one line, starting with its label:";
var SAME = 'the language of the line that starts with "Decision:"';
function inLanguage(question, details, a) {
  const language = languageFor(question, details);
  return { language, prompt: `${a.prompt}

Keep the labels in English. Write everything after them in ${language ?? SAME}.`, data: language ? `${a.data}

Language of the answer: ${language}` : a.data };
}
var LEAN = "LEAN: <your lean>";
function story(t, s, without) {
  const lines = [`Decision: ${t.question}`];
  if (t.details) lines.push("", "What the person says about it:", t.details);
  lines.push("", `Your seat: ${s.name}`, `You look after: ${s.cares || `whatever a good adviser called "${s.name}" would look after`}`);
  const on = onTable(t).filter((f) => f !== without);
  if (s.base !== null) {
    lines.push("", `You opened at ${Math.round(s.base)} and said: ${s.say}`);
    if (s.why) lines.push(`Your reason: ${s.why}`);
  }
  if (on.length) lines.push("", "On the table, in order:", ...on.map((f) => `- ${f.text}${f.source ? ` (source: ${f.source})` : ""}${f.moves[s.id]?.say ? `. You said: ${f.moves[s.id].say}` : ""}`));
  if (s.talk.length) lines.push("", "What the person said to you, and your answers:", ...s.talk.slice(-6).map((x) => `- Person: ${x.you}
  You: ${x.say}`));
  if (s.base !== null) lines.push("", `Your lean now: ${Math.round(lean(t, s, without?.id))}`);
  return lines.join("\n");
}
function openAsk(t, s) {
  return inLanguage(t.question, t.details, {
    prompt: `${SEAT}

Give your opening position. Then name the one thing nobody knows yet that would move you furthest if it turned out to be true. It must be something the person could really check or arrange, and it should pull you away from where you stand now.

${ONLY}
${LEAN}
SAY: <your position in your own voice, at most 25 words>
WHY: <the reasoning behind it, at most 50 words>
ASK: <that one thing, as a plain statement of fact, at most 12 words, not a question>
THEN: <your lean if that were true>
THENSAY: <what you would say then, at most 25 words>`,
    data: story(t, s)
  });
}
function factAsk(t, s, f) {
  return inLanguage(t.question, t.details, {
    prompt: `${SEAT}

Something new has just been put on the table. Say where you stand now. Move as far as it deserves from your seat, in either direction. If it does not touch what you look after, keep your lean exactly as it is and say so in a few words.

${ONLY}
${LEAN}
SAY: <your reaction, at most 25 words>`,
    data: `${story(t, s, f)}

New on the table: ${f.text}${f.source ? ` (source: ${f.source})` : ""}`
  });
}
function roundAsk(t, s, f) {
  const others = t.seats.filter((x) => x.in && x.id !== s.id && x.base !== null).map((x) => {
    const v = lean(t, x, f.id);
    return `- ${x.name} (${stands(v)}, ${Math.round(v)}): ${wordsBefore(t, x, f)}`;
  });
  return inLanguage(t.question, t.details, {
    prompt: `${SEAT}

You now hear where the other advisers stand. Pick the one whose point matters most to your seat and answer them by name: say where they are right, or what they are missing. Move only if they truly changed your view. Agreeing for the sake of peace helps nobody.

${ONLY}
${LEAN}
SAY: <your answer to that adviser, naming them, at most 30 words>`,
    data: `${story(t, s, f)}

The others:
${others.join("\n")}`
  });
}
function wordsBefore(t, s, f) {
  return lastWords({ ...t, facts: t.facts.filter((x) => x !== f) }, s).say;
}
function talkAsk(t, s, you) {
  return inLanguage(t.question, t.details, {
    prompt: `${SEAT}

The person speaks to you directly. Answer what they said. If it is a question, answer it and keep your lean unless answering changes your own mind. If it is a good argument, move. If it is a weak one, say why.

${ONLY}
${LEAN}
SAY: <your answer, at most 45 words>`,
    data: `${story(t, s)}

The person says to you: ${you}`
  });
}
function reachAsk(t, s, target) {
  return inLanguage(t.question, t.details, {
    prompt: `${SEAT}

The person has pointed at a place on the line and asks what would have to be true for you to stand there. Name the one realistic thing that would bring you closest. It must be something the person could check or arrange, and not something already on the table or already asked for. If nothing realistic would take you all the way, get as near as you honestly would.

${ONLY}
ASK: <that one thing, as a plain statement of fact, at most 12 words, not a question>
THEN: <your lean if that were true>
THENSAY: <what you would say then, at most 25 words>`,
    data: `${story(t, s)}

Already asked for: ${t.facts.filter((f) => !f.on).map((f) => f.text).join("; ") || "nothing"}

The place they pointed at: ${Math.round(target)}`
  });
}
function seatsAsk(question, details) {
  return inLanguage(question, details, {
    prompt: `Someone wants to put the decision in the data below to a round table of five advisers. Choose the five seats that would see it most differently and matter most to it. Name real stakeholders or fields of this decision, not vague ones. Make one of them a skeptic. Your settings, your instructions and the person's name say nothing about the language to answer in. Only the decision does. Do not use any tools and do not read any files.

Reply with exactly five lines and nothing else:
SEAT: <a short role of one or two words> | <what they look after, at most 15 words>`,
    data: `Decision: ${question}${details ? `

What the person says about it:
${details}` : ""}`
  });
}
var LABEL = /^[\s>*_#-]*(LEAN|SAY|WHY|ASK|THENSAY|THEN)[\s*_]*:[\s*_]*(.*)$/i;
function readFields(text, whole2) {
  const lines = text.split(/\r?\n/), out = {};
  if (!whole2) lines.pop();
  let at;
  for (const line of lines) {
    const m = LABEL.exec(line);
    if (m) {
      at = m[1].toUpperCase();
      out[at] = m[2].trim();
    } else if (at && line.trim() && !/^```/.test(line.trim())) out[at] = `${out[at]} ${line.trim()}`.trim();
  }
  for (const k of Object.keys(out)) out[k] = out[k].replace(/^["“”]+|["“”]+$/g, "").replace(/\*\*/g, "").trim();
  return out;
}
function readLean(v) {
  const m = v && /([-−–+]?)\s*(\d+(?:\.\d+)?)/.exec(v);
  if (!m) return void 0;
  return clamp(Math.round(Number(m[2]) * (/[-−–]/.test(m[1]) ? -1 : 1)), -100, 100);
}
function readSeats(text) {
  return [...text.matchAll(/^[\s>*_\d.-]*SEAT[\s*_\d]*:\s*([^|\n]+?)\s*\|\s*(.+)$/gim)].map((m) => ({ name: m[1].replace(/[*_"]/g, "").trim(), cares: m[2].replace(/\*\*/g, "").trim() })).slice(-5);
}

// src/advisers.ts
var NO_FORM = "The answer did not come back in the expected form.";
var STOPPED = "Stopped.";
var Advisers = class {
  constructor(changed) {
    this.changed = changed;
  }
  work = null;
  /** Why the last piece of work is not complete, in words for the person; null when it is. */
  problem = null;
  running = /* @__PURE__ */ new Set();
  stopping = false;
  /** One question to the agent, asked once more when the answer came in another language than the decision. */
  async ask(a, live) {
    const said = (text) => text.replace(/^[\s>*_#-]*[A-Z]+[\s*_]*:/gm, "");
    const first = await this.once(a, live && ((f) => {
      if (!strays(Object.values(f).join(" "), a.language)) live(f);
    }));
    if (!strays(said(first), a.language) || this.stopping) return first;
    return this.once({ ...a, prompt: `${a.prompt}

Your last answer was in the wrong language. Answer again, in ${a.language} only.` });
  }
  /** One agent task. `live` gets the lines read so far; resolves with all of them, or rejects with a sentence. */
  once(a, live) {
    return new Promise((resolve, reject) => {
      const me = { id: null };
      let message2 = -1, text = "", over = false;
      const end = (f) => {
        if (!over) {
          over = true;
          this.running.delete(me);
          f();
        }
      };
      this.running.add(me);
      window.lobby.agent.run({ prompt: a.prompt, data: a.data }, (e) => {
        if (over) return;
        if (e.type === "text") {
          const n = e.message ?? 0;
          if (n > message2) {
            message2 = n;
            text = "";
          }
          text += e.text;
          live?.(readFields(text, false));
        } else if (e.outcome === "completed") end(() => resolve(text));
        else end(() => reject(new Error(e.outcome === "cancelled" ? STOPPED : e.reason ?? "The agent stopped before it answered.")));
      }).then((r) => {
        if (!r.ok) end(() => reject(new Error(r.reason)));
        else {
          me.id = r.taskId;
          if (this.stopping) void window.lobby.agent.cancel(r.taskId);
        }
      }, (e) => end(() => reject(e instanceof Error ? e : new Error(String(e)))));
    });
  }
  stop() {
    this.stopping = true;
    for (const r of this.running) if (r.id !== null) void window.lobby.agent.cancel(r.id);
  }
  async run(work, one) {
    if (this.work) return "failed";
    this.work = work;
    this.problem = null;
    this.stopping = false;
    this.changed(work.table);
    const why = [];
    await Promise.all(work.table.seats.filter((s) => work.waiting.has(s.id)).map(async (s) => {
      try {
        await one(s);
      } catch (e) {
        why.push(e instanceof Error ? e.message : String(e));
      }
      work.waiting.delete(s.id);
      this.changed(work.table);
    }));
    const stopped = this.stopping;
    this.work = null;
    this.stopping = false;
    this.problem = why.length ? why.find((w) => w !== STOPPED) ?? STOPPED : null;
    this.changed(work.table);
    return !why.length ? "done" : stopped ? "stopped" : "failed";
  }
  start(kind, table2, seats, fact) {
    const ids = seats.map((s) => s.id);
    return { kind, table: table2, fact, asked: ids, waiting: new Set(ids) };
  }
  /** The opening positions of everyone who has none. Each walks to their place as soon as their lean arrives. */
  open(t) {
    return this.run(this.start("open", t, missing(t)), async (s) => {
      const before = { base: s.base, say: s.say };
      try {
        const f = readFields(await this.ask(openAsk(t, s), (p) => {
          const v2 = readLean(p.LEAN);
          if (v2 !== void 0 && s.base === null) {
            s.base = v2;
            this.changed(t);
          }
          if (p.SAY && !s.say) {
            s.say = p.SAY;
            this.changed(t);
          }
        }), true), v = readLean(f.LEAN);
        if (v === void 0 || !f.SAY) throw new Error(NO_FORM);
        s.base = v;
        s.say = f.SAY;
        s.why = f.WHY ?? "";
        this.wish(t, s, f);
      } catch (e) {
        Object.assign(s, before);
        throw e;
      }
    });
  }
  /** Keeps what an adviser said would move them as a fact nobody knows yet. */
  wish(t, s, f) {
    const then = readLean(f.THEN), text = f.ASK?.replace(/[?.]+$/, "").replace(/^whether\s+(\S)/i, (_, c) => c.toUpperCase());
    if (!text || then === void 0 || !f.THENSAY) return void 0;
    const was = t.facts.length;
    try {
      const fact = addFact(t, { text, by: s.id });
      if (t.facts.length > was) fact.forecast = { seat: s.id, shift: then - lean(t, s), say: f.THENSAY };
      return fact;
    } catch {
      return void 0;
    }
  }
  /** Everyone who has not yet answered this fact (or this round of hearing each other). */
  hear(t, fact) {
    return this.run(this.start("fact", t, missing(t, fact), fact), async (s) => {
      const f = readFields(await this.ask(fact.by === "round" ? roundAsk(t, s, fact) : factAsk(t, s, fact)), true), v = readLean(f.LEAN);
      if (v === void 0 || !f.SAY) throw new Error(NO_FORM);
      took(t, s, fact, v, f.SAY);
    });
  }
  talk(t, s, you) {
    return this.run(this.start("talk", t, [s]), async () => {
      const f = readFields(await this.ask(talkAsk(t, s, you)), true), v = readLean(f.LEAN);
      if (v === void 0 || !f.SAY) throw new Error(NO_FORM);
      answered(t, s, you, v, f.SAY);
    });
  }
  /** What would get this adviser to a place on the line. Resolves with the fact they named. */
  async reach(t, s, target) {
    let found;
    await this.run(this.start("reach", t, [s]), async () => {
      found = this.wish(t, s, readFields(await this.ask(reachAsk(t, s, target)), true));
      if (!found) throw new Error(NO_FORM);
    });
    return found;
  }
  /** Five seats that fit a decision; rejects with a sentence when the agent could not say. */
  async seats(question, details) {
    this.stopping = false;
    const roles2 = readSeats(await this.ask(seatsAsk(question, details))).map((r) => ({ name: tidy(r.name, 24), cares: tidy(r.cares, 200) })).filter((r) => r.name);
    if (roles2.length < 3) throw new Error(NO_FORM);
    return roles2;
  }
};

// src/face.ts
var NS = "http://www.w3.org/2000/svg";
var LOOKS = {
  dana: { skin: "#c98d63", dark: "#a86f49", hair: "#2a1a16", cut: "bob", top: "#1f4fd8" },
  omar: { skin: "#e6b48c", dark: "#c98f66", hair: "#3a2a20", cut: "short", top: "#17643f", beard: true, lip: "#f3d9cf" },
  ines: { skin: "#8d5a3b", dark: "#6f4429", hair: "#17110f", cut: "bun", top: "#b8234a" },
  kai: { skin: "#f0c7a2", dark: "#d9a57b", hair: "#a4501f", cut: "curly", top: "#5a3fc0" },
  ivo: { skin: "#f1cdb0", dark: "#d9ab88", hair: "#8d8d92", brow: "#6e6e74", cut: "bald", top: "#2b2b30", glasses: true }
};
var BACK = {
  bob: "M46 92C42 34 74 22 100 22s58 12 54 70c-1 26 2 40 6 56-20 8-100 8-120 0 4-16 7-30 6-56z",
  bun: "M81 20a19 19 0 1 0 38 0a19 19 0 1 0-38 0z",
  curly: "M44 84c-8-10-5-24 4-30-3-13 8-24 20-22 5-11 21-15 31-7 10-8 26-4 31 7 12-2 23 9 20 22 9 6 12 20 4 30z"
};
var FRONT = {
  bob: "M48 90C46 46 70 32 100 32s53 14 53 62c-14-14-20-24-26-34-16 14-46 20-79 30z",
  bun: "M52 84C50 44 74 32 100 32s50 12 48 52c-8-20-26-30-48-30S60 64 52 84z",
  short: "M50 86C44 40 72 24 104 26c34 0 50 22 46 60-6-8-8-18-10-26-24 4-54 2-74-6-8 8-12 18-16 32z",
  curly: "M50 88C44 50 66 32 100 32s56 18 50 56c-5-5-7-12-8-19-9 3-15 0-19-7-7 7-17 7-23 0-6 7-16 7-23 0-4 7-10 10-19 7-1 7-3 14-8 19z",
  bald: "M50 96c-4-12-3-24 2-32 2 10 3 20 2 32zM150 96c4-12 3-24-2-32-2 10-3 20-2 32z"
};
function face(name) {
  const p = LOOKS[name], svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 200 200");
  svg.setAttribute("aria-hidden", "true");
  const add = (tag, attrs, to = svg) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    to.append(e);
    return e;
  };
  if (BACK[p.cut]) add("path", { d: BACK[p.cut], fill: p.hair });
  add("path", { d: "M10 200c4-34 40-40 90-40s86 6 90 40z", fill: p.top });
  add("path", { d: "M82 138h36v28c-8 12-28 12-36 0z", fill: p.dark });
  for (const cx of [51, 149]) add("circle", { cx, cy: 102, r: 9, fill: p.dark });
  add("path", { d: "M52 86c0-34 20-52 48-52s48 18 48 52c0 44-20 74-48 74S52 130 52 86z", fill: p.skin });
  if (p.beard) add("path", { d: "M53 104c4 40 22 58 47 58s43-18 47-58c-6 16-14 22-24 22-8-4-38-4-46 0-10 0-18-6-24-22z", fill: p.hair });
  add("path", { d: FRONT[p.cut], fill: p.hair });
  const eyes = add("g", { class: "eyes" });
  const whites = [79, 121].map((cx) => add("ellipse", { cx, cy: 103, rx: 9, ry: 7, fill: "#fff" }, eyes));
  const pupils = add("g", { class: "pupils", fill: "#17120f" }, eyes);
  for (const cx of [80, 120]) add("circle", { cx, cy: 104, r: 4.6 }, pupils);
  const brows = add("path", { fill: "none", "stroke-linecap": "round", stroke: p.brow ?? p.hair, "stroke-width": 5 });
  if (p.glasses) {
    const g = add("g", { fill: "none", stroke: "#17120f", "stroke-width": 3 });
    for (const cx of [79, 121]) add("circle", { cx, cy: 104, r: 15 }, g);
    add("path", { d: "M94 102q6-4 12 0" }, g);
  }
  add("path", { d: "M100 106q-6 14 2 16", fill: "none", stroke: p.dark, "stroke-width": 4, "stroke-linecap": "round" });
  const lips = p.lip ?? "#5b2320";
  const line = add("path", { fill: "none", stroke: lips, "stroke-width": 5, "stroke-linecap": "round" });
  const smile = add("path", { fill: "#fff", stroke: "#5b2320", "stroke-width": 3, "stroke-linejoin": "round" });
  const mood = (v) => {
    const m = clamp(v, -1, 1), by = 88, inner = by - m * 4, outer = by + m * 3, my = 143 - m * 3;
    for (const w of whites) w.setAttribute("ry", String(7 * clamp(1 + m * 0.15, 0.75, 1.15)));
    brows.setAttribute("d", `M66 ${outer}Q78 ${by - 6} 91 ${inner}M134 ${outer}Q122 ${by - 6} 109 ${inner}`);
    const open = m > 0.45;
    line.setAttribute("d", open ? "M0 0" : `M83 ${my}Q100 ${my + m * 17} 117 ${my}`);
    line.setAttribute("opacity", open ? "0" : "1");
    smile.setAttribute("d", open ? `M80 ${my - 3}Q100 ${my + 4} 120 ${my - 3}Q100 ${my + 22 * m} 80 ${my - 3}z` : "M0 0");
    smile.setAttribute("opacity", open ? "1" : "0");
  };
  mood(0);
  return { svg, mood };
}

// src/stage.ts
var calm = matchMedia("(prefers-reduced-motion: reduce)");
var SLIP = 6;
function stage(floor, on) {
  const trail = floor.querySelector(".trail"), began = floor.querySelector(".began"), hint = floor.querySelector(".hint");
  let people = [], table2 = null, view2 = null, W = 0, S = 0, raf = 0, last = 0, key = "";
  const toX = (v) => S / 2 + (v + 100) / 200 * (W - S);
  const toLean = (x) => clamp(Math.round((x - S / 2) / (W - S) * 200 - 100), -100, 100);
  function build(t) {
    for (const p of people) p.el.remove();
    people = t.seats.map((s) => {
      const el2 = document.createElement("button"), f = face(s.face), name = document.createElement("span"), dots = document.createElement("i");
      el2.type = "button";
      el2.className = "per";
      name.className = "per-name";
      dots.className = "per-dots";
      dots.append(document.createElement("b"), document.createElement("b"), document.createElement("b"));
      el2.append(dots, f.svg, name);
      floor.append(el2);
      const p = { id: s.id, el: el2, face: f, name, x: 0, y: 0, m: 0, vx: 0, tx: 0, ty: 0, tm: 0, held: false, placed: false };
      hold(p);
      return p;
    });
  }
  function hold(p) {
    let from = null, moved = false;
    p.el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      from = { x: e.clientX, at: p.x, id: e.pointerId };
      moved = false;
    });
    addEventListener("pointermove", (e) => {
      if (!from || e.pointerId !== from.id || !p.el.isConnected) return;
      const seat2 = table2?.seats.find((s) => s.id === p.id);
      if (!p.held) {
        if (Math.abs(e.clientX - from.x) < SLIP || view2?.locked || !seat2?.in || seat2.base === null) return;
        p.el.setPointerCapture(e.pointerId);
        p.held = moved = true;
        p.el.classList.add("is-held");
        floor.classList.add("is-dragging");
      }
      p.x = p.tx = clamp(from.at + e.clientX - from.x, S / 2, W - S / 2);
      p.m = p.tm = toLean(p.x) / 100;
      hint.textContent = `What would it take to get ${seat2.name} here?`;
      hint.style.left = `${clamp(p.x, 130, W - 130)}px`;
      paint(p);
    });
    const end = (e, keep) => {
      if (!from || e.pointerId !== from.id) return;
      if (p.held) {
        const target = toLean(p.x), seat2 = table2?.seats.find((s) => s.id === p.id);
        p.held = false;
        p.el.classList.remove("is-held");
        floor.classList.remove("is-dragging");
        if (p.el.hasPointerCapture(e.pointerId)) p.el.releasePointerCapture(e.pointerId);
        place();
        if (keep && table2 && seat2 && Math.abs(target - lean(table2, seat2)) >= 12) on.drop(p.id, target);
      }
      from = null;
    };
    addEventListener("pointerup", (e) => end(e, true));
    addEventListener("pointercancel", (e) => end(e, false));
    p.el.addEventListener("click", () => {
      if (!moved) on.pick(p.id);
      moved = false;
    });
  }
  function place() {
    if (!table2 || !view2) return;
    W = floor.clientWidth;
    if (!W) return;
    const narrow = W < 620;
    S = narrow ? 86 : clamp(Math.min(W * 0.18, floor.clientHeight - 112), 76, 190);
    floor.style.setProperty("--w", `${S}px`);
    const gap = narrow ? S * 0.62 : Math.min(S * 0.78, (W - S) / 4), order = people.map((p, i) => {
      const s = table2.seats[i];
      return { p, s, v: s.base === null ? 0 : lean(table2, s), x: 0 };
    });
    for (const { p, s } of order) p.name.textContent = s.name;
    const wide = new Map(order.map(({ p }) => [p, p.name.offsetWidth])), room = (a, b) => Math.max(gap, narrow ? 0 : Math.min((wide.get(a) + wide.get(b)) / 2 + 6, (W - S) / 4));
    for (const o of order) o.x = o.s.base === null ? toX(-80 + 40 * table2.seats.indexOf(o.s)) : toX(o.v);
    order.sort((a, b) => a.x - b.x);
    for (let n = 0; n < 80; n++) {
      for (let j = 1; j < order.length; j++) {
        const d = room(order[j - 1].p, order[j].p) - (order[j].x - order[j - 1].x);
        if (d > 0.01) {
          order[j].x += d / 2;
          order[j - 1].x -= d / 2;
        }
      }
      for (const o of order) o.x = clamp(o.x, S / 2, W - S / 2);
    }
    order.forEach((o, j) => {
      const { p, s, v } = o, thinking = view2.thinking.has(s.id), chosen = view2.selected === s.id;
      if (!p.held) {
        p.tx = o.x;
        p.ty = narrow && j % 2 ? -104 : 0;
        p.tm = s.base === null ? 0 : v / 100;
      }
      if (!p.placed) {
        p.placed = true;
        p.x = p.tx;
        p.y = p.ty;
        p.m = p.tm;
      }
      p.el.style.zIndex = chosen ? "4" : j % 2 ? "2" : "3";
      p.el.classList.toggle("is-out", !s.in);
      p.el.classList.toggle("is-thinking", thinking);
      p.el.classList.toggle("is-unread", view2.unread.has(s.id) && !thinking);
      p.el.classList.toggle("is-waiting", s.base === null && !thinking);
      p.el.setAttribute("aria-pressed", String(chosen));
      p.el.setAttribute("aria-label", `${s.name}, ${!s.in ? "not at the table" : s.base === null ? "has not answered yet" : stands(v)}${thinking ? ", thinking" : ""}`);
      paint(p);
    });
    drawTrail();
    if (calm.matches) for (const p of people) {
      p.x = p.tx;
      p.y = p.ty;
      p.m = p.tm;
      paint(p);
    }
    else go2();
  }
  function paint(p) {
    p.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)${p.held ? " translateY(-10px)" : ""}`;
    p.face.mood(p.m);
  }
  function drawTrail() {
    const s = table2?.seats.find((x) => x.id === view2?.selected), p = people.find((x) => x.id === s?.id);
    const from = s && s.base !== null ? toX(s.base) : 0, far = !!s && !!p && s.in && s.base !== null && Math.abs(lean(table2, s) - s.base) >= 5;
    trail.hidden = began.hidden = !far;
    if (!far) return;
    trail.style.left = `${Math.min(from, p.x)}px`;
    trail.style.width = `${Math.abs(p.x - from)}px`;
    began.style.left = `${from}px`;
    began.classList.toggle("is-left", from > W / 2);
  }
  function go2() {
    if (raf) return;
    last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.032, (now - last) / 1e3);
      last = now;
      let busy = false;
      for (const p of people) {
        if (p.held) continue;
        const dx = p.tx - p.x, dy = p.ty - p.y, dm = p.tm - p.m;
        if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3 && Math.abs(dm) < 4e-3 && Math.abs(p.vx) < 2) {
          if (dx || dy || dm) {
            p.x = p.tx;
            p.y = p.ty;
            p.m = p.tm;
            p.vx = 0;
            paint(p);
          }
          continue;
        }
        busy = true;
        p.vx += (dx * 60 - p.vx * 12) * dt;
        p.x = clamp(p.x + p.vx * dt, S / 2 - 12, W - S / 2 + 12);
        p.y += dy * Math.min(1, dt * 9);
        p.m += dm * Math.min(1, dt * 5);
        paint(p);
      }
      drawTrail();
      api.onMove?.();
      raf = busy ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
  }
  new ResizeObserver(() => {
    if (floor.clientWidth !== W) for (const p of people) p.placed = false;
    place();
    api.onMove?.();
  }).observe(floor);
  const api = {
    draw(t, v) {
      const now = `${t.id}/${t.seats.length}`;
      table2 = t;
      view2 = v;
      if (now !== key) {
        key = now;
        build(t);
      }
      place();
    },
    x: (id) => people.find((p) => p.id === id)?.x ?? 0,
    onMove: null
  };
  return api;
}

// src/example.ts
var PEOPLE = [
  ["Money", "The school's budget, now and in three years.", -15, "I see small savings and one big unknown. I can't back this on hope.", "Heating and buses cost less with four days, but salaries stay the same. Until someone puts a number on it, the savings are a guess."],
  ["Law", "The hours and rules the school must keep.", -50, "Pupils must get a set number of hours a year. Five days into four doesn't fit yet.", "Drop a day and the hours have to go somewhere. Without a plan for them, the inspectors will stop this in the first term."],
  ["Teachers", "The people in front of the class.", 45, "A free day to plan lessons would keep good people here.", "Most of us plan at night and on Sundays. A quiet day would do more for us than a small raise."],
  ["Parents", "Families who work five days a week.", -75, "I work Fridays. Who looks after my kids?", "A day off for the school is a day of paid childcare for me. Not every family can carry that, and nobody has asked us yet."],
  ["Skeptic", "What everyone else is too hopeful about.", -60, "Everyone loves an idea until year two. Show me a school that kept it.", "Trials look good because everyone tries hard. I want to see what is left once the excitement has worn off."]
];
var FACTS = [
  ["Friday childcare is free", 3, {
    0: [-45, "Free childcare is lovely, and I have to pay for it. That eats the savings."],
    3: [105, "If Fridays are covered, I'm happy to try it."],
    4: [10, "That removes one complaint. Not the main one."]
  }],
  ["Test scores held steady at nearby schools", 4, {
    2: [15, "It matches what we expected. Rested classes learn better."],
    3: [30, "Good to know their results won't suffer."],
    4: [95, "Real results from schools like ours. I didn't expect to change my mind."]
  }],
  ["School days get 70 minutes longer", 1, {
    1: [85, "Longer days solve the hours problem. That was my main objection."],
    2: [-65, "Seventy more minutes a day? The youngest are done by two o'clock."],
    3: [-10, "Longer days help with pick-up, but my youngest will be tired."]
  }],
  ["Buses cost 18% less", 0, { 0: [70, "Now there is a real saving to point at. I'm in favor."] }],
  ["Two teachers leave if nothing changes", 2, {
    0: [35, "Replacing two teachers costs more than people think."],
    2: [30, "This is the part nobody wants to say out loud. People will go."],
    4: [15, "Fair. Doing nothing has a cost too."]
  }]
];
function example() {
  const seats = PEOPLE.map(([name, cares, base, say, why], i) => ({ id: `s${i}`, face: FACES[i], name, cares, in: true, base, say, why, talk: [] }));
  return {
    id: "example",
    example: true,
    created: 0,
    updated: 0,
    seats,
    question: "Should our school move to a four-day week?",
    details: "A primary school with 240 pupils and 14 teachers. The idea is to close on Fridays, starting next September.",
    facts: FACTS.map(([text, by, moves], k) => ({
      id: `e${k}`,
      text,
      by: `s${by}`,
      on: 0,
      moves: Object.fromEntries(seats.map((s, i) => [s.id, { shift: moves[i]?.[0] ?? 0, say: moves[i]?.[1] ?? "" }]))
    }))
  };
}

// src/store.ts
var KEY = "t.";
var CURRENT = "current";
var OFFER = "offer";
function isTable(v) {
  if (typeof v !== "object" || v === null) return false;
  const t = v;
  return typeof t.id === "string" && typeof t.question === "string" && Array.isArray(t.seats) && t.seats.length > 0 && Array.isArray(t.facts) && t.seats.every((s) => s && typeof s.id === "string" && Array.isArray(s.talk)) && t.facts.every((f) => f && typeof f.text === "string" && typeof f.moves === "object" && f.moves !== null);
}
async function readTable(id) {
  const v = await window.lobby.state.get(KEY + id);
  return isTable(v) ? v : id === "example" ? example() : void 0;
}
async function readTables() {
  const ids = (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY)).map((k) => k.slice(KEY.length));
  const all = (await Promise.all([.../* @__PURE__ */ new Set([...ids, "example"])].map(readTable))).filter((t) => t !== void 0);
  return all.sort((a, b) => Number(!!a.example) - Number(!!b.example) || b.updated - a.updated);
}
async function saveTable(t) {
  t.updated = Date.now();
  await window.lobby.state.set(KEY + t.id, t);
}
var removeTable = (id) => window.lobby.state.remove(KEY + id);
async function trimTables() {
  const mine = (await readTables()).filter((t) => !t.example);
  await Promise.all(mine.slice(MAX_TABLES).map((t) => removeTable(t.id)));
}
async function readCurrent() {
  const id = await window.lobby.state.get(CURRENT);
  return (typeof id === "string" ? await readTable(id) : void 0) ?? await readTable("example");
}
var saveCurrent = (id) => window.lobby.state.set(CURRENT, id);
async function readOffer() {
  const v = await window.lobby.state.get(OFFER);
  return v && typeof v.question === "string" && Array.isArray(v.seats) ? v : void 0;
}
var saveOffer = (o) => window.lobby.state.set(OFFER, o);
var clearOffer = () => window.lobby.state.remove(OFFER);

// src/tools.ts
function serveTools(own) {
  const current = async () => own.table?.() ?? await readCurrent();
  document.modelContext.registerTool({
    name: "read_table",
    execute: async () => {
      const t = await current();
      return {
        question: t.question,
        details: t.details,
        example: !!t.example,
        verdict: verdict(t),
        advisers: t.seats.filter((s) => s.in).map((s) => ({ name: s.name, looksAfter: s.cares, lean: s.base === null ? null : Math.round(lean(t, s)), stands: s.base === null ? "not asked yet" : stands(lean(t, s)), says: lastWords(t, s).say })),
        onTheTable: onTable(t).map((f) => ({ fact: f.text, source: f.source ?? null })),
        stillUnknown: t.facts.filter((f) => !f.on && f.by !== "round").map((f) => ({ fact: f.text, wouldMoveMost: reach(t, f).most?.name ?? null })),
        decided: t.decided ? { choice: t.decided.choice, why: t.decided.why } : null
      };
    }
  });
  document.modelContext.registerTool({
    name: "offer_fact",
    execute: async (input) => {
      const { fact, source } = input;
      const t = await current();
      if (t.example) return { ok: false, reason: "Only the sample is on the table. Use offer_decision to draft the person's own decision first." };
      let f;
      try {
        f = addFact(t, { text: fact, by: "agent", ...source?.trim() ? { source: tidy(source, 200) } : {} });
      } catch (e) {
        return { ok: false, reason: e instanceof Error ? e.message : "The fact could not be added." };
      }
      await saveTable(t);
      own.changed({ table: t });
      return { ok: true, question: t.question, fact: f.text, onTheTable: f.on > 0, note: "The person sees it beside the table and decides whether to put it on." };
    }
  });
  document.modelContext.registerTool({
    name: "offer_decision",
    execute: async (input) => {
      const { question, details, seats } = input;
      const q = tidy(question, MAX_QUESTION);
      if (!q) return { ok: false, reason: "The question is empty." };
      const offer2 = { question: q, details: (details ?? "").trim().slice(0, MAX_DETAILS), seats: fiveRoles(seats), at: Date.now() };
      await saveOffer(offer2);
      own.changed({ offer: offer2 });
      return { ok: true, seats: offer2.seats.map((s) => s.name), note: "The draft waits in Round table. The person starts it." };
    }
  });
}

// src/page.ts
var table;
var offer;
serveTools({
  table: () => table,
  changed: (what) => {
    if (what.offer) offer = what.offer;
    if (what.table && what.table.id === table?.id) fresh = what.table.facts.at(-1)?.id ?? null;
    render();
  }
});
var $ = (s) => document.querySelector(s);
var el = (tag, cls = "", text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== void 0) e.textContent = text;
  return e;
};
var button = (cls, text, click) => {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", click);
  return b;
};
var message = (e) => e instanceof Error ? e.message : String(e);
var bub = $(".bub");
var tail = $(".tail");
var slot = $(".bub-slot");
var sayField = $("#say");
var sayGo = $(".say-go");
var factField = $("#fact");
var factGo = $(".fact-go");
var cards = $(".cards");
var status = $(".status");
var act = $(".status-act");
var listBox = $(".list");
var listButton = $(".open-list");
var decide = $(".decide");
var selected = "s0";
var unread = /* @__PURE__ */ new Set();
var whyOpen = false;
var fresh = null;
var queue = [];
var loaded = /* @__PURE__ */ new Map();
var note = null;
var dirty = /* @__PURE__ */ new Map();
var saver = 0;
function save(t) {
  dirty.set(t.id, t);
  if (!saver) saver = window.setTimeout(flush, 300);
}
function flush() {
  clearTimeout(saver);
  saver = 0;
  const all = [...dirty.values()];
  dirty.clear();
  for (const t of all) saveTable(t).catch((e) => {
    note = { text: message(e), bad: true };
    render();
  });
}
addEventListener("pagehide", flush);
var advisers = new Advisers((t) => {
  save(t);
  render();
});
var seatOf = (t, id) => t.seats.find((s) => s.id === id);
var scene = stage($(".floor"), {
  pick: (id) => {
    select(id);
  },
  drop: (id, target) => {
    const s = table && seatOf(table, id);
    if (s) void askReach(s, target);
  }
});
function select(id) {
  if (selected !== id) whyOpen = false;
  selected = id;
  unread.delete(id);
  render();
}
function placeBubble() {
  const x = scene.x(selected), w = bub.offsetWidth, W = slot.clientWidth, left = Math.max(0, Math.min(W - w, x - w / 2));
  bub.style.transform = `translateX(${left}px)`;
  tail.style.left = `${Math.max(26, Math.min(w - 26, x - left))}px`;
}
scene.onMove = placeBubble;
function render() {
  const t = table;
  if (!t) return;
  if (!seatOf(t, selected)) selected = t.seats[0].id;
  const work = advisers.work?.table === t ? advisers.work : null, busy = advisers.work !== null;
  const title = $(".question");
  title.textContent = t.question;
  title.classList.toggle("is-long", t.question.length > 64);
  $(".sample").hidden = !t.example;
  const stamp = $(".stamp");
  stamp.hidden = !t.decided;
  if (t.decided) stamp.textContent = `You decided: ${CHOICES[t.decided.choice].toLowerCase()}`;
  const c = count(t), next = nextToCheck(t);
  $(".tally").textContent = work?.kind === "open" && !c.all ? "They are thinking it over." : c.all ? verdict(t) : "Nobody has answered yet.";
  $(".next").textContent = next ? `Find out whether \u201C${lower(short(next.fact.text))}\u201D. That would move ${next.most.name} the most.` : "";
  $(".open-decide").disabled = !c.all;
  $(".offer").hidden = !offer;
  if (offer) $(".offer-text").textContent = `Your agent drafted a decision: ${offer.question}`;
  renderBubble(t, busy);
  renderFacts(t);
  scene.draw(t, { selected, thinking: work?.waiting ?? /* @__PURE__ */ new Set(), unread, locked: busy });
  placeBubble();
}
function lower(s) {
  return /^(?:the|a|an|this|that|these|those|our|my|we|they|you|it|there|nobody|everyone|most|all|two|three|four|five|at|in|if|no)\b/i.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}
function renderBubble(t, busy) {
  const s = seatOf(t, selected), w = lastWords(t, s), v = lean(t, s), thinking = advisers.work?.table === t && advisers.work.waiting.has(s.id);
  $(".bub-name").textContent = s.name;
  $(".bub-stand").textContent = !s.in ? "has left the table" : s.base === null ? "" : { for: "is for it", against: "is against it", undecided: "is undecided" }[stands(v)];
  $(".bub-about").textContent = s.base === null ? "" : w.you ? `on \u201C${w.you}\u201D` : w.about ? `on \u201C${w.about}\u201D` : "";
  $(".bub-say").textContent = w.say || (thinking ? "Thinking\u2026" : "I haven't been asked yet.");
  const opening = !w.about && !w.you && !!s.why && s.base !== null;
  const why = $(".bub-why"), whyLink = $(".why-link");
  whyLink.hidden = !opening;
  whyLink.textContent = whyOpen ? "Less" : "Why?";
  why.hidden = !opening || !whyOpen;
  why.textContent = s.why;
  const can = s.in && s.base !== null;
  $(".say-form").hidden = !can;
  sayField.placeholder = "Ask, or argue back";
  sayGo.disabled = busy || !sayField.value.trim();
  const change = $(".reach-link"), leave = $(".leave-link");
  change.hidden = !can;
  change.disabled = busy;
  leave.textContent = s.in ? "Send away" : "Call back";
  leave.disabled = busy || s.in && t.seats.filter((x) => x.in).length === 1;
}
function renderFacts(t) {
  const work = advisers.work?.table === t ? advisers.work : null;
  const waiting = new Set(queue.filter((q) => q.table === t).map((q) => q.fact.id));
  const gaps = missing(t).length + onTable(t).filter((f) => !waiting.has(f.id)).reduce((n, f) => n + missing(t, f).length, 0);
  const show2 = (text, bad, label = "", click) => {
    status.textContent = text;
    status.classList.toggle("is-bad", bad);
    act.hidden = !label;
    act.textContent = label;
    act.onclick = click ?? null;
  };
  if (work) {
    const got = work.asked.length - work.waiting.size, one = seatOf(t, work.asked[0])?.name ?? "They";
    show2(work.asked.length > 1 ? `${got} of ${work.asked.length} have answered` : work.kind === "reach" ? `${one} is working out what it would take` : `${one} is thinking`, false, "Stop", () => {
      queue.length = 0;
      advisers.stop();
    });
  } else if (advisers.work) show2(`Your advisers are still busy with \u201C${short(advisers.work.table.question)}\u201D`, false);
  else if (gaps) {
    const off = /switched off/i.test(advisers.problem ?? "");
    show2(advisers.problem ?? (gaps === 1 ? "One answer is missing." : `${gaps} answers are missing.`), !!advisers.problem, off ? "Turn it on" : advisers.problem ? "Try again" : "Ask them", () => void (off ? allow() : fill(t)));
  } else if (advisers.problem) show2(advisers.problem, true, /switched off/i.test(advisers.problem) ? "Turn it on" : "", () => void allow());
  else if (note) show2(note.text, note.bad);
  else if (t.seats.filter((s) => s.in && s.base !== null).length > 1) show2("", false, "Let them hear each other", () => void hearEachOther(t));
  else show2("", false);
  factGo.disabled = !factField.value.trim() || !count(t).all;
  const focused = document.activeElement?.closest(".card")?.dataset.id;
  const scrolled = cards.scrollLeft;
  cards.replaceChildren(...t.facts.map((f) => {
    const card = el("div", "card"), b = button("card-in", "", () => void toggle(t, f)), left = missing(t, f).length, asking = work?.fact === f;
    card.dataset.id = f.id;
    b.setAttribute("aria-pressed", String(f.on > 0));
    card.classList.toggle("is-on", f.on > 0);
    card.classList.toggle("is-round", f.by === "round");
    b.append(el("span", "card-text", f.text));
    b.title = f.text;
    card.classList.toggle("is-new", fresh === f.id);
    if (asking) {
      const bar = el("span", "card-bar"), fill2 = el("i");
      fill2.style.width = `${(work.asked.length - work.waiting.size) / work.asked.length * 100}%`;
      bar.append(fill2);
      b.append(bar);
    } else {
      const [who, way] = footnote(t, f, waiting.has(f.id), left).split(" \u2192 "), line = el("small");
      line.append(el("span", "card-who", who));
      if (way) line.append(el("span", "card-way", ` \u2192 ${way}`));
      b.append(line);
    }
    card.append(b);
    if (!f.on && !t.example) {
      const x = button("card-x", "\xD7", () => {
        t.facts = t.facts.filter((o) => o !== f);
        save(t);
        render();
      });
      x.setAttribute("aria-label", `Remove: ${f.text}`);
      card.append(x);
    }
    return card;
  }));
  cards.classList.toggle("is-many", t.facts.length > 6);
  cards.scrollLeft = scrolled;
  arrows();
  fresh = null;
  if (focused) cards.querySelector(`[data-id="${focused}"] .card-in`)?.focus({ preventScroll: true });
}
var short = (s) => s.length > 50 ? `${s.slice(0, 48).trimEnd()}\u2026` : s;
function footnote(t, f, waiting, left) {
  if (waiting) return "Up next";
  const { most, shift } = reach(t, f), moved = most && Math.abs(shift) >= 5;
  if (f.on) return f.by === "round" || !moved ? moved ? `Moved ${most.name} most` : left ? "On the table" : "Changed nobody's mind" : `${most.name} \u2192 ${shift > 0 ? "yes" : "no"}`;
  const from = f.by === "agent" ? `From your agent${f.source ? `: ${f.source}` : ""}` : f.source ?? "";
  if (from) return from;
  const who = seatOf(t, f.by)?.name;
  return who ? `Asked by ${who}` : "Off the table";
}
function follow(t, f) {
  if (table !== t) return;
  const moved = t.seats.filter((s) => s.in && f.moves[s.id]?.say).sort((a, b) => Math.abs(f.moves[b.id].shift) - Math.abs(f.moves[a.id].shift));
  if (!moved.length) return;
  selected = moved[0].id;
  whyOpen = false;
  unread = new Set(moved.slice(1).map((s) => s.id));
}
async function toggle(t, f) {
  note = null;
  if (f.on) {
    f.on = 0;
    const i = queue.findIndex((q) => q.fact === f);
    if (i >= 0) queue.splice(i, 1);
    unread.clear();
  } else {
    advisers.problem = null;
    putOn(t, f);
    follow(t, f);
    if (missing(t, f).length) queue.push({ table: t, fact: f });
  }
  save(t);
  render();
  await pump();
}
async function pump() {
  while (!advisers.work && queue.length) {
    const { table: t, fact } = queue.shift();
    if (!fact.on || !missing(t, fact).length) continue;
    const result = await advisers.hear(t, fact);
    follow(t, fact);
    if (result !== "done") queue.length = 0;
    if (result !== "done" && !Object.values(fact.moves).some((m) => m.say)) fact.on = 0;
    save(t);
    render();
  }
}
function reveal(f) {
  const c = cards.querySelector(`[data-id="${f.id}"]`);
  if (!c) return;
  const a = c.getBoundingClientRect(), b = cards.getBoundingClientRect();
  cards.scrollLeft += Math.max(0, a.right - b.right + 6) || Math.min(0, a.left - b.left - 6);
}
var back = $(".cards-back");
var more = $(".cards-more");
function arrows() {
  back.hidden = more.hidden = cards.scrollWidth <= cards.clientWidth + 2;
  back.disabled = cards.scrollLeft < 12;
  more.disabled = cards.scrollLeft > cards.scrollWidth - cards.clientWidth - 12;
}
back.addEventListener("click", () => cards.scrollBy({ left: -cards.clientWidth, behavior: "smooth" }));
more.addEventListener("click", () => cards.scrollBy({ left: cards.clientWidth, behavior: "smooth" }));
cards.addEventListener("scroll", arrows);
new ResizeObserver(arrows).observe(cards);
cards.addEventListener("wheel", (e) => {
  if (e.deltaX || e.ctrlKey || cards.scrollWidth <= cards.clientWidth) return;
  cards.scrollLeft += e.deltaY;
  e.preventDefault();
}, { passive: false });
function putFact() {
  const t = table, text = tidy(factField.value, MAX_FACT);
  if (!t || !text || !count(t).all) return;
  let f;
  try {
    f = addFact(t, { text, by: "you" });
  } catch (e) {
    note = { text: message(e), bad: true };
    render();
    return;
  }
  factField.value = "";
  fresh = f.id;
  if (!f.on) void toggle(t, f);
  else render();
  reveal(f);
}
async function hearEachOther(t) {
  if (advisers.work) return;
  const n = t.facts.filter((f) => f.by === "round").length;
  try {
    await toggle(t, addFact(t, { text: n ? `They heard each other again (${n + 1})` : "They heard each other", by: "round" }));
  } catch (e) {
    note = { text: message(e), bad: true };
    render();
  }
}
async function speak() {
  const t = table, you = tidy(sayField.value, 600), s = t && seatOf(t, selected);
  if (!t || !s || !you || advisers.work) return;
  sayField.value = "";
  note = null;
  const result = await advisers.talk(t, s, you);
  if (result === "done" && table === t) select(s.id);
  else if (result !== "done" && !sayField.value && table === t) {
    sayField.value = you;
    render();
  }
  await pump();
}
async function askReach(s, target) {
  const t = table;
  if (!t || advisers.work) return;
  note = null;
  selected = s.id;
  unread.delete(s.id);
  const was = t.facts.length, f = await advisers.reach(t, s, target);
  if (f && table === t) {
    fresh = f.id;
    note = { text: t.facts.length > was ? `${s.name} named what it would take. Tap it to see them move.` : `${s.name} asks for something already here: \u201C${short(f.text)}\u201D`, bad: false };
    render();
    reveal(f);
  }
  await pump();
}
async function fill(t) {
  if (advisers.work) return;
  if (missing(t).length && await advisers.open(t) !== "done") return;
  for (const fact of onTable(t)) if (missing(t, fact).length) queue.push({ table: t, fact });
  await pump();
}
async function allow() {
  if (await window.lobby.permissions.request(["agent-read"])) {
    advisers.problem = null;
    render();
    if (table) await fill(table);
  }
}
$(".say-form").addEventListener("submit", (e) => e.preventDefault());
$(".fact-form").addEventListener("submit", (e) => e.preventDefault());
var onEnter = (field, f) => field.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) {
    e.preventDefault();
    f();
  }
});
onEnter(sayField, () => void speak());
onEnter(factField, putFact);
sayGo.addEventListener("click", () => void speak());
factGo.addEventListener("click", putFact);
sayField.addEventListener("input", () => {
  sayGo.disabled = advisers.work !== null || !sayField.value.trim();
});
factField.addEventListener("input", () => {
  factGo.disabled = !factField.value.trim() || !table || !count(table).all;
});
$(".why-link").addEventListener("click", () => {
  whyOpen = !whyOpen;
  render();
});
$(".reach-link").addEventListener("click", () => {
  const s = table && seatOf(table, selected);
  if (s) void askReach(s, lean(table, s) > 10 ? -70 : 70);
});
$(".leave-link").addEventListener("click", () => {
  const s = table && seatOf(table, selected);
  if (!s) return;
  s.in = !s.in;
  save(table);
  render();
});
async function show(id) {
  const t = loaded.get(id) ?? await readTable(id);
  if (!t) return;
  loaded.set(id, t);
  table = t;
  selected = t.seats[0].id;
  unread = /* @__PURE__ */ new Set();
  whyOpen = false;
  note = null;
  if (!advisers.work) advisers.problem = null;
  sayField.value = factField.value = "";
  void saveCurrent(id);
  view("table");
  render();
}
function view(name) {
  $(".table-view").hidden = name !== "table";
  $(".new-view").hidden = name !== "new";
  closeList();
  scrollTo(0, 0);
}
function closeList() {
  listBox.hidden = true;
  listButton.setAttribute("aria-expanded", "false");
}
async function openList() {
  flush();
  const all = (await readTables()).map((t) => loaded.get(t.id) ?? t);
  $(".list-items").replaceChildren(...all.map((t) => {
    const li = el("li"), item = button("item", t.question, () => void show(t.id));
    li.classList.toggle("is-here", t.id === table?.id);
    item.append(el("small", "", [t.example ? "Sample" : "", t.decided ? `You decided: ${CHOICES[t.decided.choice].toLowerCase()}` : verdict(t) || "Not asked yet"].filter(Boolean).join(". ")));
    li.append(item);
    if (!t.example && advisers.work?.table !== t) {
      const x = button("item-x", "Delete", () => {
        if (!x.classList.contains("is-sure")) {
          x.classList.add("is-sure");
          x.textContent = "Delete it";
          return;
        }
        void drop(t);
      });
      x.setAttribute("aria-label", `Delete: ${t.question}`);
      x.addEventListener("blur", () => {
        x.classList.remove("is-sure");
        x.textContent = "Delete";
      });
      li.append(x);
    }
    return li;
  }));
  listBox.hidden = false;
  listButton.setAttribute("aria-expanded", "true");
}
async function drop(t) {
  dirty.delete(t.id);
  loaded.delete(t.id);
  await removeTable(t.id);
  if (table?.id === t.id) await show((await readTables())[0].id);
  await openList();
}
listButton.addEventListener("click", () => {
  if (listBox.hidden) void openList();
  else closeList();
});
document.addEventListener("pointerdown", (e) => {
  if (!listBox.hidden && !listBox.contains(e.target) && !listButton.contains(e.target)) closeList();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !listBox.hidden) {
    closeList();
    listButton.focus();
  }
});
$(".share").addEventListener("click", async () => {
  if (await window.lobby.permissions.request(["outside-tools"])) {
    $(".share-text").textContent = "On. Also switch on \u201CAgents that can use Lobby's tools\u201D in Settings, Agents, then start a new session.";
    $(".share").hidden = true;
  }
});
var STARTERS = ["Should I take the job in another city?", "Should we raise our prices?", "Should the clinic open on Saturdays?", "Should we move Mom closer to us?"];
var qField = $("#q");
var dField = $("#d");
var nameField = $("#sn");
var caresField = $("#sc");
var go = $(".go");
var fit = $(".fit");
var seatsBox = $(".seats");
var newProblem = $(".new-problem");
var roles = fiveRoles();
var seat = 0;
var fitting = false;
var heads = FACES.map((name, i) => {
  const b = button("seat", "", () => {
    seat = i;
    renderNew();
  }), f = face(name), label = el("span");
  f.mood([0.6, 0.2, 0.7, 0.3, -0.35][i]);
  b.append(f.svg, label);
  seatsBox.append(b);
  return { b, f, name: label };
});
$(".starters").append(...STARTERS.map((s) => button("", s, () => {
  qField.value = s;
  renderNew();
  dField.focus();
})));
function renderNew(typing = false) {
  heads.forEach((h, i) => {
    h.name.textContent = roles[i].name || "Someone";
    h.b.setAttribute("aria-pressed", String(i === seat));
  });
  if (!typing) {
    nameField.value = roles[seat].name;
    caresField.value = roles[seat].cares;
  }
  $(".roles").replaceChildren(...ROLES.map((r) => {
    const b = button("", r.name, () => {
      roles[seat] = { ...r };
      renderNew();
    }), here = roles[seat].name === r.name;
    b.setAttribute("aria-pressed", String(here));
    b.disabled = !here && roles.some((x) => x.name === r.name);
    return b;
  }));
  const has = qField.value.trim() !== "";
  $(".starters").hidden = has;
  go.disabled = !has || fitting || advisers.work !== null || roles.some((r) => !r.name.trim());
  fit.disabled = !has || fitting || advisers.work !== null;
  fit.textContent = fitting ? "Looking for the right people\u2026" : "Pick five for this decision";
  seatsBox.classList.toggle("is-busy", fitting);
  if (advisers.work) newProblem.textContent = `Your advisers are still busy with \u201C${short(advisers.work.table.question)}\u201D.`;
}
function startNew(from) {
  qField.value = from?.question ?? "";
  dField.value = from?.details ?? "";
  roles = from ? fiveRoles(from.seats) : fiveRoles();
  seat = 0;
  newProblem.textContent = "";
  $(".from-agent").hidden = !from;
  view("new");
  renderNew();
  qField.focus();
}
qField.addEventListener("input", () => renderNew(true));
qField.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) {
    e.preventDefault();
    dField.focus();
  }
});
caresField.addEventListener("keydown", (e) => {
  if (e.key === "Enter") e.preventDefault();
});
nameField.addEventListener("input", () => {
  roles[seat] = { ...roles[seat], name: nameField.value };
  renderNew(true);
});
caresField.addEventListener("input", () => {
  roles[seat] = { ...roles[seat], cares: caresField.value };
});
fit.addEventListener("click", async () => {
  fitting = true;
  newProblem.textContent = "";
  renderNew();
  try {
    roles = fiveRoles(await advisers.seats(tidy(qField.value, 300), dField.value.trim()));
  } catch (e) {
    newProblem.textContent = message(e);
    if (/switched off/i.test(message(e)) && await window.lobby.permissions.request(["agent-read"])) newProblem.textContent = "It's on now. Try again.";
  }
  fitting = false;
  renderNew();
});
go.addEventListener("click", async () => {
  if (go.disabled) return;
  const t = newTable(qField.value, dField.value, roles);
  loaded.set(t.id, t);
  try {
    await saveTable(t);
  } catch (e) {
    newProblem.textContent = message(e);
    return;
  }
  if (offer && !$(".from-agent").hidden) {
    offer = void 0;
    void clearOffer();
  }
  await show(t.id);
  void trimTables();
  if (await advisers.open(t) === "done" && table === t) {
    selected = [...t.seats].sort((a, b) => Math.abs(b.base ?? 0) - Math.abs(a.base ?? 0))[0].id;
    unread = new Set(t.seats.filter((s) => s.id !== selected).map((s) => s.id));
    render();
  }
  await pump();
});
$(".open-new").addEventListener("click", () => startNew());
$(".back").addEventListener("click", () => {
  view("table");
  render();
});
$(".offer-look").addEventListener("click", () => startNew(offer));
$(".offer-no").addEventListener("click", () => {
  offer = void 0;
  void clearOffer();
  render();
});
var whyField = $("#dw");
var whole = $("#wu");
var copied = $(".copied");
var choices = Object.keys(CHOICES).map((c) => {
  const b = button("", CHOICES[c], () => {
    if (table) {
      table.decided = { choice: c, why: tidy(whyField.value, 300), at: Date.now() };
      renderDecide();
    }
  });
  $(".choices").append(b);
  return { c, b };
});
function renderDecide() {
  if (!table) return;
  for (const { c, b } of choices) b.setAttribute("aria-pressed", String(table.decided?.choice === c));
  $(".reopen").hidden = !table.decided;
  whole.value = writeUp(table);
  save(table);
  render();
}
function openDecide() {
  whyField.value = table?.decided?.why ?? "";
  copied.textContent = "";
  renderDecide();
  decide.showModal();
}
$(".open-decide").addEventListener("click", openDecide);
$(".stamp").addEventListener("click", openDecide);
whyField.addEventListener("input", () => {
  if (table?.decided) {
    table.decided.why = tidy(whyField.value, 300);
    renderDecide();
  }
});
$(".reopen").addEventListener("click", () => {
  delete table?.decided;
  renderDecide();
});
$(".close").addEventListener("click", () => decide.close());
decide.addEventListener("click", (e) => {
  if (e.target === decide) decide.close();
});
$(".copy").addEventListener("click", () => {
  whole.focus();
  whole.select();
  copied.textContent = document.execCommand("copy") ? "Copied" : "Press \u2318C to copy";
});
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible") {
    flush();
    return;
  }
  offer = await readOffer();
  render();
});
void (async () => {
  try {
    const [t, o] = await Promise.all([readCurrent(), readOffer()]);
    offer = o;
    loaded.set(t.id, t);
    table = t;
    if (count(t).all) selected = [...t.seats].filter((s) => s.in).sort((a, b) => lean(t, a) - lean(t, b))[0].id;
    render();
  } catch (e) {
    $(".question").textContent = "Your decisions could not be read";
    $(".verdict").textContent = message(e);
  }
})();
