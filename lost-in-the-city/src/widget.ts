// The widget: the best game, today's right guesses, and how many missed files are left to learn. It serves the tools
// too, so an agent's call reaches Lost in the city while its page is closed. A click opens the page.
import { readHistory, readStats, serveTools, toLearn } from './store';

serveTools();

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const bestEl = $('.best .n'), todayEl = $('.today .n'), todayBox = $('.today'), sub = $('.sub');

async function draw() {
  const [s, history] = await Promise.all([readStats(), readHistory()]);
  bestEl.textContent = s.games ? String(s.best) : '–';
  todayEl.textContent = s.dayRounds ? `${s.dayCorrect}/${s.dayRounds}` : '–';
  todayBox.classList.toggle('alert', s.dayRounds > 0 && s.dayCorrect === s.dayRounds);
  const left = toLearn(history).length;
  sub.textContent = left ? `${left} file${left === 1 ? '' : 's'} left to learn` : s.games ? 'Nothing left to learn. Play again?' : 'Click to play on your own code';
}

document.body.addEventListener('click', () => void window.lobby.openPage());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void draw().catch(() => undefined); });
setInterval(() => void draw().catch(() => undefined), 60_000);
void draw().catch(() => undefined);
