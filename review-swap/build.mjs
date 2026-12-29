// Builds the microapp into dist/, the folder you add to Lobby: static files copied as-is, the page and widget scripts
// bundled into one module each, and host.js bundled into one classic script, since Lobby loads it with a plain
// <script src="/host.js"> and serves the folder without a build step.
import { build } from "esbuild";
import fs from "node:fs";

const out = new URL("./dist/", import.meta.url).pathname;
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(new URL("./static/", import.meta.url).pathname, out, { recursive: true });
const common = { outdir: out, bundle: true, target: "es2022", legalComments: "none", logLevel: "warning" };
await build({ ...common, entryPoints: { page: "src/page.ts", widget: "src/widget.ts" }, format: "esm" });
await build({ ...common, entryPoints: { host: "src/host.ts" }, format: "iife" });
console.log(`built ${out}`);
