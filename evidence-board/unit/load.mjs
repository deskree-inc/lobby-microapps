// Bundles a source module with esbuild and imports it, so the unit tests run the same code the page runs. A `frame`
// name gives a separate copy of the module, as a widget and a page each load their own.
import { build } from "esbuild";

export async function load(entry, frame = "") {
  const out = await build({ entryPoints: [new URL(`../src/${entry}`, import.meta.url).pathname], bundle: true, format: "esm", write: false, target: "es2022", logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(`${out.outputFiles[0].text}\n// ${frame}`).toString("base64")}`);
}
