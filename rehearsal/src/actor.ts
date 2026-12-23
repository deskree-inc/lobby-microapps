// The person's agent, playing the character: the prompts, and reading its answers while they are still being written.
// Everything the person typed goes in data, as Lobby asks; the prompts hold only this app's own words.
import { languageFor, strays } from "./language";
import { CUTS, FEELINGS, clamp, type Feeling } from "./face";
import { here, pathTo, readFeeling, readMood, readOptions, sceneFrom, text, tries, type Moment, type Review, type Scene, type Toughness } from "./scenes";

const JSON_ONLY = "Answer with one JSON object and nothing else: no code fence, no words before or after it. Do not use any tools or read any files; everything you need is in the data.";
const LANGUAGE = "Your settings, your instructions and the person's name say nothing about the language to answer in. Only the words of the rehearsal do.";
const PEOPLE = "Never guess the gender of the person who rehearses: write \"they\", or \"you\" when speaking to them.";
const SAFE = "If what the person writes suggests that they or someone else may be in real danger or may be thinking of self-harm, step out of the scene: make reply one kind, plain sentence, say in coach that they deserve real help now and to contact local emergency services or a helpline, and set over to true.";
const TOUGH: Record<Toughness, string> = {
  gentle: "They want this to go well and forgive clumsy words.",
  realistic: "They react as a real person in their place would: good points move them, vague or pushy ones do not.",
  tough: "They are hard to move: they interrupt, push back and test every weak point. Only a really good line opens them up, and it is never hopeless.",
};
const FIELDS = `"feeling": one of ${FEELINGS.join(", ")}: what shows on their face now,
"mood": a whole number from -100 (closed, leaving) to 100 (fully on the person's side),`;
const OPTIONS = `"options": three quite different things the person could say next, each {"label": 2 to 4 words naming the approach, "line": the words to say, at most 14}. Mix them: at least one should be a tempting mistake, in no fixed place, and never say which is which. Each is spoken by the person who rehearses, about themself as "I", to the other person as "you", and holds no invented fact, cause, number or promise: where the data does not give one that the line needs, leave a gap in square brackets for the person to fill in, such as "It happened because [the cause]."`;

const SCENE_PROMPT = (t: Toughness) => `A person wants to rehearse a hard conversation before having it for real. The data says what it is about and who it is with. Invent the other person so the rehearsal feels real, and open the scene. ${TOUGH[t]}
${JSON_ONLY} ${LANGUAGE} The keys, in this order:
"title": the conversation in 2 to 5 words, such as "Ask for a raise",
"name": the other person's first name; use the one the person gave, else invent one that fits,
"role": who they are to the person, such as "your manager",
"goal": what the person should leave with, in at most 9 words, as an instruction,
"secret": one or two sentences on what the other person really wants or fears and will not say unless asked well,
"lang": the language as a code, such as "en" or "pt-BR",
"look": {"skin": 0 (lightest) to 5 (darkest), "hair": 0 black, 1 dark brown, 2 brown, 3 red, 4 blond, 5 grey, 6 white, "cut": one of ${CUTS.join(", ")}, "top": 0 blue, 1 green, 2 crimson, 3 purple, 4 black, 5 orange, 6 teal, "beard": true or false, "glasses": true or false},
${FIELDS}
"opener": the first thing they say, 1 or 2 short spoken sentences that start in the middle of the moment,
"thought": what they think and do not say, at most 14 words,
"coach": one short sentence that helps the person begin,
${OPTIONS}.`;

const TURN_PROMPT = (t: Toughness) => `You play the other person in a rehearsal of a hard conversation, so that someone can practise it before having it for real. The data holds the scene, including a secret only you know, the conversation so far, and what the person says now. Stay that person: answer as they would, out loud, in 1 to 3 short spoken sentences, at most 40 words. You are that person: say \"I\", never your own name. What the data lists under notToldYet is hidden from you as the character: it is there only for writing the options. You know what the conversation in the data holds, line by line, and what you would know anyway. Until the person says it there, you have not heard it, so never hint at it or say they told you. ${TOUGH[t]} Never be easier than they would be just to be nice, and never give the secret away unless the person asks or listens well enough to earn it. Mood moves by at most 45 in one turn. ${PEOPLE} ${SAFE}
${JSON_ONLY} ${LANGUAGE} The keys, in this order:
"heard": what the person asks, offers or tells you in this line, all of it, in your words, at most 20 words, such as "They ask what I promised and offer to call the customer",
${FIELDS}
"reply": what they say, without their own name, answering what was heard: a question gets its answer, an offer gets a reaction,
"thought": what they think and do not say, at most 14 words,
"coach": you as a coach speaking to the person as "you", in one sentence of at most 13 words: how what was heard moved the other person, and why,
"over": true only when the conversation has really ended, for good or bad,
${OPTIONS}; an empty list when over is true.`;
const NEXT_PROMPT = `The person says their next line, in the data. Answer as the same person, with the same JSON object and nothing else.`;

