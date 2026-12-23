// The widget: the character of the last conversation, with the face and room it was left in. A click opens the page.
import { Face, tone } from "./face";
import { here, moodWords, readScene, serveTools, tries } from "./scenes";

serveTools(() => void refresh());

const $ = (id: string) => document.getElementById(id)!;
const face = new Face(false);
$("face").append(face.el);
face.onMood = (m) => document.documentElement.style.setProperty("--room", tone(m));

async function refresh(): Promise<void> {
  try {
    const id = await window.lobby.state.get("last"), s = (await readScene(typeof id === "string" ? id : "sample-raise")) ?? (await readScene("sample-raise"))!, m = here(s), n = tries(s).length;
    face.look(s.look, `${s.name}, ${s.role}`);
    face.feel(m.feeling, m.mood, true);
    $("title").textContent = s.title;
    $("status").textContent = typeof id === "string" ? `${moodWords(s, m.mood)}. ${n === 1 ? "1 try" : `${n} tries`} so far.` : "Practise a hard conversation.";
  } catch (e) {
    $("title").textContent = "Rehearsal";
    $("status").textContent = e instanceof Error ? e.message : "The rehearsals could not be read.";
  }
}
$("open").addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
void refresh();
