// The city under siege on a canvas: a sky that reddens as the city's health falls, the districts and their lit
// windows, the monsters on the roofs, and the bursts when one falls. The page and the widget both draw it; the
// widget draws it small and without the labels.
import { hash, plan, type Plan, type Spot } from './layout';
import { SPECIES, bossOf, healthOf, levelOf, type Fallen, type Monster } from './siege';
import type { Skyline } from './sources';
import { drawCrown, drawMonster } from './sprites';

interface Spark { x: number; y: number; vx: number; vy: number; life: number; color: string }
interface Float { x: number; y: number; text: string; life: number; color: string }

export interface SceneOptions { compact?: boolean; onPick?: (m: Monster | undefined) => void }

const DROP_MS = 900;

export class Scene {
  private c: CanvasRenderingContext2D;
  private layout?: Plan;
  private skyline?: Skyline;
  private alive: Monster[] = [];
  private landedAt = new Map<string, number>();
  private sparks: Spark[] = [];
  private floats: Float[] = [];
  private hover?: { kind: 'monster'; spot: Spot } | { kind: 'tower'; label: string; x: number; y: number };
  private picked?: string;
  private frame = 0;
  private stars: { x: number; y: number; r: number; p: number }[] = [];
  private far: number[] = [];
  private w = 0;
  private h = 0;
  private resize: ResizeObserver;
  private mounted = false;

