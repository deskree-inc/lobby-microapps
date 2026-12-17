// The four monsters, drawn with canvas paths, each facing the person, centred on (0, 0) with its feet at y = 0 and
// about 30 units tall before scaling. t is the time in seconds, for blinking and wiggling.
import type { Source } from './siege';

type Ctx = CanvasRenderingContext2D;

function eyes(c: Ctx, x: number, y: number, gap: number, r: number, t: number, seed: number, angry = false): void {
  const blink = Math.sin(t * 1.3 + seed) > 0.97;
  for (const s of [-1, 1]) {
    c.fillStyle = '#fff';
    c.beginPath();
    if (blink) c.ellipse(x + s * gap, y, r, r * 0.18, 0, 0, Math.PI * 2);
    else c.arc(x + s * gap, y, r, 0, Math.PI * 2);
    c.fill();
    if (!blink) {
      c.fillStyle = '#121212';
      c.beginPath();
      c.arc(x + s * gap + Math.sin(t * 0.7 + seed) * r * 0.3, y + r * 0.15, r * 0.5, 0, Math.PI * 2);
      c.fill();
    }
    if (angry) {
      c.strokeStyle = '#121212';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(x + s * (gap + r), y - r * 1.3);
      c.lineTo(x + s * (gap - r * 0.6), y - r * 0.7);
      c.stroke();
    }
  }
}

/** A red imp in a pointed cap, with a cross on its belly: a failing check. */
function redcap(c: Ctx, t: number, seed: number, color: string): void {
  const squash = 1 + Math.sin(t * 6 + seed) * 0.04;
  c.save();
  c.scale(1 / squash, squash);
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(0, -11, 11, 11, 0, 0, Math.PI * 2);
  c.fill();
  // feet
  c.fillStyle = '#b8302a';
  c.beginPath(); c.ellipse(-6, -1, 4, 2.4, 0, 0, Math.PI * 2); c.ellipse(6, -1, 4, 2.4, 0, 0, Math.PI * 2); c.fill();
  // cap
  c.fillStyle = '#7a1612';
  c.beginPath(); c.moveTo(-10, -17); c.quadraticCurveTo(2, -40 + Math.sin(t * 3 + seed) * 2, 8, -30); c.lineTo(10, -17); c.closePath(); c.fill();
  c.fillStyle = '#fff';
  c.beginPath(); c.arc(8, -30, 2.2, 0, Math.PI * 2); c.fill();
  eyes(c, 0, -13, 4.2, 3, t, seed, true);
  // the cross of a failed check
  c.strokeStyle = '#fff';
  c.lineWidth = 1.8;
  c.beginPath(); c.moveTo(-2.5, -7.5); c.lineTo(2.5, -2.5); c.moveTo(2.5, -7.5); c.lineTo(-2.5, -2.5); c.stroke();
  c.restore();
}

/** A stone beetle whose shell is a little wall: a blocker. */
function wallbug(c: Ctx, t: number, seed: number, color: string): void {
  const step = Math.sin(t * 8 + seed);
  c.strokeStyle = '#4a3410';
  c.lineWidth = 1.6;
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.moveTo(s * 6, -6 + i * 2);
    c.lineTo(s * (13 + i), -1 + (i % 2 ? step : -step) * 1.2);
    c.stroke();
  }
  c.fillStyle = color;
  c.beginPath(); c.ellipse(0, -10, 13, 10, 0, Math.PI, 0); c.lineTo(13, -4); c.lineTo(-13, -4); c.closePath(); c.fill();
  // bricks
  c.strokeStyle = 'rgba(60,40,10,0.7)';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-12, -10); c.lineTo(12, -10); c.moveTo(-9, -15.5); c.lineTo(9, -15.5);
  c.moveTo(0, -4); c.lineTo(0, -10); c.moveTo(-6, -10); c.lineTo(-6, -15.5); c.moveTo(6, -10); c.lineTo(6, -15.5);
  c.moveTo(-7, -4); c.lineTo(-7, -10); c.moveTo(7, -4); c.lineTo(7, -10);
  c.stroke();
  // head and feelers
  c.fillStyle = '#5c4213';
  c.beginPath(); c.ellipse(0, -21, 6, 4.5, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#5c4213';
  c.beginPath(); c.moveTo(-3, -24); c.quadraticCurveTo(-8, -32, -11 + step, -30); c.moveTo(3, -24); c.quadraticCurveTo(8, -32, 11 - step, -30); c.stroke();
  eyes(c, 0, -21, 2.6, 1.8, t, seed);
}

