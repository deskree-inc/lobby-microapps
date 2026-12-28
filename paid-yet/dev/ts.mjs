// Lets Node run the app's own TypeScript as it is (Node 22.18 or later), for the unit tests and dev/sample.mjs. The
// source names its files without an ending, as a bundler takes them.
import { registerHooks } from "node:module";

const src = new URL("../src/", import.meta.url).href;
registerHooks({ resolve: (name, context, next) => next(context.parentURL?.startsWith(src) && name.startsWith("./") ? (name === "./pdf.js" ? "./pdf.ts" : `${name}.ts`) : name, context) });
export const load = (entry) => import(new URL(`../src/${entry}`, import.meta.url).href);