const REVIEW_PROMPT = `Someone rehearsed a hard conversation, trying different lines and going back. The data holds the scene and every try from its start to its end: each moment has its id, what they said, what they heard and the other person's mood from -100 to 100. Tries that begin with the same moments part where the person went back, so what one try says never happened in the other: judge each on its own, and never tell them as one story or call a later try a recovery from an earlier one. Be a warm, honest coach who wants them to do well in the real conversation. Quote or name what they said rather than praising in general. Never mention ids, try numbers, scores or numbers for the mood: say how the other person felt. ${PEOPLE}
${JSON_ONLY} ${LANGUAGE} The keys, in this order:
"compare": one sentence on how the tries differ from each other, or what the only try did,
"headline": the lesson of the rehearsal, in at most 12 words, that is true without telling the tries in an order: never "then", "after", "recovered" or "the rest",
"worked": one to three things they did that helped, and nothing that hurt, each at most 20 words,
"turn": {"id": the id of the moment that hurt most or missed the biggest chance, "why": at most 25 words, "better": the words to say there instead, at most 35}, or null when there is none,
"say": two or three lines to say out loud in the real conversation, the very words from the person to the other as "I" and "you", never advice about them, each at most 30 words.`;

/** Every whole top-level {...} in a text, braces inside strings left alone. */
function objects(t: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0, inString = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = depth > 0;
    else if (c === "{") {
      if (!depth++) from = i;
    } else if (c === "}" && depth && !--depth) out.push(t.slice(from, i + 1));
  }
  return out;
}
/** The JSON object in an agent's answer: the last whole one, since an agent that corrects itself writes it again. Slips
 * agents make (a stray quote or comma before a bracket) are mended first. key: one it must hold, so a piece of a broken
 * answer is not taken for the whole; null when there is none. */
export function readObject(answer: string, key: string): Record<string, unknown> | null {
  for (const t of [answer, answer.replace(/,\s*"(\s*[}\]])/g, "$1").replace(/,(\s*[}\]])/g, "$1")])
    for (const o of objects(t).reverse())
      try {
        const v = JSON.parse(o) as Record<string, unknown>;
        if (key in v) return v;
      } catch { /* the one before it */ }
  return null;
}
/** A turn's answer, or as much of a broken one as can be read, so a good reply is never lost to a slip further on. */
export function readTurn(answer: string): Record<string, unknown> | null {
  const whole = readObject(answer, "reply");
  if (whole) return whole;
  const p = readPartial(answer);
  if (!p.said) return null;
  const one = (key: string) => new RegExp(`"${key}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`).exec(answer)?.[1];
  const read = (s: string | undefined) => { try { return s ? (JSON.parse(s) as string) : ""; } catch { return ""; } };
  const options = [...answer.matchAll(/"label"\s*:\s*("(?:[^"\\]|\\.)*")\s*,\s*"line"\s*:\s*("(?:[^"\\]|\\.)*")/g)].map((m) => ({ label: read(m[1]), line: read(m[2]) }));
  return { feeling: p.feeling, mood: p.mood === undefined ? undefined : p.mood * 100, reply: p.reply, thought: read(one("thought")), coach: read(one("coach")), over: /"over"\s*:\s*true/.test(answer), options };
}
export type Partial = { feeling?: Feeling; mood?: number; reply: string; said: boolean };
/** What can be shown of a turn's answer while it is still being written: the face first, then the words as they come. */
export function readPartial(answer: string): Partial {
  const feeling = /"feeling"\s*:\s*"(\w+)"/.exec(answer)?.[1], mood = /"mood"\s*:\s*(-?\d+)\s*[,}]/.exec(answer)?.[1];
  const m = /"reply"\s*:\s*"((?:[^"\\]|\\.)*)("?)/s.exec(answer);
  let reply = "";
  // (an escape cut in half, such as \u00e, waits for its other half)
  for (let raw = (m?.[1] ?? "").replace(/\\u[0-9a-fA-F]{0,3}$/, ""); raw; raw = raw.slice(0, -1)) {
    try {
      reply = JSON.parse(`"${raw.replace(/\n/g, "\\n")}"`) as string;
      break;
    } catch { /* one character fewer */ }
  }
  return { ...(mood !== undefined && { mood: clamp(Number(mood) / 100, -1, 1) }), ...(FEELINGS.find((f) => f === feeling) && { feeling: feeling as Feeling }), reply, said: m?.[2] === '"' };
}

