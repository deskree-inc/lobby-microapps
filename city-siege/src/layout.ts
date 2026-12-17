// Where everything stands: each project is a district of buildings, Code city's last drawn project with its real
// biggest and busiest files, and each monster on the building of the file its problem names, or on one of its
// district's buildings when it names none. Pure arithmetic, so the unit tests can check it.
import { projectKey, sameFile, type Monster } from './siege';
import type { Skyline } from './sources';

export interface Tower { x: number; w: number; h: number; label: string; path?: string; seed: number; real: boolean }
export interface District { key: string; name: string; x: number; w: number; towers: Tower[] }
export interface Spot { m: Monster; tower: number; district: number; x: number; y: number; slot: number }
export interface Plan { districts: District[]; spots: Spot[]; ground: number; width: number; height: number }

export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
const rand = (seed: number) => ((Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0) % 10_000) / 10_000;
const base = (p: string) => p.replace(/\/+$/, '').split('/').pop() || p;

const FILLER = 5;
const REAL = 14;

/** Lays the city out on a canvas of width by height. */
export function plan(skyline: Skyline | undefined, alive: readonly Monster[], width: number, height: number, compact = false): Plan {
  const ground = Math.round(height - Math.max(compact ? 10 : 26, height * 0.1));
  // (room above the tallest roof for a boss with its crown and its health bar)
  const tallest = (ground - 24) * (compact ? 0.5 : 0.62), lowest = tallest * 0.25;

  // Districts: Code city's project first, then the projects under attack, the most monsters first.
  const counts = new Map<string, { name: string; n: number }>();
  for (const m of alive) {
    const key = projectKey(m.project);
    const c = counts.get(key) ?? { name: key ? base(m.project.replace(/\.git$/i, '')) : 'Elsewhere', n: 0 };
    c.n++;
    counts.set(key, c);
  }
  const keys: { key: string; name: string }[] = [];
  const cityKey = skyline ? projectKey(skyline.project) : undefined;
  if (skyline && cityKey !== undefined) keys.push({ key: cityKey, name: skyline.project });
  for (const [key, c] of [...counts].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))) if (key !== cityKey) keys.push({ key, name: c.name });
  if (keys.length === 0) keys.push({ key: '', name: 'Your city' });

  const districts: District[] = keys.map(({ key, name }) => {
    const towers: Omit<Tower, 'x' | 'w'>[] = [];
    if (skyline && key === cityKey && skyline.files.length) {
      const files = skyline.files.slice(0, REAL);
      const weight = (f: { size: number; commits: number }) => (f.size > 0 ? Math.sqrt(f.size) : 0) || f.commits * 12;
      const top = Math.max(1, ...files.map(weight));
      // (a fixed shuffle, so the tallest do not all stand together)
      files.map((f, i) => ({ f, k: (hash(f.path) + i) % 97 })).sort((a, b) => a.k - b.k).forEach(({ f }) => {
        towers.push({ h: lowest + (tallest - lowest) * Math.sqrt(weight(f) / top), label: base(f.path), path: f.path, seed: hash(f.path), real: true });
      });
    } else {
      for (let i = 0; i < FILLER; i++) {
        const seed = hash(`${key}:${i}`);
        towers.push({ h: lowest + (tallest - lowest) * (0.25 + 0.7 * rand(seed)), label: '', seed, real: false });
      }
    }
    // A file or folder a monster names that has no building yet gets one, so it lands where its problem is.
    for (const m of alive) {
      if (projectKey(m.project) !== key) continue;
      const where = m.file ?? m.place;
      if (!where || towers.some((t) => t.path && matches(t.path, m))) continue;
      const seed = hash(where);
      towers.push({ h: lowest + (tallest - lowest) * (0.35 + 0.5 * rand(seed)), label: base(where), path: where, seed, real: true });
    }
    return { key, name, x: 0, w: 0, towers: towers as Tower[] };
  });

  // Widths: every building one unit, a gap of 1.4 between districts, and a margin of 1 on each side.
  const units = districts.reduce((n, d) => n + d.towers.length, 0) + 1.4 * (districts.length - 1) + 2;
  const unit = Math.max(10, Math.min(78, width / units));
  let x = (width - units * unit) / 2 + unit;
  for (const d of districts) {
    d.x = x;
    for (const t of d.towers) {
      const slim = 0.72 + 0.2 * rand(t.seed + 7);
      t.w = unit * slim;
      t.x = x + (unit - t.w) / 2;
      x += unit;
    }
    d.w = x - d.x;
    x += unit * 1.4;
  }

  // Monsters: on their file's building, else spread over the district, the emptiest building first.
  const load = new Map<string, number>();
  const spots: Spot[] = [];
  for (const m of [...alive].sort((a, b) => a.born - b.born)) {
    const di = Math.max(0, districts.findIndex((d) => d.key === projectKey(m.project)));
    const d = districts[di];
    let ti = d.towers.findIndex((t) => t.path !== undefined && matches(t.path, m));
    if (ti < 0) {
      const start = hash(m.id) % d.towers.length;
      let best = start, least = Infinity;
      for (let k = 0; k < d.towers.length; k++) {
        const i = (start + k) % d.towers.length;
        const n = load.get(`${di}:${i}`) ?? 0;
        if (n < least) { least = n; best = i; }
      }
      ti = best;
    }
    const slot = load.get(`${di}:${ti}`) ?? 0;
    load.set(`${di}:${ti}`, slot + 1);
    const t = d.towers[ti];
    // (three side by side on a roof, then the next row climbs on their shoulders)
    const col = slot % 3, row = Math.floor(slot / 3);
    const spread = Math.min(t.w * 0.42, 16);
    spots.push({ m, district: di, tower: ti, slot, x: t.x + t.w / 2 + (col === 0 ? 0 : col === 1 ? -spread : spread), y: ground - t.h - row * 26, });
  }
  return { districts, spots, ground, width, height };
}

function matches(path: string, m: Monster): boolean {
  if (m.file) return sameFile(path, m.file);
  if (m.place) {
    const p = path.toLowerCase().replace(/^\.?\//, ''), f = m.place.toLowerCase().replace(/^\.?\//, '').replace(/\/+$/, '');
    return p === f || p.startsWith(f + '/') || sameFile(path, m.place);
  }
  return false;
}
