// The radar's widget: how many pull requests wait for the person's review and how many have failing checks, as last
// read. With auto refresh on it reads again when the last read is old, and says what is new in a notification. A
// click opens the page.
import { ago, autoRefresh, counts, due, listPrs, onWake, prsOf, readSnap, readWatch, reposOf } from "./radar";

// The tool first, before anything waits, so an agent's call reaches the widget while the page is closed.
document.modelContext.registerTool({ name: "list_prs", execute: (input) => listPrs(input as { filter?: string; repo?: string }) });

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const reviews = $(".reviews"), failingEl = $(".failing"), sub = $(".sub");
let busy = false;

async function draw() {
  const [watch, snap] = await Promise.all([readWatch(), readSnap()]);
  const c = counts(prsOf(snap, watch));
  const set = (box: HTMLElement, n: number) => {
    (box.querySelector(".n") as HTMLElement).textContent = snap.at ? String(n) : "–";
    box.classList.toggle("alert", snap.at > 0 && n > 0);
  };
  set(reviews, c.reviews);
  set(failingEl, c.failing);
  const problems = reposOf(watch).filter((r) => snap.repos[r]?.problem).length;
  sub.textContent = busy ? "Reading…"
    : !reposOf(watch).length ? "Click to pick projects"
    : !snap.at ? "Click to refresh"
    : problems ? `${problems} ${problems === 1 ? "repo" : "repos"} unread · ${ago(snap.at)}`
    : `${c.open} open · ${ago(snap.at)}`;
}

async function tick() {
  await draw().catch(() => undefined);
  if (busy || !(await due().catch(() => false))) return;
  busy = true;
  await draw();
  await autoRefresh(() => void draw()).catch(() => undefined);
  busy = false;
  await draw().catch(() => undefined);
}

document.body.addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void tick(); });
setInterval(() => void tick(), 60_000);
onWake(() => void tick());
void tick();