export type Failure = { ok: false; reason: string; off?: boolean; stopped?: boolean };
type Answer = { ok: true; answer: string; taskId: string } | Failure;
let running: string | null = null, stopping = false;
/** The session that already knows the conversation up to one moment, so the next line there is answered sooner. */
let kept: { taskId: string; scene: string; at: number } | null = null;

const OFF = /switched off/;
/** Runs one task to its end and gives back its last message. */
async function ask(req: { prompt: string; data: string; keep?: boolean }, onText: (soFar: string) => void, after?: string): Promise<Answer> {
  let answer = "", message = -1, finish!: (a: Answer) => void, taskId = "";
  const done = new Promise<Answer>((r) => (finish = r));
  stopping = false;
  const hear = (e: MicroappTaskEvent) => {
    if (e.type === "text") {
      const n = e.message ?? 0;
      if (n > message) [answer, message] = ["", n];
      if (n === message) onText((answer += e.text));
    } else {
      running = null;
      finish(e.outcome === "completed" ? { ok: true, answer, taskId } : { ok: false, reason: e.reason ?? "Your agent stopped before it finished.", stopped: e.outcome === "cancelled" });
    }
  };
  const started = after ? await window.lobby.agent.followUp(after, { prompt: req.prompt, data: req.data }, hear) : await window.lobby.agent.run(req, hear);
  if (!started.ok) return { ok: false, reason: started.reason, off: OFF.test(started.reason) };
  taskId = running = started.taskId;
  // (stopped while it was starting)
  if (stopping) void window.lobby.agent.cancel(taskId);
  return done;
}
/** Asks in a language: named last in the prompt and in the data, since an agent may lean to the one it knows its person by, and asked once more when the answer came in another. */
async function askIn(language: string | undefined, req: { prompt: string; data: Record<string, unknown>; keep?: boolean }, onText: (soFar: string) => void, after?: string): Promise<Answer> {
  const last = `Keep the keys and the feeling in English. Write every other value in ${language ?? "the language the person rehearses in"}.`;
  const data = JSON.stringify({ ...req.data, ...(language && { languageOfTheAnswer: language }) }), hear = (t: string) => { if (!strays(t, language)) onText(t); };
  const a = await ask({ ...req, prompt: `${req.prompt}\n\n${last}`, data }, hear, after);
  if (!a.ok || stopping || !strays(a.answer, language)) return a;
  const again = { ...req, prompt: `${req.prompt}\n\nYour last answer was in the wrong language. Answer again, in ${language} only. ${last}`, data };
  return ask(again, hear, req.keep || after ? a.taskId : undefined);
}
export function stop(): void {
  stopping = true;
  if (running) void window.lobby.agent.cancel(running);
}
export function letGo(): void {
  if (kept) void window.lobby.agent.end(kept.taskId);
  kept = null;
}
const LOST = "Your agent's answer could not be read. Try again.";

export async function castScene(base: { id: string; situation: string; who: string; toughness: Toughness }, again = false): Promise<{ ok: true; scene: Scene } | Failure> {
  const { who, ...rest } = base;
  const a = await askIn(languageFor(base.situation, who), { prompt: SCENE_PROMPT(base.toughness), data: { conversation: base.situation, otherPerson: who } }, () => {});
  if (!a.ok) return a;
  const scene = sceneFrom(readObject(a.answer, "opener"), rest);
  if (!scene && !again) return castScene(base, true);
  return scene ? { ok: true, scene } : { ok: false, reason: LOST };
}

