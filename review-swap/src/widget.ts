// The widget: whether there is a swap to answer or a review to do. A click opens the page.
import { $ } from "./dom";
import { isRoom, type Room } from "./protocol";

const shared = window.lobby.shared, big = $("big"), sub = $("sub");
let now: SharedNow | undefined, room: Room | undefined;

function draw() {
  const s = room?.swaps.find((x) => (x.state === "asked" || x.state === "on") && x.sides.some((y) => y.p === now?.you)), other = s?.sides.find((x) => x.p !== now?.you), who = room?.people.find((x) => x.p === other?.p)?.name ?? "";
  document.body.className = s && !s.yes.includes(now!.you) ? "ask" : "";
  if (!now) { big.textContent = "Swap reviews"; sub.textContent = "Open a room for your team"; return; }
  if (!s) { const me = room?.people.find((x) => x.p === now?.you); big.textContent = "No swap yet"; sub.textContent = !me?.prs.length ? "Put a pull request up" : me.free ? "Looking for a fair one" : "You're not being asked now"; return; }
  big.textContent = s.state === "asked" ? (s.yes.includes(now.you) ? `Waiting for ${who}` : `Swap with ${who}?`) : s.done.includes(now.you) ? `${who} is on yours` : `Review ${who}'s`;
  sub.textContent = other!.pr.title;
}
shared.onChange((n) => { if (n && !now) void shared.send({ t: "ask" } as never); now = n; if (!n) room = undefined; draw(); });
shared.onMessage((d) => { if (isRoom(d)) { room = d; draw(); } });
$("all").addEventListener("click", () => void window.lobby.openPage());
void shared.current().then((n) => { now = n; if (n) void shared.send({ t: "ask" } as never); draw(); }, draw);
