// The widget: paste, and the name of what it is. A click on the answer opens the page on the same text.
import { $ } from "./dom";
import { readGuides, type Guide } from "./guide";
import { look } from "./match";

const box = $<HTMLInputElement>("paste"), out = $<HTMLButtonElement>("answer"), name = $("name"), means = $("means");
let guides: Guide[] = [], idle = 0;

function draw() {
  const text = box.value.trim();
  box.hidden = !guides.length;
  if (!guides.length) { name.textContent = "What does this id mean?"; means.textContent = "Open to read a project."; return; }
  if (!text) { name.textContent = ""; means.textContent = "Paste an id or a code"; return; }
  const { finds, unknown } = look(text, guides), first = finds.find((f) => f.sure && f.could[0]!.kind.kind === "id") ?? finds.find((f) => f.sure) ?? finds[0];
  name.textContent = !first ? (unknown.length ? "Not in the guide" : "No id in that") : first.sure ? first.could[0]!.kind.name : `One of ${first.could.length} kinds`;
  means.textContent = !first ? (unknown.length ? "Open to ask your agent" : "") : finds.length > 1 ? `and ${finds.length - 1} more. Open for all` : first.sure ? first.could[0]!.kind.means : first.could.map((c) => c.kind.name).join(", ");
}
box.addEventListener("input", () => { draw(); clearTimeout(idle); idle = window.setTimeout(() => { box.value = ""; draw(); }, 5 * 60_000); });
const open = () => {
  // (the page has to open right after the click, so the text follows without waiting for it)
  if (box.value.trim()) void window.lobby.state.set("hand", { text: box.value, at: Date.now() }).catch(() => undefined);
  void window.lobby.openPage();
};
out.addEventListener("click", open);
box.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
const load = async () => { guides = await readGuides(); draw(); };
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void load(); });
void load();
