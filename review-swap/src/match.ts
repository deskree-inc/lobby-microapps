// Which two people to put together: both free, each able to review the other's change, and the two about as big.
import { keyOf, type Pr, type Side } from "./protocol";

export type Seat = { p: number; prs: Pr[]; can: ReadonlySet<string> };
export const MOST_APART = 4;

/** How many times bigger one change is than the other. Small ones are all alike; an unknown size counts as fair. */
export const apart = (a: Pr, b: Pr) => (a.lines === null || b.lines === null ? 1.5 : (Math.max(a.lines, b.lines) + 20) / (Math.min(a.lines, b.lines) + 20));
/** The same two changes, whoever is named first. */
export const pairKey = (a: Side, b: Side) => [`${a.p}:${keyOf(a.pr)}`, `${b.p}:${keyOf(b.pr)}`].sort().join("|");

/** The fairest swaps among these people, each person and each change in at most one. */
export function pairs(seats: readonly Seat[], refused: ReadonlySet<string>): [Side, Side][] {
  const all: { pair: [Side, Side]; cost: number }[] = [];
  for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) {
    const a = seats[i]!, b = seats[j]!;
    a.prs.forEach((x, m) => b.prs.forEach((y, n) => {
      if (!b.can.has(x.repo.toLowerCase()) || !a.can.has(y.repo.toLowerCase()) || keyOf(x) === keyOf(y)) return;
      const pair: [Side, Side] = [{ p: a.p, pr: x }, { p: b.p, pr: y }], far = apart(x, y);
      // (a little for the order people put them in, so the first one goes first when two are as fair)
      if (far <= MOST_APART && !refused.has(pairKey(...pair))) all.push({ pair, cost: far + (m + n) * 0.05 });
    }));
  }
  all.sort((a, b) => a.cost - b.cost);
  const taken = new Set<number>();
  return all.flatMap(({ pair }) => { if (pair.some((s) => taken.has(s.p))) return []; pair.forEach((s) => taken.add(s.p)); return [pair]; });
}
