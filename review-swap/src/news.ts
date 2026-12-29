// What changed in the room that the person should hear about when they are not looking. Pure, so the tests read it.
import type { Room, Swap } from "./protocol";

const nameOf = (room: Room, p: number) => room.people.find((x) => x.p === p)?.name ?? "Someone";
export const size = (n: number | null) => (n === null ? "" : `${n.toLocaleString("en-US")} ${n === 1 ? "line" : "lines"}`);

export function news(before: Room | undefined, now: Room, you: number): { title: string; body: string } | undefined {
  if (!before) return undefined;
  for (const s of now.swaps) {
    const at = s.sides.findIndex((x) => x.p === you);
    if (at < 0) continue;
    const mine = s.sides[at]!, other = s.sides[1 - at]!, was: Swap | undefined = before.swaps.find((x) => x.id === s.id), who = nameOf(now, other.p);
    if (!was && s.state === "asked" && !s.yes.includes(you)) return { title: `Swap reviews with ${who}?`.slice(0, 80), body: `Theirs: ${other.pr.title}${size(other.pr.lines) && `, ${size(other.pr.lines)}`}. Yours: ${mine.pr.title}${size(mine.pr.lines) && `, ${size(mine.pr.lines)}`}.`.slice(0, 240) };
    if (was?.state === "asked" && s.state === "on" && was.yes.includes(you)) return { title: `${who} said yes`.slice(0, 80), body: `Review now: ${other.pr.title}`.slice(0, 240) };
    if (was && s.done.includes(other.p) && !was.done.includes(other.p)) return { title: `${who} reviewed yours`.slice(0, 80), body: mine.pr.title.slice(0, 240) };
  }
  return undefined;
}
