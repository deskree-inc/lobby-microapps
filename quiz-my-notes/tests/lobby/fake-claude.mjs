// A stand-in for the `claude` Lobby starts for a task, in the stream format Lobby reads. It answers with the lines of
// dev/answers.jsonl whose quote is in the notes it was given, and writes what it was asked to FAKE_ASKED.
import fs from "node:fs";

if (process.argv[2] === "--version") { console.log("2.1.400 (Claude Code)"); process.exit(0); }
const asked = fs.readFileSync(0, "utf8");
if (process.env.FAKE_ASKED) fs.appendFileSync(process.env.FAKE_ASKED, `${JSON.stringify({ args: process.argv.slice(2), asked })}\n`);
const letters = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), given = letters(asked);
const text = fs.readFileSync(new URL("../../dev/answers.jsonl", import.meta.url), "utf8").split("\n").filter((l) => l && given.includes(letters(JSON.parse(l).quote).slice(0, 24))).join("\n");
const session_id = process.argv[process.argv.indexOf("--session-id") + 1];
const say = (o) => fs.writeSync(1, `${JSON.stringify({ ...o, parent_tool_use_id: null, session_id })}\n`);
say({ type: "system", subtype: "init" });
say({ type: "stream_event", event: { type: "message_start", message: { id: "m1", type: "message", role: "assistant", content: [] } } });
say({ type: "stream_event", event: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } } });
for (let i = 0; i < text.length; i += 70) say({ type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: text.slice(i, i + 70) } } });
say({ type: "assistant", message: { id: "m1", role: "assistant", content: [{ type: "text", text }] } });
say({ type: "stream_event", event: { type: "content_block_stop", index: 0 } });
say({ type: "stream_event", event: { type: "message_stop" } });
say({ type: "result", subtype: "success", is_error: false, result: text });
