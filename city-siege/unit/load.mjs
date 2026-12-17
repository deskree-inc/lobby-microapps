// Bundles a source module with esbuild and imports it, so the unit tests run the same code the page runs.
import { build } from "esbuild";

export async function load(entry) {
  const out = await build({ entryPoints: [new URL(`../src/${entry}`, import.meta.url).pathname], bundle: true, format: "esm", write: false, target: "es2022", logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
}
