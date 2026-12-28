// The stand-in for an agent, shared by the preview and the test in a real Lobby. It replays what a Claude model answered
// to the app's own prompts about the made-up invoices (dev/answers), each file's line under the id the app gave it now.
import fs from "node:fs";

const read = (name) => fs.readFileSync(new URL(`./answers/${name}`, import.meta.url), "utf8");
const lines = read("files.jsonl").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const wordings = JSON.parse(read("reminders.json"));

/** What the agent says to a task, going by the data it was given. */
export function answer(data) {
  const customer = /^Customer: (.+)$/m.exec(data)?.[1];
  if (customer && /^Tone: /m.test(data)) {
    // (`noted` is what the model worked in from the sender's note, so it is left out when there is no note)
    const { noted, ...said } = wordings[customer] ?? wordings["*"];
    return JSON.stringify(noted && !/^Note from the sender/m.test(data) ? { ...said, body: said.body.replace(noted, "") } : said);
  }
  const asked = [...data.matchAll(/^===== file (n\d+): (.+) =====$|^(p\d+): (.+)$/gm)].map((m) => [m[1] ?? m[3], m[2] ?? m[4]]);
  return asked.flatMap(([file, name]) => { const l = lines.find((x) => x.name === name || name.endsWith(`/${x.name}`)); return l ? [JSON.stringify({ ...l.say, file })] : []; }).join("\n");
}
