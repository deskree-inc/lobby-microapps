// Builds the microapp into dist/, the folder you add to Lobby. The scripts are plain ES modules with no packages, so
// the build only copies: static/ as it is, and src/ beside it.
import fs from "node:fs";

const out = new URL("./dist/", import.meta.url).pathname;
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(new URL("./static/", import.meta.url).pathname, out, { recursive: true });
fs.cpSync(new URL("./src/", import.meta.url).pathname, out, { recursive: true });
console.log(`built ${out}`);
