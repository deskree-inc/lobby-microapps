// The decks and the sums made over a round's votes. host.js and the page both use these, so what the host decides
// and what the page offers always agree.

export type DeckId = 'fibonacci' | 'tshirt' | 'powers';

// "?" is "I can't say" and "☕" is "I need a break": both are votes, neither counts toward the estimate.
export const UNSURE = '?';
export const BREAK = '☕';

export const DECKS: Record<DeckId, { name: string; cards: string[] }> = {
  fibonacci: { name: 'Fibonacci', cards: ['0', '1', '2', '3', '5', '8', '13', '21', UNSURE, BREAK] },
  tshirt: { name: 'T-shirt', cards: ['XS', 'S', 'M', 'L', 'XL', UNSURE, BREAK] },
  powers: { name: 'Powers of 2', cards: ['0', '1', '2', '4', '8', '16', '32', UNSURE, BREAK] },
};

export const isDeck = (v: unknown): v is DeckId => typeof v === 'string' && Object.hasOwn(DECKS, v);
export const isCard = (deck: DeckId, v: unknown): v is string => typeof v === 'string' && DECKS[deck].cards.includes(v);

// The cards that carry a size, in order: every card but "?" and "☕".
export const sized = (deck: DeckId) => DECKS[deck].cards.filter((c) => c !== UNSURE && c !== BREAK);

export type Summary = {
  counted: number;        // votes that carry a size
  low: string | null;     // smallest card voted
  high: string | null;    // largest card voted
  average: number | null; // mean, for a numeric deck
  suggest: string | null; // the card nearest the votes' middle
  consensus: boolean;     // every sized vote is the same card, and there are at least two
  tally: [string, number][]; // each card voted, with how many, in deck order
};

export function summarise(deck: DeckId, votes: string[]): Summary {
  const order = DECKS[deck].cards;
  const tally = order.map((c) => [c, votes.filter((v) => v === c).length] as [string, number]).filter(([, n]) => n > 0);
  const scale = sized(deck);
  const ranks = votes.map((v) => scale.indexOf(v)).filter((i) => i >= 0).sort((a, b) => a - b);
  if (ranks.length === 0) return { counted: 0, low: null, high: null, average: null, suggest: null, consensus: false, tally };
  const numeric = scale.every((c) => /^\d+$/.test(c));
  let average: number | null = null;
  let suggest: string;
  if (numeric) {
    const values = ranks.map((i) => Number(scale[i]));
    average = values.reduce((a, b) => a + b, 0) / values.length;
    // The card nearest the mean; on a tie, the larger, since estimates tend to run low.
    let best = 0;
    scale.forEach((c, i) => { if (Math.abs(Number(c) - average!) <= Math.abs(Number(scale[best]) - average!)) best = i; });
    suggest = scale[best];
  } else {
    // A t-shirt size has no mean: take the middle vote, the larger of the two middles.
    suggest = scale[ranks[Math.floor(ranks.length / 2)]];
  }
  return {
    counted: ranks.length,
    low: scale[ranks[0]],
    high: scale[ranks[ranks.length - 1]],
    average: average === null ? null : Math.round(average * 10) / 10,
    suggest,
    consensus: ranks.length >= 2 && ranks[0] === ranks[ranks.length - 1],
    tally,
  };
}

// Text from other people is cut to a length and kept as text; control characters and line breaks become spaces.
export function cut(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return [...v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').trim()].slice(0, max).join('').trim();
}

export const STORY_MAX = 140;
export const HISTORY_MAX = 50;
