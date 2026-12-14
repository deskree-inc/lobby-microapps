// Tuning for the gas around the rocket: tank boil-off on the pad and in the climb, vents in vacuum,
// the vapour cone near peak speed, and re-entry heating. paint.ts reads these every frame.

export type GasNum =
  | 'padMuch' | 'padLasts' | 'padFalls'
  | 'climbMuch' | 'climbLasts' | 'climbFalls' | 'climbClings'
  | 'spaceSpeed' | 'spaceMuch' | 'spaceSpread' | 'spaceLasts'
  | 'coneMuch' | 'coneSize' | 'coneAt'
  | 'entryHeat' | 'entryThick' | 'entryStreak' | 'entryWild' | 'entryRush' | 'entryWide' | 'entrySparks';

const WRITTEN: Record<GasNum, number> = {
  // On the pad and after landing: amount, how long it hangs, how fast it falls.
  padMuch: 0, padLasts: 1, padFalls: 1,
  // Climbing: amount, trail length, fall rate, and how much nearby air is dragged up with the rocket.
  climbMuch: 0, climbLasts: 0.3, climbFalls: 1.5, climbClings: 0.25,
  // Vents in vacuum: speed multiplier, amount, spread, lifetime in seconds.
  spaceSpeed: 3.2, spaceMuch: 0.7, spaceSpread: 1.6, spaceLasts: 0.7,
  // Vapour cone: amount, size, and start offset from the nose as a share of body length (negative is ahead of it).
  coneMuch: 0.15, coneSize: 1, coneAt: -0.025,
  // Re-entry: heat, thickness on the shield, streak lifetime in seconds, turbulence, blow-back speed (0 matches ground
  // speed, 1 matches the capsule's drawn scale), width past the shoulders, spark count.
  entryHeat: 0.15, entryThick: 0.4, entryStreak: 0.2, entryWild: 10.9, entryRush: 1, entryWide: 1.4, entrySparks: 1.8,
};
export const GAS: Record<GasNum, number> = { ...WRITTEN };
