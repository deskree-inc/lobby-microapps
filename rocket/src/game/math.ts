// The few small sums the game, its drawing and its sound all use.
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
// (eased from 0 at a to 1 at b: slow to start and slow to finish)
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