/** A floating blue wisp with one big eye and a question mark: an open question. */
function askling(c: Ctx, t: number, seed: number, color: string): void {
  const lift = -6 + Math.sin(t * 2 + seed) * 3;
  c.save();
  c.translate(0, lift);
  c.fillStyle = color;
  c.globalAlpha = 0.9;
  c.beginPath();
  c.moveTo(-10, -14);
  c.bezierCurveTo(-10, -30, 10, -30, 10, -14);
  c.quadraticCurveTo(10, -6, 6, -2);
  for (let i = 0; i < 4; i++) {
    const x = 6 - (i + 1) * 3;
    c.quadraticCurveTo(x + 1.5, 3 + Math.sin(t * 5 + i + seed) * 2, x, -2);
  }
  c.quadraticCurveTo(-10, -6, -10, -14);
  c.fill();
  c.globalAlpha = 1;
  c.fillStyle = '#fff';
  c.beginPath(); c.arc(0, -16, 5.4, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#0e2a52';
  c.beginPath(); c.arc(Math.sin(t + seed) * 1.5, -15.5, 2.6, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#d8ecff';
  c.font = 'bold 12px "Space Grotesk", system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText('?', 9 + Math.sin(t * 3 + seed) * 1.5, -28);
  c.restore();
}

/** A purple creature with two horned heads that pull apart: two agents in the same files. */
function twinhorn(c: Ctx, t: number, seed: number, color: string): void {
  const sway = Math.sin(t * 2.4 + seed) * 2;
  c.fillStyle = color;
  c.beginPath(); c.ellipse(0, -8, 12, 8, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#6b3fa8';
  c.beginPath(); c.ellipse(-6, -1, 3.5, 2, 0, 0, Math.PI * 2); c.ellipse(6, -1, 3.5, 2, 0, 0, Math.PI * 2); c.fill();
  for (const s of [-1, 1]) {
    const hx = s * (7 + sway * s * 0.5), hy = -20;
    c.fillStyle = color;
    c.beginPath(); c.moveTo(s * 3, -12); c.lineTo(hx, hy + 4); c.lineTo(s * 9, -10); c.fill();
    c.beginPath(); c.arc(hx, hy, 6, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#efe2ff';
    c.beginPath(); c.moveTo(hx - s * 2, hy - 5); c.lineTo(hx + s * 5, hy - 12); c.lineTo(hx + s * 2, hy - 4); c.fill();
    eyes(c, hx, hy, 2.2, 1.7, t, seed + s, true);
  }
}

const DRAW: Record<Source, (c: Ctx, t: number, seed: number, color: string) => void> = { check: redcap, blocker: wallbug, question: askling, collision: twinhorn };

export function drawMonster(c: Ctx, source: Source, color: string, t: number, seed: number): void {
  DRAW[source](c, t, seed, color);
}

/** A small gold crown, for the boss, sitting at y. */
export function drawCrown(c: Ctx, y: number): void {
  c.fillStyle = '#ffd24a';
  c.strokeStyle = '#8a6400';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-8, y); c.lineTo(-9, y - 8); c.lineTo(-4, y - 4); c.lineTo(0, y - 10); c.lineTo(4, y - 4); c.lineTo(9, y - 8); c.lineTo(8, y); c.closePath();
  c.fill(); c.stroke();
}
