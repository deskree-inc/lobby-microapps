// The board a person sees first: a made-up case about a flooded storeroom, small enough to understand in a minute.
// Its documents are written out here, so every quote on it is checked the same way as a real one.
import { findQuote, SAMPLE_ID, type Board, type Fact, type Texts } from "./board";

const DOCS: [id: string, name: string, date: string, text: string][] = [
  ["d1", "Lease", "2026-02-01", "Lease: storeroom, Harbor Street. Signed 1 February 2026.\n11. The tenant keeps the storeroom clean and dry.\n12. The landlord repairs pipes within 7 days of written notice.\n13. The tenant insures its own stock."],
  ["d2", "Email from Priya", "2026-03-03", "Date: 3 March 2026\nTo: Tom, the landlord\n\nHi Tom, there is water on the floor by bay 4 again. Can someone look at the pipe this week?\nPriya"],
  ["d3", "Maintenance log", "2026-03-05", "5 March 2026 | Harbor Street, bay 4\nPipe checked, no fault found. No further action. T."],
  ["d4", "Alarm company call", "2026-03-14", "Call log, 14 March 2026, 02:10\nWater sensor triggered at Harbor Street. Guard on site at 02:31 reports the storeroom flooded, 20 cm deep."],
  ["d5", "Plumber's report", "2026-03-16", "16 March 2026, Harbor Street storeroom.\nFailed joint above bay 4. The joint had been corroded for months, and rust was easy to see."],
  ["d6", "Claim form", "2026-03-20", "Claim form, 20 March 2026\n[page 2] When did you first notice the problem? No sign of a leak before 14 March. We acted at once.\n[page 4] Value of stock lost in the flood: $61,500. See attached list."],
  ["d7", "Supplier invoices", "2026-02-28", "Supplier invoices, February 2026\nShelving stock | $30,200\nBoxed stock | $18,000\nTotal delivered to the storeroom: $48,200. Paid in full."],
];
const FACTS: [quote: string, doc: string, where: string, date: string | undefined, x: number, y: number][] = [
  ["there is water on the floor by bay 4 again", "d2", "", "2026-03-03", 40, 40],
  ["Pipe checked, no fault found", "d3", "", "2026-03-05", 270, 232],
  ["The landlord repairs pipes within 7 days of written notice", "d1", "clause 12", undefined, 30, 420],
  ["the storeroom flooded, 20 cm deep", "d4", "02:31", "2026-03-14", 415, 480],
  ["No sign of a leak before 14 March", "d6", "page 2", "2026-03-20", 960, 40],
  ["Total delivered to the storeroom: $48,200", "d7", "", undefined, 690, 470],
  ["Value of stock lost in the flood: $61,500", "d6", "page 4", "2026-03-20", 1010, 290],
  ["The joint had been corroded for months", "d5", "", "2026-03-16", 655, 190],
];

export const sampleTexts = (): Texts => Object.fromEntries(DOCS.map(([id, , , text]) => [id, text]));

export function sampleBoard(): Board {
  const texts = sampleTexts();
  const facts = FACTS.map(([quote, doc, where, date, x, y], i): Fact => ({
    id: `f${i + 1}`, quote, doc, ...(where ? { where } : {}), ...(date ? { date } : {}), check: findQuote(texts[doc]!, quote) ? "found" : "missing", x, y,
  }));
  return {
    id: SAMPLE_ID, sample: true, title: "Who pays for the flooded storeroom?", updatedAt: 0, next: 100,
    docs: DOCS.map(([id, name, date]) => ({ id, name, date })), facts,
    links: [
      { id: "l1", a: "f1", b: "f3", kind: "link", text: "starts the 7 days" },
      { id: "l2", a: "f1", b: "f2", kind: "link", text: "answered by this visit" },
      { id: "l3", a: "f3", b: "f4", kind: "link", text: "the repair was late" },
      { id: "l4", a: "f8", b: "f4", kind: "link", text: "the cause" },
      { id: "l5", a: "f4", b: "f7", kind: "link", text: "what was lost" },
      { id: "l6", a: "f2", b: "f8", kind: "clash", text: "Was the pipe fine on 5 March?" },
      { id: "l7", a: "f1", b: "f5", kind: "clash", text: "Was there a leak before the flood?" },
      { id: "l8", a: "f6", b: "f7", kind: "clash", text: "How much stock was really there?" },
    ],
    questions: [
      { q: "Who knew first?", a: "Priya reported water on 3 March. The landlord knew by 5 March at the latest, because the maintenance log records a visit that day.", facts: ["f1", "f2"] },
      { q: "Was the landlord late?", a: "The email of 3 March started the 7 days, so the repair was due by 10 March. The storeroom flooded on 14 March.", facts: ["f1", "f3", "f4"] },
      { q: "What's the weakest part of the claim?", a: "The claim form is contradicted twice: by Priya's email about an earlier leak, and by invoices $13,300 below the amount claimed.", facts: ["f5", "f1", "f7", "f6"] },
    ],
  };
}
