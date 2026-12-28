// The widget: the character of the last conversation, with the face and room it was left in. A click opens the page.
import { Face, NOBODY, tone } from "./face";
import { here, moodWords, readScene, readScenes, serveTools, tries } from "./scenes";

serveTools(() => void refresh());

const $ = (id: string) => document.getElementById(id)!;
const face = new Face(false);
$("face").append(face.el);
face.onMood = (m) => document.documentElement.style.setProperty("--room", tone(m));

async function refresh(): Promise<void> {
  try {
    const id = await window.lobby.state.get("last"), s = (typeof id === "string" ? await readScene(id) : null) ?? (await readScenes())[0];
    if (!s) {
      face.look(NOBODY, "Someone to practise with");
      face.feel("calm", 0.2, true);
      $("title").textContent = "Rehearsal";
      $("status").textContent = "Practise a hard conversation before you have it.";
      return;
    }
    const m = here(s), n = tries(s).length;
    face.look(s.look, `${s.name}, ${s.role}`);
    face.feel(m.feeling, m.mood, true);
    $("title").textContent = s.title;
    $("status").textContent = `${moodWords(s, m.mood)}. ${n === 1 ? "1 try" : `${n} tries`} so far.`;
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