  constructor(private canvas: HTMLCanvasElement, private opts: SceneOptions = {}) {
    this.c = canvas.getContext('2d')!;
    for (let i = 0; i < 90; i++) this.stars.push({ x: (hash(`s${i}`) % 1000) / 1000, y: (hash(`y${i}`) % 1000) / 1000, r: (hash(`r${i}`) % 10) / 10, p: hash(`p${i}`) % 628 / 100 });
    for (let i = 0; i < 60; i++) this.far.push(0.15 + (hash(`f${i}`) % 100) / 220);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.fit();
    if (!opts.compact) {
      canvas.addEventListener('pointermove', (e) => this.point(e));
      canvas.addEventListener('pointerleave', () => { this.hover = undefined; canvas.style.cursor = ''; });
      canvas.addEventListener('click', (e) => this.click(e));
    }
    this.mounted = true;
    // (the widget is always on Home: it draws at about 15 frames a second, and not at all while hidden)
    let drawn = 0;
    const loop = (ms: number) => {
      if (!this.mounted) return;
      if (document.visibilityState === 'visible' && (!opts.compact || ms - drawn >= 66)) { drawn = ms; this.draw(ms / 1000); }
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  destroy(): void {
    this.mounted = false;
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
  }

  /** Shows the siege as now kept. `landed` drop in from the sky; `slain` burst where they stood. */
  set(alive: Monster[], skyline: Skyline | undefined, news: { landed?: Monster[]; slain?: Fallen[] } = {}): void {
    const before = new Map((this.layout?.spots ?? []).map((s) => [s.m.id, s]));
    const now = performance.now();
    for (const m of news.landed ?? []) this.landedAt.set(m.id, now);
    for (const f of news.slain ?? []) {
      const s = before.get(f.id);
      if (s) this.burst(s.x, s.y - 14, SPECIES[f.source].color, `+${f.points}`, f.boss);
    }
    this.alive = alive;
    this.skyline = skyline;
    if (this.picked && !alive.some((m) => m.id === this.picked)) { this.picked = undefined; this.opts.onPick?.(undefined); }
    this.relayout();
  }

  pick(id: string | undefined): void {
    this.picked = id;
  }

  /** The spot a monster stands on, in CSS pixels of the canvas (for tests and for the page's card). */
  spotOf(id: string): { x: number; y: number } | undefined {
    const s = this.layout?.spots.find((p) => p.m.id === id);
    return s ? { x: s.x, y: s.y - 14 } : undefined;
  }

  private fit(): void {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.relayout();
  }

  private relayout(): void {
    this.layout = plan(this.skyline, this.alive, this.w, this.h, this.opts.compact);
  }

  private scale(m: Monster, boss: boolean, now: number): number {
    const base = this.opts.compact ? 0.42 : 0.75 + Math.min(this.h / 900, 0.5);
    return base * (0.85 + levelOf(m, now) * 0.07) * (boss ? 1.6 : 1);
  }

  private hit(x: number, y: number): Spot | undefined {
    const now = Date.now(), boss = bossOf(this.alive, now);
    let best: Spot | undefined, dist = Infinity;
    for (const s of this.layout?.spots ?? []) {
      const k = this.scale(s.m, boss?.id === s.m.id, now);
      const cy = s.y - 14 * k;
      const d = Math.hypot(x - s.x, y - cy);
      if (d < 20 * k + 4 && d < dist) { best = s; dist = d; }
    }
    return best;
  }

  private point(e: PointerEvent): void {
    const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const s = this.hit(x, y);
    if (s) { this.hover = { kind: 'monster', spot: s }; this.canvas.style.cursor = 'pointer'; return; }
    this.canvas.style.cursor = '';
    this.hover = undefined;
    for (const d of this.layout?.districts ?? []) for (const t of d.towers) {
      if (t.label && x >= t.x && x <= t.x + t.w && y >= this.layout!.ground - t.h && y <= this.layout!.ground) {
        this.hover = { kind: 'tower', label: t.path ?? t.label, x: t.x + t.w / 2, y: this.layout!.ground - t.h };
        return;
      }
    }
  }

  private click(e: MouseEvent): void {
    const r = this.canvas.getBoundingClientRect();
    const s = this.hit(e.clientX - r.left, e.clientY - r.top);
    this.picked = s?.m.id;
    this.opts.onPick?.(s?.m);
  }

  private burst(x: number, y: number, color: string, text: string, big: boolean): void {
    const n = big ? 60 : 28;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3, v = 60 + Math.random() * (big ? 220 : 140);
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 1, color: i % 3 ? color : '#ffe9a8' });
    }
    this.floats.push({ x, y: y - 10, text, life: 1, color: '#ffe27a' });
  }

  private last = 0;
  private draw(t: number): void {
    const dt = Math.min(0.05, this.last ? t - this.last : 0.016);
    this.last = t;
    const c = this.c, w = this.w, h = this.h, L = this.layout;
    if (!L) return;
    const now = Date.now();
    const health = healthOf(this.alive, now);
    const boss = bossOf(this.alive, now);
    const siege = 1 - health / 100;

    // Sky: a calm night at peace, glowing red as the siege grows.
    const sky = c.createLinearGradient(0, 0, 0, L.ground);
    sky.addColorStop(0, mix('#0b1020', '#1a0610', siege));
    sky.addColorStop(0.7, mix('#17223f', '#5a1a18', siege));
    sky.addColorStop(1, mix('#24345e', '#a8401c', siege));
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    for (const s of this.stars) {
      c.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(t * 0.6 + s.p))) * (1 - siege * 0.7);
      c.fillStyle = '#e8eeff';
      c.fillRect(s.x * w, s.y * L.ground * 0.7, s.r + 0.6, s.r + 0.6);
    }
    c.globalAlpha = 1;
    // moon, or a burning moon under siege
    if (!this.opts.compact) {
      c.fillStyle = mix('#f4f1de', '#ff9a5c', siege);
      c.beginPath(); c.arc(w * 0.9, L.ground * 0.1, Math.min(22, h * 0.035), 0, Math.PI * 2); c.fill();
    }
    // a far skyline for depth
    c.fillStyle = mix('#141c33', '#2a0e12', siege);
    const fw = w / this.far.length;
    for (let i = 0; i < this.far.length; i++) c.fillRect(i * fw, L.ground - this.far[i] * L.ground * 0.6, fw + 1, this.far[i] * L.ground * 0.6);

    // ground
    c.fillStyle = '#0a0d16';
    c.fillRect(0, L.ground, w, h - L.ground);

    // buildings
    const under = new Set(L.spots.map((s) => `${s.district}:${s.tower}`));
    L.districts.forEach((d, di) => {
      d.towers.forEach((tw, ti) => {
        const attacked = under.has(`${di}:${ti}`);
        const top = L.ground - tw.h;
        c.fillStyle = tw.real ? '#1f2944' : '#1a2138';
        c.fillRect(tw.x, top, tw.w, tw.h);
        c.fillStyle = 'rgba(255,255,255,0.05)';
        c.fillRect(tw.x, top, Math.max(1, tw.w * 0.18), tw.h);
        // windows
        const cw = this.opts.compact ? 3 : 7, ch = this.opts.compact ? 4 : 9;
        const cols = Math.max(1, Math.floor((tw.w - 4) / cw)), rows = Math.max(1, Math.floor((tw.h - 8) / ch));
        const ox = tw.x + (tw.w - cols * cw) / 2 + 1;
        for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
          const s = hash(`${tw.seed}:${r}:${k}`) % 100;
          const lit = attacked ? s < 12 + 10 * Math.sin(t * 9 + s) : s < 55;
          if (!lit) continue;
          c.fillStyle = attacked ? '#ff6a3a' : s < 8 ? '#9fd3ff' : '#ffd77a';
          c.globalAlpha = attacked ? 0.8 : 0.55 + (s % 10) / 25;
          c.fillRect(ox + k * cw, top + 5 + r * ch, cw - 3 > 0 ? cw - 3 : 1, ch - 4 > 0 ? ch - 4 : 1);
        }
        c.globalAlpha = 1;
        if (attacked && !this.opts.compact) {
          // smoke from a building under attack
          for (let p = 0; p < 4; p++) {
            const life = ((t * 0.5 + p / 4 + (tw.seed % 10) / 10) % 1);
            c.fillStyle = `rgba(60,60,70,${0.35 * (1 - life)})`;
            c.beginPath(); c.arc(tw.x + tw.w * 0.75 + Math.sin(life * 6 + p) * 4, top - life * 50, 4 + life * 9, 0, Math.PI * 2); c.fill();
          }
        }
      });
      if (!this.opts.compact) {
        c.fillStyle = '#8e98b4';
        c.font = '12px "Space Grotesk", system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText(clip(c, d.name, Math.max(60, d.w + 30)), d.x + d.w / 2, L.ground + 17);
      }
    });

    // monsters
    for (const s of L.spots) {
      const isBoss = boss?.id === s.m.id;
      const k = this.scale(s.m, isBoss, now);
      const landed = this.landedAt.get(s.m.id);
      let y = s.y;
      if (landed !== undefined) {
        const p = Math.min(1, (performance.now() - landed) / DROP_MS);
        if (p >= 1) this.landedAt.delete(s.m.id);
        y = s.y - (1 - easeOut(p)) * (s.y + 40);
      }
      c.save();
      c.translate(s.x, y);
      if (this.picked === s.m.id || (this.hover?.kind === 'monster' && this.hover.spot.m.id === s.m.id)) {
        c.strokeStyle = this.picked === s.m.id ? '#fff' : 'rgba(255,255,255,0.5)';
        c.lineWidth = 1.5;
        c.beginPath(); c.ellipse(0, 0, 16 * k, 4 * k, 0, 0, Math.PI * 2); c.stroke();
      }
      c.scale(k, k);
      drawMonster(c, s.m.source, SPECIES[s.m.source].color, t, hash(s.m.id) % 100);
      if (isBoss) drawCrown(c, s.m.source === 'question' ? -36 : -30);
      c.restore();
      if (!this.opts.compact) {
        // level, and a health bar that grows with the monster
        const lv = levelOf(s.m, now), top = y - (s.m.source === 'question' ? 42 : 34) * k - (isBoss ? 12 * k : 0);
        const bw = 22 + lv * 3;
        c.fillStyle = 'rgba(0,0,0,0.55)';
        c.fillRect(s.x - bw / 2, top - 4, bw, 4);
        c.fillStyle = isBoss ? '#ffd24a' : SPECIES[s.m.source].color;
        c.fillRect(s.x - bw / 2, top - 4, bw * (lv / 9), 4);
        c.fillStyle = '#fff';
        c.font = 'bold 9px "Space Grotesk", system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText(isBoss ? `BOSS ${lv}` : `Lv ${lv}`, s.x, top - 7);
      }
    }

    // bursts and points
    this.sparks = this.sparks.filter((p) => (p.life -= dt * 1.1) > 0);
    for (const p of this.sparks) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt;
      c.globalAlpha = p.life;
      c.fillStyle = p.color;
      c.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }
    this.floats = this.floats.filter((f) => (f.life -= dt * 0.6) > 0);
    for (const f of this.floats) {
      f.y -= 30 * dt;
      c.globalAlpha = Math.min(1, f.life * 1.5);
      c.fillStyle = f.color;
      c.font = 'bold 16px "Space Grotesk", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;

    // what the pointer is over
    if (this.hover?.kind === 'tower' && !this.opts.compact) tip(c, this.hover.label, this.hover.x, this.hover.y - 8, w);
    else if (this.hover?.kind === 'monster' && !this.opts.compact) {
      const s = this.hover.spot;
      tip(c, `${SPECIES[s.m.source].name}: ${s.m.title}`, s.x, s.y - 50 * this.scale(s.m, boss?.id === s.m.id, now), w);
    }

    if (this.alive.length === 0 && !this.opts.compact) {
      c.fillStyle = 'rgba(232,238,255,0.8)';
      c.font = '15px "Space Grotesk", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText('The city is at peace.', w / 2, L.ground * 0.3);
    }
  }
}

function tip(c: CanvasRenderingContext2D, text: string, x: number, y: number, w: number): void {
  c.font = '12px "Space Grotesk", system-ui, sans-serif';
  const shown = clip(c, text, 340);
  const tw = c.measureText(shown).width + 14;
  const left = Math.max(4, Math.min(w - tw - 4, x - tw / 2));
  c.fillStyle = 'rgba(10,12,20,0.92)';
  c.fillRect(left, y - 22, tw, 20);
  c.fillStyle = '#eef2ff';
  c.textAlign = 'left';
  c.fillText(shown, left + 7, y - 8);
}

function clip(c: CanvasRenderingContext2D, text: string, max: number): string {
  if (c.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && c.measureText(s + '…').width > max) s = s.slice(0, -1);
  return s + '…';
}

/** Falls fast and lands with a small bounce. */
const easeOut = (p: number) => 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2);

function mix(a: string, b: string, k: number): string {
  const p = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const x = p(a), y = p(b), q = Math.max(0, Math.min(1, k));
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * q)).join(',')})`;
}
