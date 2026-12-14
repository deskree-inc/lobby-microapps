// The map moves under the page, as it did in the IDE: dragged, or two fingers on a trackpad, to pan; pinched, or ⌘
// (Ctrl) and the wheel, to zoom round the pointer; a double-click on the floor fits it again. Every frame it is drawn
// again, sharp, at the view as it is: the SVG's viewBox is set straight on the page, and the names follow by three CSS
// variables and a transform, so nothing is laid out again. Zoomed by hand, the zoom is kept when the page is resized;
// otherwise it fits again. Past its edges it springs back, critically damped, as the IDE's did.
import { ACTUAL, H, W } from './draw';

const LEAST = ACTUAL * 0.5, MOST = ACTUAL * 4, ROOMY = ACTUAL * 1.5, OMEGA = 13;

export interface View {
  fit(animate: boolean): void;
  wasDrag(): boolean;      // true once after a drag: what it ended on is not clicked
  destroy(): void;
}

export function createView(stage: HTMLElement, svg: SVGSVGElement, tags: HTMLElement, onMove?: () => void): View {
  const v = { cx: W / 2, cy: H / 2, s: ACTUAL };
  const box = { w: 0, h: 0 };
  let auto = true, dragged = false, spring = 0, settleTimer = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  // (raw: where the pan would put the middle with no edge to hold it; the middle shown is held back from it past an edge)
  const raw = { cx: v.cx, cy: v.cy };
  const show = (panning = false) => {
    if (!panning) { raw.cx = v.cx; raw.cy = v.cy; }
    const x = v.cx - box.w / 2 / v.s, y = v.cy - box.h / 2 / v.s;
    if (box.w && box.h) svg.setAttribute('viewBox', `${x} ${y} ${box.w / v.s} ${box.h / v.s}`);
    svg.setAttribute('width', String(box.w));
    svg.setAttribute('height', String(box.h));
    tags.style.setProperty('--vx', String(x));
    tags.style.setProperty('--vy', String(y));
    tags.style.setProperty('--s', String(v.s));
    onMove?.();
  };
  // (where the middle may go: bigger than the page, the drawing's edges stay at or past the page's; smaller, it moves
  // anywhere within it; either way 4% of the page's give)
  const span = (whole: number, shown: number): [number, number] => {
    const a = shown / 2, b = whole - shown / 2, give = shown * 0.04;
    return [Math.min(a, b) - give, Math.max(a, b) + give];
  };
  const held = (x: number, [lo, hi]: [number, number]) => Math.max(lo, Math.min(hi, x));
  // The whole map in view: the furthest out the zoom goes.
  const fitOf = () => Math.max(LEAST, Math.min(ROOMY, (Math.min(box.w / W, box.h / H) || 1) * 0.85));
  const stop = () => { cancelAnimationFrame(spring); spring = 0; };

  // Back within the limits on a spring: the zoom into its range round (ax, ay), the middle within the edges.
  const settle = (ax = box.w / 2, ay = box.h / 2) => {
    stop();
    const s1 = Math.max(fitOf(), Math.min(MOST, v.s));
    const ux = v.cx + (ax - box.w / 2) / v.s, uy = v.cy + (ay - box.h / 2) / v.s;
    const base = (s: number): [number, number] => [ux - (ax - box.w / 2) / s, uy - (ay - box.h / 2) / s];
    const [bx, by] = base(s1), dx = held(bx, span(W, box.w / s1)) - bx, dy = held(by, span(H, box.h / s1)) - by;
    const springs = [Math.log(v.s / s1), -dx, -dy];
    if (springs.every((p) => Math.abs(p) < 1e-4)) return;
    if (reduce.matches) {
      const [cx, cy] = base(s1);
      Object.assign(v, { s: s1, cx: cx + dx, cy: cy + dy });
      show();
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const t = (now - t0) / 1000, e = Math.exp(-OMEGA * t);
      const [ps, px, py] = springs.map((p0) => (p0 + OMEGA * p0 * t) * e) as [number, number, number];
      const done = t > 0.05 && Math.abs(ps) < 5e-4 && Math.abs(px) < 0.05 && Math.abs(py) < 0.05;
      const s = done ? s1 : s1 * Math.exp(ps), [cx, cy] = base(s);
      Object.assign(v, { s, cx: cx + dx + (done ? 0 : px), cy: cy + dy + (done ? 0 : py) });
      show();
      spring = done ? 0 : requestAnimationFrame(step);
    };
    spring = requestAnimationFrame(step);
  };
  const settleSoon = (ax?: number, ay?: number) => {
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => settle(ax, ay), 140);
  };

  // (past an edge, each pixel pushed counts for less, never more than the page's length d)
  const band = (over: number, d: number) => (1 - 1 / ((over * 0.55) / d + 1)) * d;
  const banded = (x: number, [lo, hi]: [number, number], d: number) => (x < lo ? lo - band(lo - x, d) : x > hi ? hi + band(x - hi, d) : x);
  const panBy = (dx: number, dy: number) => {
    raw.cx += dx / v.s;
    raw.cy += dy / v.s;
    v.cx = banded(raw.cx, span(W, box.w / v.s), box.w / v.s);
    v.cy = banded(raw.cy, span(H, box.h / v.s), box.h / v.s);
    show(true);
  };
  // (zoomed to s round (ax, ay), a point on the page: the drawing's point under it stays there; past a limit it gives
  // a little, up to 12% in log zoom)
  const OVER = Math.log(1.12);
  const zoomTo = (raw: number, ax: number, ay: number) => {
    const lo = Math.log(fitOf()), hi = Math.log(MOST), l = Math.log(raw);
    const shown = l > hi ? hi + OVER * (1 - Math.exp(-(l - hi) / OVER)) : l < lo ? lo - OVER * (1 - Math.exp(-(lo - l) / OVER)) : l;
    const s = Math.exp(shown), ux = v.cx + (ax - box.w / 2) / v.s, uy = v.cy + (ay - box.h / 2) / v.s;
    Object.assign(v, { s, cx: ux - (ax - box.w / 2) / s, cy: uy - (ay - box.h / 2) / s });
    show();
  };

  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    stop();
    const r = stage.getBoundingClientRect(), ax = e.clientX - r.left, ay = e.clientY - r.top;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.h : 1;
    if (e.ctrlKey || e.metaKey) {
      // (a trackpad pinch comes as the wheel with Ctrl held, in small steps; a mouse wheel with ⌘ in big ones)
      auto = false;
      const k = e.ctrlKey && !e.metaKey ? 0.012 : 0.0025;
      zoomTo(v.s * Math.exp(-e.deltaY * unit * k), ax, ay);
      settleSoon(ax, ay);
    } else {
      panBy(e.deltaX * unit, e.deltaY * unit);
      settleSoon();
    }
  };

  let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('[data-still]')) return;
    stop();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) { drag.moved = true; stage.setPointerCapture(e.pointerId); stage.classList.add('is-dragging'); }
    drag.x = e.clientX; drag.y = e.clientY;
    panBy(-dx, -dy);
  };
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) { dragged = true; stage.classList.remove('is-dragging'); settle(); }
    drag = null;
  };

  const fit = (animate: boolean) => {
    auto = true;
    stop();
    const goal = { s: fitOf(), cx: W / 2, cy: H / 2 };
    if (!animate || reduce.matches) { Object.assign(v, goal); show(); return; }
    const from = { ...v }, t0 = performance.now();
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / 300), e = 1 - (1 - u) ** 3;
      Object.assign(v, { s: Math.exp(Math.log(from.s) + (Math.log(goal.s) - Math.log(from.s)) * e), cx: from.cx + (goal.cx - from.cx) * e, cy: from.cy + (goal.cy - from.cy) * e });
      show();
      spring = u < 1 ? requestAnimationFrame(step) : 0;
    };
    spring = requestAnimationFrame(step);
  };

  const dbl = (e: MouseEvent) => {
    if ((e.target as Element).closest('.arch-part, .arch-hit, [data-still]')) return;
    fit(true);
  };
  const key = (e: KeyboardEvent) => {
    if ((e.target as Element).closest('input, textarea, button, [contenteditable]')) return;
    if (e.key === '=' || e.key === '+') { auto = false; zoomTo(v.s * 1.25, box.w / 2, box.h / 2); settle(); }
    else if (e.key === '-') { auto = false; zoomTo(v.s / 1.25, box.w / 2, box.h / 2); settle(); }
    else if (e.key === '0') fit(true);
  };

  const ro = new ResizeObserver(() => {
    box.w = stage.clientWidth;
    box.h = stage.clientHeight;
    if (auto) v.s = fitOf();
    const b = { x: span(W, box.w / v.s), y: span(H, box.h / v.s) };
    v.cx = held(v.cx, b.x);
    v.cy = held(v.cy, b.y);
    show();
  });
  ro.observe(stage);
  stage.addEventListener('wheel', wheel, { passive: false });
  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('dblclick', dbl);
  window.addEventListener('keydown', key);

  return {
    fit,
    wasDrag: () => { const d = dragged; dragged = false; return d; },
    destroy() {
      stop();
      clearTimeout(settleTimer);
      ro.disconnect();
      stage.removeEventListener('wheel', wheel);
      stage.removeEventListener('pointerdown', down);
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerup', up);
      stage.removeEventListener('pointercancel', up);
      stage.removeEventListener('dblclick', dbl);
      window.removeEventListener('keydown', key);
    },
  };
}
