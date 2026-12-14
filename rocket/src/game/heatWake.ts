// Heat shimmer behind the exhaust: CSS patches that refract the page along the path of the hot exhaust.

// length, width, speed and flutter are percentages; a strength of 0 turns the effect off.
export type Shimmer = { enabled: boolean; strength: number; length: number; width: number; speed: number; flutter: number };
export const SHIMMER: Shimmer = { enabled: true, strength: 24, length: 200, width: 200, speed: 114, flutter: 100 };

// Each patch refracts the page where a parcel of exhaust has travelled. Its origin and
// direction are fixed at emission so a turn or engine cut leaves the cooling air behind.
type Source = {
  x: number; y: number; dx: number; dy: number;
  thrust: number; clearance: number;
};

export class HeatWake {
  private readonly patches;
  private next = 0;
  private untilEmission = 0;

  constructor(private layer: HTMLElement) {
    // A permanent 1 px patch in the corner keeps the layer composited. Without it, the sky's colours shift when the
    // first real patch appears.
    layer.hidden = false;
    const keep = document.createElement('i');
    keep.style.cssText = 'width:1px;height:1px;top:auto;bottom:0;mask-image:none';
    layer.appendChild(keep);
    this.patches = Array.from({ length: 12 }, () => {
      const element = document.createElement('i');
      element.hidden = true;
      layer.appendChild(element);
      return { element, source: null as Source | null, distance: 0, phase: 0 };
    });
  }

  clear() {
    for (const patch of this.patches) {
      patch.source = null;
      patch.element.hidden = true;
    }
    this.untilEmission = 0;
    this.shown = false;
  }
  private shown = false;

  dispose() { this.layer.replaceChildren(); }

  frame(dt: number, tune: Shimmer, source: Source | null) {
    if (!tune.enabled || tune.strength === 0) {
      if (this.shown) this.clear();
      return;
    }

    const elapsed = dt * tune.speed / 100;
    const flutter = tune.flutter / 100;
    if (source && source.clearance > 4) {
      // Roughly eight parcels per wake length. Vary their spacing to break up the cadence.
      const spacing = (32 + 70 * source.thrust) * tune.length / 800;
      const speed = 75 + 100 * source.thrust;
      this.untilEmission -= elapsed;
      while (this.untilEmission <= 0) {
        const patch = this.patches[this.next];
        this.next = (this.next + 1) % this.patches.length;
        patch.source = source;
        patch.distance = -(elapsed + this.untilEmission) * speed;
        patch.phase = Math.random() * 2 * Math.PI;
        this.untilEmission += spacing / speed * (0.92 + Math.random() * 0.16);
      }
    } else {
      this.untilEmission = 0;
    }

    let visible = false;
    for (const patch of this.patches) {
      const air = patch.source;
      if (!air) continue;
      const distance = patch.distance += elapsed * (75 + 100 * air.thrust);
      const reach = Math.min((32 + 70 * air.thrust) * tune.length / 100, air.clearance);
      const age = distance / reach;
      if (age >= 1) {
        patch.source = null;
        patch.element.hidden = true;
        continue;
      }
      // Eddies open out as cold air mixes in. Flutter adds lateral motion and breaks
      // the refracting column into irregular streaks while the bulk flow stays downstream.
      const phase = patch.phase + distance * 0.13;
      const ripple = Math.sin(phase) + 0.4 * Math.sin(phase * 2.7);
      const fullWidth = (18 + 22 * air.thrust) * tune.width / 100;
      const sway = fullWidth * flutter * (0.025 + 0.12 * age) * ripple;
      const width = fullWidth * (0.48 + age * 0.8) * (1 + 0.12 * flutter * Math.sin(phase));
      const height = Math.min(reach * (0.24 + 0.1 * age), 2 * (reach - distance));
      const x = air.x + air.dx * distance - air.dy * sway;
      const y = air.y + air.dy * distance + air.dx * sway;
      const tilt = Math.atan2(-air.dx, air.dy) + flutter * 0.12 * Math.sin(phase);
      const strength = Math.min(1, air.thrust * 1.4) * (1 - age) ** 1.25;
      const style = patch.element.style;
      style.width = `${width}px`;
      style.height = `${height}px`;
      style.opacity = String(strength * (1 - flutter * 0.24 * (1 + Math.sin(phase * 1.7))));
      style.transform = `translate(${x}px, ${y}px) rotate(${tilt}rad) translate(-50%, -50%)`;
      patch.element.hidden = false;
      visible = true;
    }
    this.shown = visible;
  }
}
