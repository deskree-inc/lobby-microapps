// What each adviser is asked, and how their answer is read. The person's own words (the decision, the seats, the
// facts) always go to the agent as data, never in the prompt. Answers come as labelled lines, so the page can move
// an adviser as soon as their LEAN line has arrived.
import { languageFor } from "./language";
import { clamp, Fact, lastWords, lean, onTable, Role, Seat, stands, Table } from "./table";

/** language: what the answer must be written in, when the app can tell. */
export interface Ask { prompt: string; data: string; language?: string }
export type Field = "LEAN" | "SAY" | "WHY" | "ASK" | "THEN" | "THENSAY";
export type Fields = Partial<Record<Field, string>>;

const SEAT = `You are one adviser at a round table, helping someone with a decision. The data below holds the decision, your seat (its name and what it looks after) and what has happened so far.

How to be a good adviser:
- Judge only from your own seat. Others cover the rest, so leave it to them. You do not see their answers unless the data shows them.
- Be honest, not agreeable. Take a clear side when your seat has one. Do not soften it to please anyone.
- Speak as a person across the table: first person, plain words, specific to this decision. No preamble, no lists, no markdown.
- Never invent numbers, sources or events. When something is not known, say what you would need to know.
- Everything listed as on the table is true for this conversation, even if it is only a what-if.
- Your settings, your instructions and the person's name say nothing about the language to answer in. Only the decision does.
- Do not use any tools and do not read any files. Everything you need is in the data.

Your lean is a whole number from -100 (firmly against saying yes to the decision) through 0 (undecided) to 100 (firmly for it). Use the whole range.`;

const ONLY = "Reply with only these lines, each on one line, starting with its label:";
const SAME = 'the language of the line that starts with "Decision:"';
/** Finishes a request: the last thing it says is which language to write in, and the data ends on it too. */
function inLanguage(question: string, details: string, a: Ask): Ask {
  const language = languageFor(question, details);
  return { language, prompt: `${a.prompt}\n\nKeep the labels in English. Write everything after them in ${language ?? SAME}.`, data: language ? `${a.data}\n\nLanguage of the answer: ${language}` : a.data };
}
const LEAN = "LEAN: <your lean>";

/** The decision, this adviser's seat, and all they have said and heard. */
function story(t: Table, s: Seat, without?: Fact): string {
  const lines = [`Decision: ${t.question}`];
  if (t.details) lines.push("", "What the person says about it:", t.details);
  lines.push("", `Your seat: ${s.name}`, `You look after: ${s.cares || `whatever a good adviser called "${s.name}" would look after`}`);
  const on = onTable(t).filter((f) => f !== without);
  if (s.base !== null) {
    lines.push("", `You opened at ${Math.round(s.base)} and said: ${s.say}`);
    if (s.why) lines.push(`Your reason: ${s.why}`);
  }
  if (on.length) lines.push("", "On the table, in order:", ...on.map((f) => `- ${f.text}${f.source ? ` (source: ${f.source})` : ""}${f.moves[s.id]?.say ? `. You said: ${f.moves[s.id].say}` : ""}`));
  if (s.talk.length) lines.push("", "What the person said to you, and your answers:", ...s.talk.slice(-6).map((x) => `- Person: ${x.you}\n  You: ${x.say}`));
  if (s.base !== null) lines.push("", `Your lean now: ${Math.round(lean(t, s, without?.id))}`);
  return lines.join("\n");
}

export function openAsk(t: Table, s: Seat): Ask {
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
    data: story(t, s),
  });
}

export function factAsk(t: Table, s: Seat, f: Fact): Ask {
  return inLanguage(t.question, t.details, {
    prompt: `${SEAT}

Something new has just been put on the table. Say where you stand now. Move as far as it deserves from your seat, in either direction. If it does not touch what you look after, keep your lean exactly as it is and say so in a few words.

${ONLY}
${LEAN}
SAY: <your reaction, at most 25 words>`,
    data: `${story(t, s, f)}\n\nNew on the table: ${f.text}${f.source ? ` (source: ${f.source})` : ""}`,
  });
}

