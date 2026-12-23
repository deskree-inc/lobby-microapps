// The person's agent, asked in read-only tasks: it turns a decision told in words into a model, and changes one when the
// person says something about it. What the person wrote goes in data; what comes back is checked by model.ts, and an
// answer that cannot be used goes back once with what is wrong with it.
import { rampUnsaid } from "./formula";
import { languageFor, strays } from "./language";
import { bake, Model, readModel, readSurprise, Surprise } from "./model";
import { Decision, results } from "./store";

const SHAPE = `A model is JSON of this shape:
{
  "title": "Second café",                      // at most 32 characters
  "question": "Should I open a second café?",  // in the person's own voice
  "time": { "unit": "month", "steps": 24 },    // unit: day, week, month, quarter or year; 4 to 120 steps
  "outcome": { "label": "Money made so far", "before": "$", "after": "", "better": "more", "start": "-upfront", "formula": "outcome + sales - bills" },
  "goal": { "value": 0, "name": "Break even", "words": "have earned it all back" },
  "choices": [
    { "label": "Full café", "set": [{ "id": "upfront", "label": "Money to open", "before": "$", "value": 60000 }, { "id": "size", "label": "Of those customers, it can serve", "after": "%", "value": 100 }] },
    { "label": "Takeaway window", "set": [{ "id": "upfront", "label": "Money to open", "before": "$", "value": 18000 }, { "id": "size", "label": "Of those customers, it can serve", "after": "%", "value": 55 }] }
  ],
  "doubts": [
    { "id": "customers", "label": "Customers a day", "min": 40, "max": 260, "low": 90, "high": 170, "whole": true, "why": "Your first café is the best guide." },
    { "id": "spend", "label": "They spend", "before": "$", "min": 3, "max": 14, "low": 6, "high": 9 },
    { "id": "costs", "label": "Costs a month", "before": "$", "min": 8000, "max": 30000, "low": 16500, "high": 21500, "why": "Rent, wages and stock." },
    { "id": "fill", "label": "Months until it fills up", "min": 1, "max": 18, "low": 3, "high": 12, "whole": true }
  ],
  "parts": [
    { "id": "sales", "label": "Sales a month", "formula": "customers * size / 100 * ramp(fill) * max(0, 1 + 0.1 * luck) * 26 * spend" },
    { "id": "bills", "label": "Bills a month", "formula": "costs" }
  ],
  "surprises": [
    { "label": "A rival opens next door", "effects": [{ "on": "customers", "times": 0.8, "from": 7 }] },
    { "label": "The street is dug up", "effects": [{ "on": "customers", "times": 0.45, "from": 4, "to": 7 }] },
    { "label": "I win a grant", "effects": [{ "on": "outcome", "plus": 10000, "from": 6 }] }
  ],
  "notes": ["Open 26 days a month."]
}
How it is worked out: 400 futures are drawn. In each, every doubt falls somewhere between its low and high and stays there. Then, for each step t from 1 to steps, each part's formula is worked out in order, and then the outcome's.
- outcome: the one number the goal is about, whatever fits the decision: money, pages, kilos, days, members, points. "better" is "more" or "less". Give it a unit ("before" or "after") so its numbers can be read alone. "start" is its formula before step 1. In a formula, "outcome" is its value at the step before, so a running total is "outcome + ...".
- goal.words finishes the sentence "44 in 100 futures ...", with a plural verb, and names no length of time. Choose a goal the ways to go can really differ on: one that doing nothing always meets, such as "still have the savings I have today" when staying put adds to them, tells them nothing: aim higher. goal.name is a label of at most 28 characters for the line on the chart.
- doubts: 3 to 5 things the person cannot know yet and that really decide it. low and high are an honest range, wide when little is known; min and max are the ends of its slider, well past them. Any number you guess yourself belongs here, where they can drag it, and not inside a formula. "why" is one short sentence on where the range comes from. "before" and "after" are the unit ("$", "%", "kg"). A percentage is a number from 0 to 100, so divide it by 100 in the formula.
- Keep to what they said. "Keep my job" means the whole job at its whole pay. Never cut, halve or stretch a fact they gave, and never add a condition they did not mention.
- choices: 2 to 4 ways to go, only when the person is weighing ways that differ in numbers; doing nothing may be one. The first is the one their question asks about, since the lab opens on it. Its label is at most 28 characters. Settings are amounts a person can picture (hours a week, months, a share), never a yes/no switch. Every choice sets the same ids. Leave choices out otherwise.
- parts: named steps on the way, so the sums can be read. A part may have a "start" formula; its own name, or a later part's, means the value at the step before.
- surprises: 4 to 6 things that could really happen, good and bad, each on a doubt, a setting, a part or "outcome": times and/or plus, from a step, to a step (left out: to the end; for "outcome", once). The effect must be the size of what the label says: one hard song out of twelve does not make all twelve harder, and an extra rehearsal a week is a whole one.
- Formulas hold numbers, the ids above, t (the step), steps, luck (a new random number each step, mean 0, spread 1), + - * / % ^, comparisons, && || and ? :, and min, max, abs, round, floor, ceil, sqrt, exp, ln, pow, ramp(n, from) (0 until step from, then up to 1 over n steps; from is 0 when left out, so give it when something starts later, such as work that builds up only once they leave their job) and chance(p) (1 with probability p in this step, else 0). Nothing else.
- Every label is short, at most 40 characters, and in plain words the person would use, in the language they wrote in. No jargon.
- Check the units: a cost per month in a model with weekly steps must be divided.`;

