// What the page and the widget both draw from: the computers of Lobby's status as squares, and what to say about them.

export type Ready = Extract<DeskStatus, { state: "ready" }>;
export interface At { x: number; y: number }
// One computer as it is drawn. id "here" is this one; "main" is the one this computer follows.
export interface Screen { id: string; name: string; os: DeskOs; at: At; here: boolean; mouse: boolean; lit: boolean; say: string; tone: "good" | "wait" | "away" }

export const OS: Record<DeskOs, string> = { mac: "Mac", windows: "Windows", linux: "Linux" };
export const REACH = 8;
export const SIDES: readonly At[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
export const same = (a: At, b: At) => a.x === b.x && a.y === b.y;
export const touch = (a: At, b: At) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;

// The computers the pointer can get to from this one: a chain of touching squares, each ready to be moved.
export function reached(computers: readonly DeskComputer[]): Set<string> {
  const got = new Set<string>(), queue: At[] = [{ x: 0, y: 0 }];
  for (let at = queue.pop(); at; at = queue.pop()) {
    for (const c of computers) if (c.able && !got.has(c.id) && touch(at, c.at)) { got.add(c.id); queue.push(c.at); }
  }
  return got;
}

export function screens(s: Ready): Screen[] {
  if (s.main) {
    const { main } = s, live = s.on && main.connected;
    return [
      { id: "main", name: main.name, os: main.os, at: { x: 0, y: 0 }, here: false, mouse: live && !main.moving, lit: live, say: !s.on ? "Sharing is off" : live ? (main.moving ? "Lending its mouse" : "Has the mouse") : "Looking for it", tone: live ? "good" : "away" },
      { id: "here", name: s.here.name, os: s.here.os, at: { x: 1, y: 0 }, here: true, mouse: live && main.moving, lit: live && !s.needsAccess, say: s.on && s.needsAccess ? "Needs your permission" : "This computer", tone: s.on && s.needsAccess ? "wait" : "good" },
    ];
  }
  const got = reached(s.computers), away = s.computers.some((c) => c.active);
  return [
    { id: "here", name: s.here.name, os: s.here.os, at: { x: 0, y: 0 }, here: true, mouse: !away, lit: true, say: s.on && s.needsAccess ? "Needs your permission" : "This computer", tone: s.on && s.needsAccess ? "wait" : "good" },
    ...s.computers.map((c): Screen => {
      const lit = s.on && !s.needsAccess && got.has(c.id);
      return { id: c.id, name: c.name, os: c.os, at: c.at, here: false, mouse: c.active, lit, tone: lit ? "good" : c.connected ? "wait" : "away",
        say: !s.on ? "Sharing is off" : !c.connected ? "Not reachable now" : !c.able ? "Needs permission there" : !got.has(c.id) ? "Not next to a screen" : c.active ? "Has the mouse" : "Ready" };
    }),
  ];
}

const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
export function sentence(s: Ready): string {
  if (s.main) {
    if (!s.on) return `Not following ${s.main.name} for now.`;
    if (!s.main.connected) return `Looking for ${s.main.name} on this network.`;
    return s.main.moving ? `${s.main.name}'s mouse and keyboard are on this computer.` : `Follows ${s.main.name}'s mouse and keyboard.`;
  }
  if (s.computers.length === 0) return "One mouse and keyboard for all your computers.";
  if (!s.on) return "Sharing is off. Each computer uses its own mouse.";
  if (s.needsAccess) return "Sharing starts once you allow it.";
  const now = s.computers.find((c) => c.active);
  if (now) return `Your mouse and keyboard are on ${now.name}.`;
  const got = reached(s.computers), names = s.computers.filter((c) => got.has(c.id)).map((c) => c.name);
  return names.length > 0 ? `Push the pointer off the edge to reach ${list(names)}.` : `Waiting for ${list(s.computers.map((c) => c.name))}.`;
}
