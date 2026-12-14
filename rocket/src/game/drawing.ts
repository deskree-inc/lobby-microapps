import booster from './booster-outline.svg';
import capsule from './capsule-outline.svg';
import apollo from './apollo-outline.svg';
import mercury from './mercury-outline.svg';
import bedstead from './bedstead-outline.svg';
import luna from './luna-outline.svg';
import surveyor from './surveyor-outline.svg';

// The seven flyable craft, parsed from their outline SVGs. Each path keeps its own colour and opacity and is assigned
// to a part by its vertical centre against the part cuts, listed top down.
//
// Capsule (centre line x 160, feet at y 562): nose, capsule, then the tank and engine, kept only for the legs the
// capsule stands on. Booster (centre line x 512.5, feet at y 1480): top (cap, collar and fins), tank, engine skirt.
// Its legs and engine bell move, so paint.ts draws them.

export type Shape = { d: string; fill?: string; stroke?: string; opacity: number };
export type Drawing = { shapes: Shape[][]; cx: number; feet: number; scale: number };   // scale: metres per drawing unit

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
// Apollo LM (centre line x 110, feet at y 222): ascent stage, then descent stage and engine. Mercury, same frame:
// nose, then cone, heat shield and retro pack. Neither drawing has legs; the game draws them from the *_LEG values.
export const APOLLO: Drawing = { shapes: partsOf(apollo, [0, 120]), cx: 110, feet: 222, scale: (34 / (90 / 44)) / 190 };   // 34 px tall
export const MERCURY: Drawing = { shapes: partsOf(mercury, [0, 92]), cx: 110, feet: 222, scale: (40 / (90 / 44)) / 180 };  // 40 px tall
// Each craft's left leg in drawing units: hinge, foot, and where the brace meets the body.
export const APOLLO_LEG = { hinge: [54, 126] as [number, number], foot: [17, 222] as [number, number], strut: [50, 162] as [number, number] };
export const MERCURY_LEG = { hinge: [72, 178] as [number, number], foot: [54, 222] as [number, number], strut: [72, 178] as [number, number], knee: [48, 198] as [number, number] };   // knee bent outward, no brace
// The Flying Bedstead, Luna 16 and Surveyor share Apollo's frame; none has its legs drawn.
export const BEDSTEAD: Drawing = { shapes: partsOf(bedstead, [0]), cx: 110, feet: 222, scale: (40 / (90 / 44)) / 166 };
export const LUNA: Drawing = { shapes: partsOf(luna, [0, 150]), cx: 110, feet: 222, scale: (46 / (90 / 44)) / 165 };
export const SURVEYOR: Drawing = { shapes: partsOf(surveyor, [0, 112]), cx: 110, feet: 222, scale: (40 / (90 / 44)) / 170 };
export const BEDSTEAD_LEG = { hinge: [60, 150] as [number, number], foot: [30, 222] as [number, number], strut: [60, 150] as [number, number] };
export const LUNA_LEG = { hinge: [60, 152] as [number, number], foot: [28, 222] as [number, number], strut: [60, 178] as [number, number] };
export const SURVEYOR_LEG = { hinge: [66, 114] as [number, number], foot: [26, 222] as [number, number], strut: [72, 162] as [number, number] };
export const BOOSTER: Drawing = { shapes: partsOf(booster, [0, 290, 1345]), cx: 512.5, feet: 1480, scale: 44 / 1412 };   // 44 m tall

// Booster legs in drawing units. Each hinges at the skirt 84 from the centre line, outside the body's side at 65.5.
// Deployed, the foot (underside of its pad) sits 221 out and 124 below the hinge, on the ground line; a strut runs to it
// from higher up the tank. Folded, a leg points straight up. root and tip are half-widths: 56 wide at the hinge, 14 at the foot.
export const BOOSTER_LEG = { hinge: [84, 1356] as [number, number], out: 221, down: 124, strut: [66, 1205] as [number, number], root: 28, tip: 7 };
