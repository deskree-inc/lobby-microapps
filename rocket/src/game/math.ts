// Small numeric helpers shared by the game, drawing and sound.
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
// Smoothstep: eases from 0 at a to 1 at b.
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
