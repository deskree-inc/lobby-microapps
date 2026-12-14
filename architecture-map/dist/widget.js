// src/widget.ts
var name = document.querySelector(".project");
var sub = document.querySelector(".sub");
async function draw() {
  const raw = await window.lobby.state.get("index").catch(() => void 0);
  const last = Array.isArray(raw) ? raw[0] : void 0;
  if (last && typeof last === "object" && !Array.isArray(last) && typeof last.name === "string" && typeof last.parts === "number") {
    name.textContent = last.name;
    sub.textContent = `${last.parts} parts`;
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