/** Says a line to the character from the moment the person is at. onPartial hears the answer as it is written. */
export async function sayLine(s: Scene, line: string, onPartial: (p: Partial) => void): Promise<{ ok: true; moment: Omit<Moment, "id" | "parent">; keep: (at: number) => void } | Failure> {
  const at = s.at, from = here(s), language = languageFor(line, from.reply, s.situation), hear = (t: string) => onPartial(readPartial(t));
  let a: Answer | null = null;
  if (kept && kept.scene === s.id && kept.at === at) {
    const after = kept.taskId;
    kept = null;
    a = await askIn(language, { prompt: NEXT_PROMPT, data: { personSays: line } }, hear, after);
    // (a session that closed meanwhile, or lost its place: start again with the whole conversation)
    if (!a.ok && !a.off && !a.stopped) a = null;
    else if (a.ok && !readTurn(a.answer)) {
      void window.lobby.agent.end(a.taskId);
      a = null;
    }
    if (!a && stopping) return { ok: false, reason: "", stopped: true };
  } else letGo();
  if (!a) {
    const { name, role, goal, situation, secret } = s;
    const conversation = pathTo(s, at).slice(-30).map((m) => ({ ...(m.line && { person: m.line }), [name]: m.reply, mood: Math.round(m.mood * 100) }));
    const start = () => askIn(language, { prompt: TURN_PROMPT(s.toughness), data: { scene: { name, role, personsGoal: goal, secret }, notToldYet: situation, conversation, personSays: line }, keep: true }, hear);
    a = await start();
    // (an answer that cannot be read is asked for once more)
    if (a.ok && !readTurn(a.answer)) {
      void window.lobby.agent.end(a.taskId);
      if (!stopping) a = await start();
    }
  }
  if (!a.ok) return a;
  const o = readTurn(a.answer), reply = text(o?.reply, 1200), taskId = a.taskId;
  if (!o || !reply) {
    void window.lobby.agent.end(taskId);
    return { ok: false, reason: LOST };
  }
  const mood = readMood(o.mood, from.mood), over = o.over === true;
  return {
    ok: true,
    moment: { label: "", line, reply, thought: text(o.thought, 200), coach: text(o.coach, 400), mood, feeling: readFeeling(o.feeling, mood), options: over ? [] : readOptions(o.options), over },
    keep: (now) => {
      letGo();
      kept = { taskId, scene: s.id, at: now };
    },
  };
}

export async function reviewScene(s: Scene, again = false): Promise<{ ok: true; review: Review } | Failure> {
  const { name, role, goal, situation, secret } = s;
  // (each try whole, though they share their beginnings: told as one list, an agent takes them for one conversation)
  const all = tries(s).slice(-10).map((end) => pathTo(s, end.id).slice(-16).map((m) => ({ id: m.id, ...(m.line && { person: m.line }), [name]: m.reply, mood: Math.round(m.mood * 100) })));
  const a = await askIn(languageFor(s.moments.map((m) => m.line).join(" "), situation), { prompt: REVIEW_PROMPT, data: { scene: { name, role, personsGoal: goal, situation, secret }, tries: Object.fromEntries(all.map((t, i) => [`try ${i + 1}, ${all.length > 1 ? "a separate conversation" : "the only one"}`, t])) } }, () => {});
  if (!a.ok) return a;
  const o = readObject(a.answer, "headline"), headline = text(o?.headline, 160), list = (v: unknown, n: number) => (Array.isArray(v) ? v.map((x) => text(x, 300)).filter(Boolean).slice(0, n) : []);
  if ((!o || !headline) && !again) return reviewScene(s, true);
  if (!o || !headline) return { ok: false, reason: LOST };
  const t = o.turn as { id?: unknown; why?: unknown; better?: unknown } | null | undefined, on = s.moments.find((m) => m.id === t?.id && m.parent >= 0);
  const turn = on && text(t!.better, 400) ? { at: on.id, why: text(t!.why, 300), better: text(t!.better, 400) } : null;
  return { ok: true, review: { headline, worked: list(o.worked, 3), turn, say: list(o.say, 3), secret } };
}
