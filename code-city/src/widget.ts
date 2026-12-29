// The widget: the last city drawn, as a skyline, with its file count, how many files changed in 30 days, and
// whether an agent works there now. It serves the tool while the page is closed, and opens the page on a click.
import { inside } from './folders';
import { EVENT, readSummary, serveTools } from './store';

// The tool comes first, so it is registered before anything waits (as `lobby check --tools` needs).
serveTools();

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const widget = $('.widget'), name = $('.name'), count = $('.count'), sub = $('.sub'), canvas = $('.skyline') as HTMLCanvasElement;
let skyline: number[] = [];

function paint(busy: boolean) {
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  const g = canvas.getContext('2d');
  if (!g) return;
  g.scale(dpr, dpr);
  const w = r.width, h = r.height, n = skyline.length;
  if (!n) return;
  const slot = w / n;
  skyline.forEach((v, i) => {
    const bh = 6 + v * (h - 10), bw = slot * 0.72, x = i * slot + (slot - bw) / 2;
    const lit = busy && i % 5 === 2;
    const grad = g.createLinearGradient(0, h - bh, 0, h);
    grad.addColorStop(0, lit ? 'rgba(255, 211, 107, 0.55)' : 'rgba(111, 157, 255, 0.32)');
    grad.addColorStop(1, 'rgba(111, 157, 255, 0.04)');
    g.fillStyle = grad;
    g.fillRect(x, h - bh, bw, bh);
  });
}

async function refresh(): Promise<void> {
  if (Date.now() < pointedUntil) return;
  const s = await readSummary().catch(() => undefined);
  if (!s) {
    name.textContent = 'Code city';
    count.textContent = '';
    sub.textContent = 'Draw a project as a city';
    skyline = [8, 3, 6, 10, 4, 7, 2, 9, 5, 6, 3, 8].map((v) => v / 10);
    paint(false);
    return;
  }
  const feed = await window.lobby.sessions.read().catch(() => undefined);
  const busy = (feed?.records ?? []).filter((r) => inside(r.cwd, s.folder) && (r.status === 'running' || r.status === 'waiting')).length;
  name.textContent = s.name;
  count.textContent = s.files.toLocaleString();
  sub.classList.toggle('busy', busy > 0);
  sub.textContent = busy > 0 ? `${busy} ${busy === 1 ? 'agent' : 'agents'} building` : `files, ${s.changed.toLocaleString()} changed lately`;
  skyline = s.skyline;
  paint(busy > 0);
}

widget.addEventListener('click', () => void window.lobby.openPage());
widget.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') void window.lobby.openPage(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void refresh(); });
window.lobby.sessions.onChange(() => void refresh());
// An agent pointed at a file: say which for a while.
let pointedUntil = 0;
if (typeof window.lobby.events?.on === 'function') {
  window.lobby.events.on('code-city', EVENT, (d) => {
    const e = d as { by?: string; path?: unknown } | null;
    if (e?.by !== 'agent' || typeof e.path !== 'string') return;
    pointedUntil = Date.now() + 60_000;
    sub.classList.add('busy');
    sub.textContent = `Look at ${e.path.split('/').pop()}`;
    window.setTimeout(() => { if (Date.now() >= pointedUntil) void refresh(); }, 60_500);
  });
}
new ResizeObserver(() => paint(sub.classList.contains('busy'))).observe(canvas);
void refresh();