const CREATE = `Someone is weighing a decision, told in their own words in the data below. Turn it into a model that a tool called What-if lab can play out as hundreds of possible futures.

${SHAPE}

Use every number they give. Where they give none, use what is usual for a case like theirs, keep the range wide, and say in "why" that it is a guess. Before you answer, work one middling future through in your head, and make sure the sums give a believable size. The odds should come out as they come out: do not steer them.

Do not use any tools and do not ask anything back. Answer with the model's JSON and nothing else.`;

const CHANGE = `Someone is using a tool called What-if lab, which plays a decision out as hundreds of possible futures. The data below holds the decision's model as they have it set now, what it says, the last things said, and what they just wrote to you.

${SHAPE}

Do what they ask, and answer with JSON and nothing else, as one of these:
- They name something that could happen: { "say": "...", "surprise": { "label": "...", "effects": [...] } }
- They correct or add to the model (a number they know, a doubt that is missing, another way to go, another goal, a longer time): { "say": "...", "model": { ...the whole model, with the change... } }. Leave everything they did not mention as it is, ids included.
- They ask something: { "say": "..." }, answered from the model and what it says. When you compare odds, use only odds given in the data: never make one up.
"say" is one to three short sentences in plain words, in their language, telling them what you did or the answer. They can drag the doubts, and click the numbers under the way to go to change its settings. Do not state new odds in it: the tool works them out and shows them.
Do not use any tools and do not ask anything back.`;

export interface Asked { cancel(): void; done: Promise<Answer> }
export type Answer = { ok: true; model?: Model; surprise?: Surprise; say: string } | { ok: false; reason: string; cancelled?: boolean };

/** The JSON object in an answer, whatever the agent wrote around it. */
export function jsonIn(answer: string): unknown {
  const a = answer.indexOf("{"), b = answer.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("There is no JSON in the answer.");
  try { return JSON.parse(answer.slice(a, b + 1)); } catch (e) { throw new Error(`The JSON cannot be read: ${(e as Error).message}`); }
}

/** Finishes a request with the language to write in, since an agent may lean to the one it knows its person by. */
function inLanguage(prompt: string, data: string, language: string | undefined): { prompt: string; data: string } {
  const own = "Your settings, your instructions and the person's name say nothing about the language to write in.";
  return language ? { prompt: `${prompt}\n\n${own} Write every text in the JSON in ${language}. Keep its keys and ids in English.`, data: `${data}\n\nLanguage of the answer: ${language}` }
    : { prompt: `${prompt}\n\n${own} Write every text in the JSON in the language of what they wrote. Keep its keys and ids in English.`, data };
}
const inRight = (texts: (string | undefined)[], language: string | undefined): void => {
  if (strays(texts.filter(Boolean).join(" "), language)) throw new Error(`The texts are in the wrong language. Write them in ${language} only.`);
};
/** Has the agent look once more at when things start, where the sums change at some step: it is easy to miss, and it can
 *  double the odds of a way to go that starts later. Once only, since it may have been right. */
function inTime(): (m: Model) => void {
  let asked = false;
  return (m) => {
    if (asked || !rampUnsaid([...(m.parts ?? []).map((p) => p.formula), m.outcome.formula])) return;
    asked = true;
    throw new Error("Something in the sums changes at a step (a comparison with t), but a ramp(n) counts from step 1. Go through every way to go, before and after that step. Does each formula that should change there change there? Someone who still has a job, say, has only a part of their time for other work until they leave. And where a build-up starts at that step, write ramp(n, from) and keep what already ran before it apart, for example (t <= keep ? side : side + (1 - side) * ramp(fill, keep)). Where it really does start at step 1, write ramp(n, 0).");
  };
}
const textsOf = (m: Model) => [m.question, m.goal.words, ...m.doubts.flatMap((d) => [d.label, d.why]), ...(m.choices ?? []).map((c) => c.label), ...m.surprises.map((s) => s.label), ...(m.notes ?? [])];

