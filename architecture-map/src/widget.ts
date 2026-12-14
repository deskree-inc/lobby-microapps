// The widget: the map built last, by its project's name and how many parts it has. A click opens the page.
export {};
const name = document.querySelector('.project') as HTMLElement, sub = document.querySelector('.sub') as HTMLElement;

async function draw() {
  const raw = await window.lobby.state.get('index').catch(() => undefined);
  // (a map from the earlier read, of folders, has no v and is not shown)
  const last = Array.isArray(raw) ? raw.find((x) => !!x && typeof x === 'object' && !Array.isArray(x) && x.v === 2) : undefined;
  if (last && typeof last === 'object' && !Array.isArray(last) && typeof last.name === 'string' && typeof last.parts === 'number') {
    name.textContent = last.name;
    sub.textContent = `${last.parts} ${last.parts === 1 ? 'part' : 'parts'}`;
  } else {
    name.textContent = 'No map yet';
    sub.textContent = 'Click to pick a project';
  }
}

document.body.addEventListener('click', () => void window.lobby.openPage());
document.addEventListener('visibilitychange', () => { if (!document.hidden) void draw(); });
void draw();
