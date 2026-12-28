// Reads the example's files with the app's own reading and the stand-in agent, and writes what comes out to
// static/sample/invoices.json, which the page shows before a folder is picked. Run after dev/invoices.py or after a
// change to how a file is read: node dev/sample.mjs
import fs from "node:fs";
import path from "node:path";
import { answer } from "./stand-in.mjs";
import { load } from "./ts.mjs";

const dir = new URL("../static/sample/", import.meta.url).pathname;
globalThis.window = { lobby: { agent: { run: async ({ data }, on) => { setTimeout(() => { on({ type: "text", text: answer(data), message: 0 }); on({ type: "done", outcome: "completed" }); }); return { ok: true, taskId: "t" }; }, cancel: async () => undefined } } };
const { readAll } = await load("reading.ts"), { Agent } = await load("agent.ts");
const files = fs.readdirSync(dir, { recursive: true }).filter((f) => /\.(pdf|jpg)$/.test(f)).sort();
const invoices = [];
const out = await readAll({ bytes: async (f) => new Uint8Array(fs.readFileSync(path.join(dir, f))) }, files.map((f) => ({ file: { path: f, size: fs.statSync(path.join(dir, f)).size, modified: 0 } })), new Agent(), { keep: async (i) => { invoices.push(i); }, missed: (m) => { throw new Error(`${m.path}: ${m.why}`); }, progress: () => undefined });
if (!out.ok || invoices.length !== files.length) throw new Error("The example was not read in full.");
invoices.sort((a, b) => (a.path < b.path ? -1 : 1)).forEach((i, n) => { i.id = `sample${n + 1}`; });
invoices.find((i) => i.number?.text === "2026-101").reminded = ["2026-11-24"];
fs.writeFileSync(`${dir}invoices.json`, `${JSON.stringify(invoices, null, 1)}\n`);
console.log(`${invoices.length} invoices in the example`);
