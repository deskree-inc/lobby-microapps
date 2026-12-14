import booster from './booster-outline.svg';
import capsule from './capsule-outline.svg';
import apollo from './apollo-outline.svg';
import mercury from './mercury-outline.svg';
import bedstead from './bedstead-outline.svg';
import luna from './luna-outline.svg';
import surveyor from './surveyor-outline.svg';

// The seven things you can fly, as drawn. Each shape keeps the drawing's own colour and strength, and is put in a part
// by where it sits (its middle's height against the part's cuts, top down).
//
// The capsule (capsule-outline.svg: Mission Control's lander, its centre line at x 160, its feet on y 562): its nose,
// the capsule, and the tank and engine below it, kept only for their legs, which the capsule stands on made smaller.
// The booster (booster-outline.svg: its centre line at x 512.5, its feet on y 1480): its top (the cap, the collar and
// the fins), its tank, and its engine skirt. Its legs and its engine's bell aren't in the drawing: they move, so the
// game draws them (paint.ts).

export type Shape = { d: string; fill?: string; stroke?: string; opacity: number };
export type Drawing = { shapes: Shape[][]; cx: number; feet: number; scale: number };   // (scale: metres a unit)

function partsOf(svg: string, cuts: number[]): Shape[][] {
  const parts: Shape[][] = cuts.map(() => []);
  for (const [, tag] of svg.matchAll(/<path ([^>]+?)\/>/g)) {
    const at = (k: string) => tag.match(new RegExp(`${k}="([^"]+)"`))?.[1];
    const d = at('d')!, ys = [...d.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
    const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
    const fill = at('fill'), stroke = at('stroke');
    let part = 0;
    cuts.forEach((y, i) => { if (cy >= y) part = i; });
    parts[part].push({ d, fill: fill && fill !== 'none' ? fill : undefined, stroke, opacity: Number(at('opacity') ?? 1) });
  }
  return parts;
}

export const CAPSULE_PART = { nose: 0, capsule: 1, tank: 2, engine: 3 } as const;
export const CAPSULE: Drawing = { shapes: partsOf(capsule, [0, 65, 179, 386]), cx: 160, feet: 562, scale: 0.1 };
// Apollo's lunar module (apollo-outline.svg: its centre line at x 110, its feet on y 222): its ascent stage, then its
// descent stage and engine. Mercury (mercury-outline.svg, the same frame): its nose, then its cone, heat shield and
// retro pack. Neither has legs in its drawing: the game draws them (APOLLO_LEG, MERCURY_LEG).
export const APOLLO: Drawing = { shapes: partsOf(apollo, [0, 120]), cx: 110, feet: 222, scale: (34 / (90 / 44)) / 190 };   // (34 px from its feet to its top)
export const MERCURY: Drawing = { shapes: partsOf(mercury, [0, 92]), cx: 110, feet: 222, scale: (40 / (90 / 44)) / 180 };  // (40 px)
// (a left leg of each, in its drawing's units: where it's hinged, where its foot is, where its brace meets the body)
export const APOLLO_LEG = { hinge: [54, 126] as [number, number], foot: [17, 222] as [number, number], strut: [50, 162] as [number, number] };
export const MERCURY_LEG = { hinge: [72, 178] as [number, number], foot: [54, 222] as [number, number], strut: [72, 178] as [number, number], knee: [48, 198] as [number, number] };   // (its knee bent well out: no brace)
// The Flying Bedstead, Luna 16 and Surveyor (bedstead-, luna- and surveyor-outline.svg, the same frame as Apollo's):
// none has its legs drawn
export const BEDSTEAD: Drawing = { shapes: partsOf(bedstead, [0]), cx: 110, feet: 222, scale: (40 / (90 / 44)) / 166 };
export const LUNA: Drawing = { shapes: partsOf(luna, [0, 150]), cx: 110, feet: 222, scale: (46 / (90 / 44)) / 165 };
export const SURVEYOR: Drawing = { shapes: partsOf(surveyor, [0, 112]), cx: 110, feet: 222, scale: (40 / (90 / 44)) / 170 };
export const BEDSTEAD_LEG = { hinge: [60, 150] as [number, number], foot: [30, 222] as [number, number], strut: [60, 150] as [number, number] };
export const LUNA_LEG = { hinge: [60, 152] as [number, number], foot: [28, 222] as [number, number], strut: [60, 178] as [number, number] };
export const SURVEYOR_LEG = { hinge: [66, 114] as [number, number], foot: [26, 222] as [number, number], strut: [72, 162] as [number, number] };
export const BOOSTER: Drawing = { shapes: partsOf(booster, [0, 290, 1345]), cx: 512.5, feet: 1480, scale: 44 / 1412 };   // (44 m from its feet to its top)

// The booster's legs, in its drawing's units: each hinged at the skirt, 84 out from the centre line (the body's side is
// at 65.5, so a folded leg stands out from it); down, its foot (the underside of its pad) is 221 out and 124 down from
// the hinge, on the line the feet stand on. A strut runs from higher up the tank to the foot. Folded, a leg points
// straight up its side. Each is a panel 56 wide at its hinge, tapering to 14 at its foot.
export const BOOSTER_LEG = { hinge: [84, 1356] as [number, number], out: 221, down: 124, strut: [66, 1205] as [number, number], root: 28, tip: 7 };
