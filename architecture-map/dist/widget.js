// src/widget.ts
var name = document.querySelector(".project");
var sub = document.querySelector(".sub");
async function draw() {
  const raw = await window.lobby.state.get("index").catch(() => void 0);
  const last = Array.isArray(raw) ? raw.find((x) => !!x && typeof x === "object" && !Array.isArray(x) && x.v === 2) : void 0;
  if (last && typeof last === "object" && !Array.isArray(last) && typeof last.name === "string" && typeof last.parts === "number") {
    name.textContent = last.name;
    sub.textContent = `${last.parts} ${last.parts === 1 ? "part" : "parts"}`;
  } else {
    name.textContent = "No map yet";
    sub.textContent = "Click to pick a project";
  }
}
document.body.addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void draw();
});
void draw();
