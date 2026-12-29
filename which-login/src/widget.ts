// The widget: type what you want to test, and the login of the account that fits best is a click away from copied.
import { readAll, shown, type Accounts } from "./accounts";
import { $ } from "./dom";
import { rank } from "./find";

const want = $<HTMLInputElement>("want"), out = $<HTMLButtonElement>("answer"), login = $("login"), why = $("why");
let a: Accounts | undefined, back = 0;
const best = () => { const q = want.value.trim(); return a && q ? rank(q, shown(a), a.notes).find((f) => f.score > 0) : undefined; };

function draw() {
  want.hidden = !a;
  if (!a) { login.textContent = "Which test account?"; why.textContent = "Open to read a project."; return; }
  const f = best();
  login.textContent = f ? f.account.login : want.value.trim() ? "None fits" : "";
  why.textContent = f ? [...f.hit].join(", ") || [f.account.role, f.account.where].filter(Boolean).join(", ") : want.value.trim() ? "Open to ask your agent" : `${shown(a).length} accounts in ${a.name}`;
}
want.addEventListener("input", draw);
out.addEventListener("click", () => {
  const f = best();
  if (!f) return void window.lobby.openPage();
  const t = document.createElement("textarea");
  t.value = f.account.login;
  t.className = "unseen";
  document.body.append(t);
  t.select();
  const ok = document.execCommand("copy");
  t.remove();
  why.textContent = ok ? "Copied" : "Couldn't copy";
  clearTimeout(back);
  back = window.setTimeout(draw, 1600);
});
want.addEventListener("keydown", (e) => { if (e.key === "Enter") out.click(); });
const load = async () => { a = (await readAll())[0]; draw(); };
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void load(); });
void load();
