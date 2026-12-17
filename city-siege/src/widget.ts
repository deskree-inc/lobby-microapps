// The widget: how many monsters stand on the city, the boss if one has risen, and the city's health; at medium size
// it draws the city too. It scans now and then while on Home, serves the tool while the page is closed, and opens
// the page on a click.
import { Scene } from './scene';
import { SPECIES, bossOf, healthOf, plural, type Siege } from './siege';
import { onNews, readKept, readSiege, siegeTurn, type Skyline } from './sources';
import { serveTools } from './tools';

serveTools();

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const widget = $('.widget'), count = $('.count'), sub = $('.sub'), fill = $('.health-fill'), canvas = $('.city') as HTMLCanvasElement;
let scene: Scene | undefined;
let siege: Siege | undefined, skyline: Skyline | undefined;

function render(news: Parameters<Scene['set']>[2] = {}): void {
  if (!siege) return;
  const now = Date.now(), n = siege.alive.length, boss = bossOf(siege.alive, now), health = healthOf(siege.alive, now);
  count.textContent = String(n);
  sub.classList.toggle('boss', !!boss);
  sub.textContent = boss ? `Boss: ${boss.title}` : n === 0 ? (siege.at ? 'The city is at peace' : 'Not scanned yet')
    : plural(n, 'monster', 'monsters') + ' on the city';
  sub.title = boss ? `${SPECIES[boss.source].name} from ${SPECIES[boss.source].from}` : '';
  fill.style.width = `${health}%`;
  fill.classList.toggle('hurt', health < 70 && health >= 35);
  fill.classList.toggle('falling', health < 35);
  // (the city is drawn only while the widget is wide enough to show it)
  const wide = window.innerWidth >= 250;
  if (wide && !scene) scene = new Scene(canvas, { compact: true });
  if (!wide && scene) { scene.destroy(); scene = undefined; }
  scene?.set(siege.alive, skyline, news);
}

async function reload(): Promise<void> {
  const [s, kept] = await Promise.all([readSiege(), readKept()]);
  siege = s;
  skyline = kept.skyline;
  render();
}

let scanning = false;
async function scan(): Promise<void> {
  if (scanning) return;
  scanning = true;
  try {
    const turn = await siegeTurn();
    siege = turn.siege;
    skyline = turn.skyline;
    render({ landed: turn.landed, slain: turn.slain });
  } catch {
    // (the widget keeps what it showed; the page says what went wrong)
  } finally {
    scanning = false;
  }
}

widget.addEventListener('click', () => void window.lobby.openPage());
widget.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') void window.lobby.openPage();
});
window.addEventListener('resize', () => render());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void reload();
});
let soon = 0;
onNews(() => { clearTimeout(soon); soon = window.setTimeout(() => void scan(), 1500); }, () => { if (!scanning) void reload(); });
// (every few minutes on Home, a scan of its own, so a fixed check falls even with the page closed)
setInterval(() => { if (document.visibilityState === 'visible') void scan(); }, 3 * 60_000);

void reload().then(() => {
  // (scan at once only when nothing was scanned in the last few minutes, so Home opening does not ask every app)
  if (!siege || Date.now() - siege.at > 3 * 60_000) void scan();
});
