// The pictures of the Community page's carousel, taken from the preview's made-up notes: 1600 by 1000. Run the preview
// first (node dev/preview.mjs), then: node dev/shots.mjs. PW_CHROMIUM names another browser to launch.
import { chromium } from "@playwright/test";

const out = new URL("../screens/", import.meta.url).pathname, base = process.env.PREVIEW ?? "http://localhost:4414";
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: "chrome" }), args: process.env.NO_SANDBOX ? ["--no-sandbox"] : [] });
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: "light" });
const store = `shots${Date.now()}`, button = (name) => page.getByRole("button", { name, exact: typeof name === "string" });
const shoot = async (n) => { await page.mouse.move(0, 0); await page.waitForTimeout(1200); await page.screenshot({ path: `${out}${n}.jpg`, type: "jpeg", quality: 88 }); };
const answer = async (q, ok) => {
  const options = page.locator(".opt"), all = await options.locator("span").allInnerTexts(), at = all.indexOf(q.right);
  await options.nth(ok ? at : (at + 1) % 4).click();
};

// Three sets, some weeks in.
await page.goto(`${base}/page.html?store=${store}`);
for (const n of ["Biology", "Contract law", "French Revolution.txt"]) {
  await button(/^(Choose your notes|New set)$/).click();
  await page.getByLabel(n, { exact: true }).click();
  await button("20").click();
  await button("Write questions").click();
  await page.locator(".note").waitFor();
  await button("All sets").click();
}
await page.evaluate(async () => {
  const { state } = window.lobby, day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const names = { "Offer and acceptance": "Contract law" }, steps = [2, 1, 4, 0, 3, 2, 3, null, 1, 5, 2];
  let k = 0;
  for (const key of (await state.keys()).filter((x) => x.startsWith("set."))) {
    const s = await state.get(key);
    s.name = names[s.name] ?? s.name;
    s.qs = s.qs.map((q) => { const step = steps[k % steps.length], due = [0, 2, 9, 0, 5, 1, 12, 0, 1, 40, 0][k % steps.length]; k++; return step === null ? q : { ...q, step, due: day(due), seen: step + 2, misses: k % 3 }; });
    await state.set(key, s);
  }
});
await page.goto(`${base}/page.html?store=${store}`);
await shoot(2);
const qs = await page.evaluate(async () => { const { state } = window.lobby; return (await Promise.all((await state.keys()).filter((x) => x.startsWith("set.")).map((x) => state.get(x)))).flatMap((s) => s.qs); });
await button("Start").click();
for (let i = 0; i < 12; i++) {
  const text = await page.locator(".q").innerText(), q = qs.find((x) => x.q === text);
  await answer(q, i > 0 && !/bike|kettle|enzyme|Bastille/.test(text));
  if (i > 0 && (await page.locator(".opt.wrong").count())) break;
  await page.keyboard.press("ArrowRight");
}
await shoot(1);
await page.goto(`${base}/page.html?store=${store}&as=host&slow=120`);
await button("Biology").click();
await button("Start the quiz").click();
for (let i = 0; i < 4; i++) {
  await page.locator(".opt:enabled").first().waitFor();
  const text = await page.locator(".q").innerText();
  await answer(qs.find((x) => x.q === text), i !== 1);
  await page.locator(".opt.right").waitFor();
  if (i < 3) await button("Next question").click();
}
await shoot(3);
await browser.close();