/** The labels an answer still being written has named so far, to show while the person waits. */
export function namedSoFar(answer: string): string[] {
  const at = answer.indexOf('"doubts"');
  if (at < 0) return [];
  const out = [...answer.slice(at).matchAll(/"label"\s*:\s*("(?:[^"\\]|\\.)*")/g)].map((m) => { try { return JSON.parse(m[1]) as string; } catch { return ""; } });
  return [...new Set(out.filter(Boolean))];
}

function ask(prompt: string, data: string, read: (v: unknown) => { model?: Model; surprise?: Surprise; say: string }, onText: (soFar: string) => void): Asked {
  let taskId: string | null = null, cancelled = false;
  const turn = (start: (onEvent: (e: { type: string; text?: string; message?: number; outcome?: string; reason?: string }) => void) => Promise<{ ok: true; taskId: string } | { ok: false; reason: string }>) =>
    new Promise<{ ok: true; text: string } | { ok: false; reason: string }>((resolve) => {
      let text = "", message = -1;
      start((e) => {
        if (e.type === "text") {
          // Only the highest-numbered message is the answer; what came before is the agent on its way.
          const n = e.message ?? 0;
          if (n > message) { message = n; text = ""; }
          if (n === message) text += e.text ?? "";
          onText(text);
        } else if (e.type === "done") resolve(e.outcome === "completed" ? { ok: true, text } : { ok: false, reason: e.reason ?? "Your agent stopped before it finished. Try again." });
      }).then((s) => {
        if (!s.ok) return resolve({ ok: false, reason: s.reason });
        taskId = s.taskId;
        if (cancelled) void window.lobby.agent.cancel(s.taskId);
      }, (e) => resolve({ ok: false, reason: e instanceof Error ? e.message : String(e) }));
    });
  const work = async (): Promise<Answer> => {
    let got = await turn((on) => window.lobby.agent.run({ prompt, data, keep: true }, on));
    for (let again = 0; ; again++) {
      if (cancelled) return { ok: false, reason: "Stopped.", cancelled: true };
      if (!got.ok) return got;
      try { return { ok: true, ...read(jsonIn(got.text)) }; } catch (e) {
        if (again === 2 || !taskId) return { ok: false, reason: `Your agent's answer could not be used. ${(e as Error).message} Try again, or say it another way.` };
        const why = (e as Error).message, id = taskId;
        got = await turn((on) => window.lobby.agent.followUp(id, { prompt: "What-if lab could not use that answer; the data says why. Answer again with the whole corrected JSON and nothing else.", data: why }, on));
      }
    }
  };
  const done = work().finally(() => { if (taskId) void window.lobby.agent.end(taskId).catch(() => undefined); });
  return { done, cancel: () => { cancelled = true; if (taskId) void window.lobby.agent.cancel(taskId); } };
}

export function askForModel(words: string, onText: (soFar: string) => void): Asked {
  const language = languageFor(words, ""), timed = inTime(), a = inLanguage(CREATE, `The decision, in their words:\n${words}`, language);
  return ask(a.prompt, a.data, (v) => {
    const model = readModel((v as { model?: unknown })?.model ?? v);
    inRight(textsOf(model), language);
    timed(model);
    return { model, say: "" };
  }, onText);
}

export function askAbout(d: Decision, words: string, onText: (soFar: string) => void): Asked {
  const model = bake(d.model, d.now), { surprises, choices, ...says } = results(d);
  const data = [
    `The model:\n${JSON.stringify(model)}`,
    `What it says now:\n${JSON.stringify({ ...says, choices, surprises_thrown_in: surprises.filter((s) => s.thrown_in).map((s) => s.label) })}`,
    ...(d.talk.length ? [`The last things said:\n${d.talk.slice(-6).map((l) => `${l.who === "you" ? "They" : "You"}: ${l.text}`).join("\n")}`] : []),
    `What they just wrote:\n${words}`,
  ].join("\n\n");
  // What it first said to the person stays, since an answer sent back for its sums comes with words about the correction.
  let first = "";
  const language = languageFor(words, d.model.question), timed = inTime(), a = inLanguage(CHANGE, data, language);
  return ask(a.prompt, a.data, (v) => {
    const r = v as { say?: unknown; model?: unknown; surprise?: unknown };
    let say = typeof r?.say === "string" ? r.say.trim().slice(0, 900) : "";
    inRight([say], language);
    say = first ||= say;
    if (r?.model) {
      const changed = readModel(r.model);
      // (only what this answer wrote: a formula that was there before is not its doing)
      if (JSON.stringify([changed.parts, changed.outcome]) !== JSON.stringify([model.parts, model.outcome])) timed(changed);
      return { model: changed, say };
    }
    if (r?.surprise) return { surprise: readSurprise(r.surprise, model), say };
    if (!say) throw new Error('The answer needs "say", and "surprise" or "model" when something changes.');
    return { say };
  }, onText);
}
