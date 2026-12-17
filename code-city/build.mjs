// Builds the microapp into dist/, the folder you add to Lobby: static files copied as-is, and the page and widget
// scripts bundled into one file each, since Lobby serves the folder without a build step.
import { build } from "esbuild";
import fs from "node:fs";

const out = new URL("./dist/", import.meta.url).pathname;
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(new URL("./static/", import.meta.url).pathname, out, { recursive: true });
await build({
  entryPoints: { page: "src/page.ts", widget: "src/widget.ts" },
  outdir: out,
  bundle: true,
  format: "esm",
  target: "es2022",
  legalComments: "none",
  minify: true,
  logLevel: "warning",
});
console.log(`built ${out}`);
