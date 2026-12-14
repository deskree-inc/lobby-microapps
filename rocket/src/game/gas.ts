// What the rocket lets out and raises in the air round it, as numbers: how much fog comes off its tank on the pad
// and climbing, how long that lasts and how hard it falls; how its vents go off where there's no air; the cloud on
// its nose near its fastest; and the air it heats coming in. paint.ts reads them every frame.

export type GasNum =
  | 'padMuch' | 'padLasts' | 'padFalls'
  | 'climbMuch' | 'climbLasts' | 'climbFalls' | 'climbClings'
  | 'spaceSpeed' | 'spaceMuch' | 'spaceSpread' | 'spaceLasts'
  | 'coneMuch' | 'coneSize' | 'coneAt'
  | 'entryHeat' | 'entryThick' | 'entryStreak' | 'entryWild' | 'entryRush' | 'entryWide' | 'entrySparks';

const WRITTEN: Record<GasNum, number> = {
  // on the pad, and once it's down: how much; how long it hangs; how hard it falls
  padMuch: 0, padLasts: 1, padFalls: 1,
  // climbing: how much comes off the tank; how long it trails; how hard it falls; how much the air by its side is dragged up with it
  climbMuch: 0, climbLasts: 0.3, climbFalls: 1.5, climbClings: 0.25,
  // its vents where there's no air: how many times as fast; how much; how wide it fans; seconds it's seen for
  spaceSpeed: 3.2, spaceMuch: 0.7, spaceSpread: 1.6, spaceLasts: 0.7,
  // the cloud on its nose: how much; how big; how far down from the tip it starts (a share of its length; under 0, ahead of it)
  coneMuch: 0.15, coneSize: 1, coneAt: -0.025,
  // coming in: how hot; how thick on the shield; seconds its streak burns for; how much it's stirred; how fast it's
  // blown back (0: as the ground goes by; 1: as it would at the size the capsule's drawn); how wide it leaves the
  // shoulders; how many sparks
  entryHeat: 0.15, entryThick: 0.4, entryStreak: 0.2, entryWild: 10.9, entryRush: 1, entryWide: 1.4, entrySparks: 1.8,
};
export const GAS: Record<GasNum, number> = { ...WRITTEN };
