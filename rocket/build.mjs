// Builds the microapp into dist/: the static files as they are, and the page's and the widget's scripts bundled, one
// file each, as Lobby serves a microapp's folder with no build step. dist/ is the folder you add to Lobby.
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
  loader: { ".svg": "text" },
  legalComments: "none",
  // (the readout, P, and the tuning panel, T, are for whoever's working on the game, not who plays it: built in only
  // with ROCKET_DEV=1)
  define: { DEV: process.env.ROCKET_DEV === "1" ? "true" : "false" },
  logLevel: "warning",
});
console.log(`built ${out}`);
