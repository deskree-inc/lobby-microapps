// What the note taker says the moment a question asked aloud is taken, on the host's Mac, before the agent has
// written a word: the agent takes two to three seconds to start, which is too long to say nothing. It is chosen
// here, from the kind of question and what the meeting holds, so it is said in about a third of a second.
// It never answers and never claims anything: it only shows the question was understood.

export type AckContext = {
  people: string[];       // the names of everyone here
  asker: string;          // who asked
  said: number;           // lines written down, updates shared and tasks raised: 0 means the meeting holds nothing yet
  last: string;           // the acknowledgement said last time, so it is not said twice running
};

type Kind = { test: RegExp; says: (c: AckContext, q: string) => string[] };

const pick = (options: string[], last: string) => {
  const fresh = options.filter((o) => o !== last);
  const from = fresh.length ? fresh : options;
  return from[Math.floor(Math.random() * from.length)] ?? '';
};

// A short, clean name for what the question is about ("the payments migration"), or '' when there is none.
function topicOf(q: string): string {
  const m = /\b(?:status|update|progress|news)\s+(?:of|on|for|with)\s+(.+)$/.exec(q)
    ?? /\bhow(?:'s| is| are)\s+(.+?)\s+(?:going|coming along|looking|doing)$/.exec(q)
    ?? /\bwhat about\s+(.+)$/.exec(q)
    ?? /\bwhere (?:are we|do we stand|is it|are things)\s+(?:with|on)\s+(.+)$/.exec(q);
  if (!m) return '';
  const t = m[1]!.replace(/\b(?:right now|today|so far|at the moment|now|please)\b/g, '').replace(/\s+/g, ' ').trim();
  const words = t.split(' ');
  if (!t || words.length > 4 || /\b(?:it|that|this|them|things|everything|stuff)\b/.test(t)) return '';
  return /^(?:the|our|my|your|their)\b/.test(t) ? t : `the ${t}`;
}

const KINDS: Kind[] = [
  // "Want the detail?" answered: more of the last answer.
  { test: /^(?:yes|yeah|yep|sure|please|go on|go ahead|say more|tell me more|more detail|the detail|expand|elaborate|keep going)\b/,
    says: () => ['Sure, here’s more.', 'Okay, the longer version.', 'Right, a bit more detail.'] },
  { test: /\b(?:summar|recap|catch me up|what did i miss|where are we|tl ?dr|minutes|notes so far)/,
    says: (c) => c.said ? ['Pulling the recap together.', 'Let me gather where we’ve landed.', 'Rounding up what we’ve covered.'] : ['Let me see what we’ve got so far.', 'Checking what’s been covered.'] },
  { test: /\b(?:block|stuck|in the way|holding (?:us|things|it) up|risk|at risk|problem|issue|concern)/,
    says: (c) => c.said ? ['Looking at what’s in the way.', 'Checking the blockers.', 'Let me pull up what’s stuck.'] : ['Let me check for blockers.', 'Checking what’s been raised.'] },
  { test: /\b(?:decid|decision|agree|settled|conclu|land(?:ed)? on)/,
    says: () => ['Going back over what we decided.', 'Checking the decisions.', 'Let me find where we landed.'] },
  { test: /\b(?:next step|action item|to ?do|follow[ -]?up|who(?:'s| is) (?:doing|on|taking|owning|handling)|owner|assigned|who takes)/,
    says: () => ['Lining up who’s doing what.', 'Checking the next steps.', 'Let me sort out the owners.'] },
  { test: /\bshould (?:we|i)\b|\bwhich (?:one|is better)\b|\bbetter\b|\brecommend|\bwhat do you think\b|\byour (?:take|view|opinion)\b/,
    says: () => ['Let me weigh that up.', 'Good one to think about.', 'Hmm, let me consider that.'] },
  { test: /\b(?:joke|fun fact|cheer us up|something funny)\b/,
    says: () => ['Ha, give me a second.', 'Okay, one coming up.', 'Oh, the pressure. One sec.'] },
  { test: /\b(?:when|deadline|due|eta|timeline|by (?:monday|tuesday|wednesday|thursday|friday|tomorrow|end of)|ship|release|launch)\b/,
    says: () => ['Checking the timing.', 'Let me look at the dates.', 'Looking at the timeline.'] },
  { test: /\bhow (?:many|much|long)\b|\bnumber of\b|\bcount\b/,
    says: () => ['Counting that up.', 'Let me tally that.', 'Quick count.'] },
  { test: /^(?:why|how come)\b|^how (?:does|do|did|would|could|should)\b|\bexplain\b|\bwhat(?:'s| is) the reason\b/,
    says: () => ['Good question, let me think it through.', 'Let me think about that.', 'Worth unpacking, one moment.'] },
];

/** The words said at once for this question, or '' for none. */
export function ackFor(question: string, c: AckContext): string {
  const q = question.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()
    // "Hey Lobby, ..." and "note taker, ...": the name is not part of the question.
    .replace(/^(?:hey|hi|ok|okay)\s+\w+\s+/, '').replace(/^note ?taker\s+/, '');
  if (!q) return '';
  // About someone here, by name (not the one asking): their update.
  const named = c.people.find((p) => p && p !== c.asker && new RegExp(`\\b${p.split(/\s+/)[0]!.toLowerCase().replace(/[^a-z0-9']/g, '')}\\b`).test(q));
  for (const k of KINDS) if (k.test.test(q)) return pick(k.says(c, q), c.last);
  if (named) {
    const first = named.split(/\s+/)[0]!;
    return pick([`Checking ${first}’s update.`, `Let me look at what ${first} shared.`, `Pulling up ${first}’s part.`], c.last);
  }
  const topic = topicOf(q);
  if (topic) return pick([`Checking on ${topic}.`, `Let me look at ${topic}.`, `Pulling up ${topic}.`], c.last);
  if (/^(?:is|are|was|were|did|do|does|has|have|had|can|could|will|would)\b/.test(q)) return pick(['Let me check.', 'Quick check.', 'One sec, checking.'], c.last);
  return pick(['Let me take a look.', 'One moment.', 'Let me see.'], c.last);
}
