// The example: made-up invoices from a studio that doesn't exist, in dist/sample, read beforehand by the same code that
// reads the person's (dev/sample.mjs). It stands still on one day, and nothing of it is saved.
import type { File, Source } from "./folder";
import type { Invoice, Settings } from "./invoices";

export const SAMPLE_DAY = "2026-12-14";
const get = (path: string) => fetch(`sample/${path.split("/").map(encodeURIComponent).join("/")}`);
export async function sample(): Promise<{ invoices: Invoice[]; settings: Settings }> { return { invoices: await (await get("invoices.json")).json() as Invoice[], settings: { me: ["fernfablestudio"] } }; }
export const samples: Source = {
  list: async () => ({ name: "Example", files: [] as File[], more: false }),
  bytes: async (path) => new Uint8Array(await (await get(path)).arrayBuffer()),
};
