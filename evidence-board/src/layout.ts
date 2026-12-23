// Where the cards hang. Cards are 200 px wide and as tall as their quote; positions are the top left corner on the wall.
import type { Board } from "./board";

export const CARD_W = 200;
const GAP_X = 56, GAP_Y = 46;
type Box = { id: string; x: number; y: number; h: number };
export type Heights = (id: string) => number;

// Pushes overlapping cards apart, along whichever way is shorter, until none overlap.
function apart(boxes: Box[], rounds: number): void {
  for (let r = 0; r < rounds; r++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!, b = boxes[j]!;
      const dx = b.x - a.x, dy = b.y + b.h / 2 - a.y - a.h / 2;
      const ox = CARD_W + GAP_X - Math.abs(dx), oy = (a.h + b.h) / 2 + GAP_Y - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      if (ox < oy) { const s = ((dx < 0 ? -1 : 1) * (ox + 1)) / 2; a.x -= s; b.x += s; }
      else { const s = ((dy < 0 ? -1 : 1) * (oy + 1)) / 2; a.y -= s; b.y += s; }
    }
    if (!moved) return;
  }
}

function settle(board: Board, boxes: Box[]): void {
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const at = new Map(boxes.map((b) => [b.id, b]));
  for (const f of board.facts) {
    const b = at.get(f.id);
    if (b) { f.x = Math.round(b.x - x0); f.y = Math.round(b.y - y0); }
  }
}

/** By time: older facts to the left, and cards that are strung together near each other. */
export function byTime(board: Board, height: Heights, aspect = 1.7): void {
  const n = board.facts.length;
  if (n === 0) return;
  const area = board.facts.reduce((s, f) => s + (CARD_W + GAP_X * 1.7) * (height(f.id) + GAP_Y * 1.7), 0);
  const W = Math.max(CARD_W * 2.5, Math.sqrt(area * aspect * 1.15)), H = W / aspect;
  // Undated facts, such as a rule in a contract, take the place of what they are tied to.
  const dates = [...new Set(board.facts.flatMap((f) => f.date ?? []))].sort();
  const time = new Map(board.facts.map((f) => [f.id, f.date ? (dates.length < 2 ? NaN : dates.indexOf(f.date) / (dates.length - 1)) : NaN]));
  for (const f of board.facts) {
    if (f.date) continue;
    const near = board.links.flatMap((l) => (l.a === f.id ? [time.get(l.b)!] : l.b === f.id ? [time.get(l.a)!] : [])).filter((v) => !Number.isNaN(v));
    time.set(f.id, near.length ? near.reduce((a, b) => a + b, 0) / near.length : NaN);
  }
  // With nothing to go by, they spread out in the order they were pinned.
  board.facts.forEach((f, i) => { if (Number.isNaN(time.get(f.id)!)) time.set(f.id, n === 1 ? 0 : i / (n - 1)); });
  const home = new Map<string, number>(), order = [...board.facts].sort((a, b) => time.get(a.id)! - time.get(b.id)!);
  const boxes = order.map((f, i): Box => {
    const x = time.get(f.id)! * (W - CARD_W);
    home.set(f.id, x);
    return { id: f.id, x, y: ((i * 0.618034) % 1) * Math.max(1, H - height(f.id)), h: height(f.id) };
  });
  const at = new Map(boxes.map((b) => [b.id, b]));
  for (let step = 0; step < 240; step++) {
    const heat = 1 - step / 240;
    for (const l of board.links) {
      const a = at.get(l.a), b = at.get(l.b);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      // Two that disagree hang further apart, so there is string to see and room for its label.
      const pull = ((d - (l.kind === "clash" ? 390 : 300)) / d) * 0.06 * heat;
      a.x += dx * pull; a.y += dy * pull; b.x -= dx * pull; b.y -= dy * pull;
    }
    for (const b of boxes) {
      b.x += (home.get(b.id)! - b.x) * 0.08;
      b.x = Math.max(0, Math.min(W - CARD_W, b.x));
      b.y = Math.max(0, Math.min(Math.max(0, H - b.h), b.y));
    }
    apart(boxes, 1);
  }
  apart(boxes, 400);
  settle(board, boxes);
}

/** By document: one column of cards for each document, in the order the documents are listed. */
export function byDocument(board: Board, height: Heights, aspect = 1.7): void {
  if (board.facts.length === 0) return;
  const groups = [...board.docs.map((d) => board.facts.filter((f) => f.doc === d.id)), board.facts.filter((f) => !board.docs.some((d) => d.id === f.doc))].filter((g) => g.length);
  const total = board.facts.reduce((s, f) => s + height(f.id) + GAP_Y, 0);
  const tall = Math.max(320, Math.sqrt((total * (CARD_W + GAP_X)) / aspect));
  const boxes: Box[] = [];
  let x = 0;
  for (const g of groups) {
    let y = 0;
    for (const f of [...g].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))) {
      if (y > 0 && y + height(f.id) > tall) { x += CARD_W + GAP_X; y = 0; }
      boxes.push({ id: f.id, x, y, h: height(f.id) });
      y += height(f.id) + GAP_Y;
    }
    x += CARD_W + GAP_X * 1.5;
  }
  settle(board, boxes);
}

/** A free place for one new card near a point, without moving the others. */
export function freeSpot(board: Board, height: Heights, id: string, x: number, y: number): { x: number; y: number } {
  const h = height(id), others = board.facts.filter((f) => f.id !== id);
  for (let r = 0; r < 60; r++) for (let k = 0; k < Math.max(1, r * 6); k++) {
    const t = (k / Math.max(1, r * 6)) * Math.PI * 2, px = x + Math.cos(t) * r * 45, py = y + Math.sin(t) * r * 36;
    if (others.every((f) => Math.abs(f.x - px) > CARD_W + 24 || py + h + 24 < f.y || py > f.y + height(f.id) + 24)) return { x: Math.round(px), y: Math.round(py) };
  }
  return { x, y };
}
