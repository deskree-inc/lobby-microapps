// Builds the microapp into dist/, the folder you add to Lobby: static files copied as-is, the page, the widget and the
// PDF reader bundled into one module each, and host.js into one classic script, since Lobby loads it with a plain
// <script src="/host.js"> and serves the folder without a build step. PDF.js is Apache-2.0; its licence goes beside it.
import { build } from "esbuild";
import fs from "node:fs";

const out = new URL("./dist/", import.meta.url).pathname;
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(new URL("./static/", import.meta.url).pathname, out, { recursive: true });
fs.copyFileSync(new URL("./node_modules/pdfjs-dist/LICENSE", import.meta.url).pathname, `${out}pdfjs-LICENSE.txt`);
const common = { outdir: out, bundle: true, target: "es2022", logLevel: "warning" };
await build({ ...common, entryPoints: { page: "src/page.ts", widget: "src/widget.ts" }, format: "esm", legalComments: "none" });
await build({ ...common, entryPoints: { host: "src/host.ts" }, format: "iife", legalComments: "none" });
await build({ ...common, entryPoints: { pdf: "src/pdf.ts" }, format: "esm", legalComments: "eof", minify: true });
console.log(`built ${out}`);
