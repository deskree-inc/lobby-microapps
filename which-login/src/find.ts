// Finds the accounts that fit what the person typed, as they type, by the words in what is known of each.
import type { Account } from "./accounts";

const SKIP = new Set("a an the of on in at to for with and or but who whose that which lots lot many some is are has have had be been its it one user users account accounts person someone somebody i want need test testing login log sign as from by their there my me can".split(" "));
const NUMBERS: Record<string, string> = { zero: "0", no: "0", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", none: "0" };
// Words that mean the same in this place; anything finer is for the agent.
const SAME: string[][] = [["expired", "ended", "over", "lapsed"], ["company", "organisation", "organization", "org", "workspace", "team"], ["admin", "administrator"], ["empty", "blank", "new", "fresh"], ["free", "unpaid"], ["paid", "paying", "subscribed", "pro"], ["declined", "failed", "refused"], ["readonly", "viewer"], ["banned", "blocked", "suspended", "disabled"], ["2fa", "mfa", "two-factor"]];
const stem = (w: string) => { const s = w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("s") && !/ss$|us$/.test(w) ? w.slice(0, -1) : w; return NUMBERS[s] ?? s; };
export const tokens = (s: string) => s.toLowerCase().replace(/two[- ]factor/g, "2fa").replace(/read[- ]only/g, "readonly").replace(/(\d),(?=\d{3})/g, "$1").split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem);
const NOT = /\b(no|not|never|none|nothing|without|cannot)\b|n['’]t\b/i;
const group = (w: string) => SAME.find((g) => g.includes(w)) ?? [w];

export type Fit = { account: Account; score: number; all: boolean; hit: Set<string>; lacks: string[] };
/** The accounts in order of fit. `all`: every word the person typed is in it. `hit`: the facts that matched. */
export function rank(query: string, list: readonly Account[], notes: Record<string, string> = {}): Fit[] {
  const wanted = [...new Set(tokens(query).filter((w) => !SKIP.has(w)))];
  return list.map((account, i) => {
    const facts = account.facts.map((f) => ({ f, w: tokens(f), not: NOT.test(f) && !NOT.test(query) }));
    const more = [[account.role, 3], [account.where, 2], [account.about, 1.5], [notes[account.key], 3], [account.name, 2], [account.login, 2]].map(([t, n]) => ({ w: tokens(String(t ?? "")), n: n as number }));
    const hit = new Set<string>(), lacks: string[] = [];
    let score = 0;
    for (const w of wanted) {
      const any = group(w), has = (words: string[]) => words.some((x) => any.includes(x) || (w.length > 2 && x.startsWith(w)));
      let best = 0, against = 0;
      // A number belongs to the word after it: "2 companies" is not met by "2 drafts".
      const at = wanted.indexOf(w), next = /^\d+$/.test(w) ? wanted[at + 1] : undefined, count = /^\d+$/.test(wanted[at - 1] ?? "") ? wanted[at - 1]! : undefined;
      for (const { f, w: words, not } of facts) if (has(words) && (!next || words.some((x) => group(next).includes(x))) && (!count || words.includes(count) || !words.some((x) => /^\d+$/.test(x)))) { if (not) against = 1; else { hit.add(f); best = 4; } }
      for (const m of more) if (has(m.w)) best = Math.max(best, m.n);
      // "No admin access" is no answer to "admin", though it is nearer than nothing.
      if (best) score += best; else { score += against; lacks.push(w); }
    }
    return { account, score, all: wanted.length > 0 && !lacks.length, hit, lacks, i };
  }).sort((a, b) => Number(b.all) - Number(a.all) || b.score - a.score || Number(!!b.account.mine) - Number(!!a.account.mine) || a.i - b.i);
}