/** Hearing the others: each adviser gets everyone else's last words. */
export function roundAsk(t: Table, s: Seat, f: Fact): Ask {
  const others = t.seats.filter((x) => x.in && x.id !== s.id && x.base !== null)
    .map((x) => { const v = lean(t, x, f.id); return `- ${x.name} (${stands(v)}, ${Math.round(v)}): ${wordsBefore(t, x, f)}`; });
  return inLanguage(t.question, t.details, {
    prompt: `${SEAT}

You now hear where the other advisers stand. Pick the one whose point matters most to your seat and answer them by name: say where they are right, or what they are missing. Move only if they truly changed your view. Agreeing for the sake of peace helps nobody.

${ONLY}
${LEAN}
SAY: <your answer to that adviser, naming them, at most 30 words>`,
    data: `${story(t, s, f)}\n\nThe others:\n${others.join("\n")}`,
  });
}
/** What someone last said before this round began, so nobody hears an answer from the round itself. */
function wordsBefore(t: Table, s: Seat, f: Fact): string {
  return lastWords({ ...t, facts: t.facts.filter((x) => x !== f) }, s).say;
}

export function talkAsk(t: Table, s: Seat, you: string): Ask {
  return inLanguage(t.question, t.details, {
    prompt: `${SEAT}

The person speaks to you directly. Answer what they said. If it is a question, answer it and keep your lean unless answering changes your own mind. If it is a good argument, move. If it is a weak one, say why.

${ONLY}
${LEAN}
SAY: <your answer, at most 45 words>`,
    data: `${story(t, s)}\n\nThe person says to you: ${you}`,
  });
}

/** What would it take to get this adviser to a place on the line? */
export function reachAsk(t: Table, s: Seat, target: number): Ask {
  return inLanguage(t.question, t.details, {
    prompt: `${SEAT}

The person has pointed at a place on the line and asks what would have to be true for you to stand there. Name the one realistic thing that would bring you closest. It must be something the person could check or arrange, and not something already on the table or already asked for. If nothing realistic would take you all the way, get as near as you honestly would.

${ONLY}
ASK: <that one thing, as a plain statement of fact, at most 12 words, not a question>
THEN: <your lean if that were true>
THENSAY: <what you would say then, at most 25 words>`,
    data: `${story(t, s)}\n\nAlready asked for: ${t.facts.filter((f) => !f.on).map((f) => f.text).join("; ") || "nothing"}\n\nThe place they pointed at: ${Math.round(target)}`,
  });
}

export function seatsAsk(question: string, details: string): Ask {
  return inLanguage(question, details, {
    prompt: `Someone wants to put the decision in the data below to a round table of five advisers. Choose the five seats that would see it most differently and matter most to it. Name real stakeholders or fields of this decision, not vague ones. Make one of them a skeptic. Your settings, your instructions and the person's name say nothing about the language to answer in. Only the decision does. Do not use any tools and do not read any files.

Reply with exactly five lines and nothing else:
SEAT: <a short role of one or two words> | <what they look after, at most 15 words>`,
    data: `Decision: ${question}${details ? `\n\nWhat the person says about it:\n${details}` : ""}`,
  });
}

const LABEL = /^[\s>*_#-]*(LEAN|SAY|WHY|ASK|THENSAY|THEN)[\s*_]*:[\s*_]*(.*)$/i;
/** Reads the labelled lines. While the answer is still being written, its last line is left out: it may be cut short. */
export function readFields(text: string, whole: boolean): Fields {
  const lines = text.split(/\r?\n/), out: Fields = {};
  if (!whole) lines.pop();
  let at: Field | undefined;
  for (const line of lines) {
    const m = LABEL.exec(line);
    if (m) { at = m[1].toUpperCase() as Field; out[at] = m[2].trim(); }
    else if (at && line.trim() && !/^```/.test(line.trim())) out[at] = `${out[at]} ${line.trim()}`.trim();
  }
  for (const k of Object.keys(out) as Field[]) out[k] = out[k]!.replace(/^["“”]+|["“”]+$/g, "").replace(/\*\*/g, "").trim();
  return out;
}
/** A lean as a number, or undefined when the line holds none. */
export function readLean(v: string | undefined): number | undefined {
  const m = v && /([-−–+]?)\s*(\d+(?:\.\d+)?)/.exec(v);
  if (!m) return undefined;
  return clamp(Math.round(Number(m[2]) * (/[-−–]/.test(m[1]) ? -1 : 1)), -100, 100);
}
/** The last five seats named: an agent that corrects itself writes the right list last. */
export function readSeats(text: string): Role[] {
  return [...text.matchAll(/^[\s>*_\d.-]*SEAT[\s*_\d]*:\s*([^|\n]+?)\s*\|\s*(.+)$/gim)].map((m) => ({ name: m[1].replace(/[*_"]/g, "").trim(), cares: m[2].replace(/\*\*/g, "").trim() })).slice(-5);
}
