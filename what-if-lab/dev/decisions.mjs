// Made-up decisions for the tests and for the pictures in screens/. Nothing here is built into dist/. Each is the model
// an agent would hand to create_decision.
export const DECISIONS = {
  cafe: {
    title: "Second café",
    question: "Should I open a second café?",
    time: { unit: "month", steps: 24 },
    outcome: { label: "Money made so far", before: "$", better: "more", start: "-upfront", formula: "outcome + sales - bills" },
    goal: { value: 0, name: "Break even", words: "have earned it all back" },
    choices: [
      { label: "Full café", set: [{ id: "upfront", label: "Money to open", value: 60000, before: "$" }, { id: "size", label: "Of those customers, it can serve", value: 100, after: "%" }, { id: "running", label: "Of those costs, it has", value: 100, after: "%" }] },
      { label: "Takeaway window", set: [{ id: "upfront", label: "Money to open", value: 18000, before: "$" }, { id: "size", label: "Of those customers, it can serve", value: 55, after: "%" }, { id: "running", label: "Of those costs, it has", value: 50, after: "%" }] },
    ],
    doubts: [
      { id: "customers", label: "Customers a day", min: 40, max: 260, low: 90, high: 170, whole: true, why: "Your first café is the best guide, but a new street is a new street." },
      { id: "spend", label: "They spend", before: "$", min: 3, max: 14, low: 6, high: 9, why: "Coffee alone is near the low end, coffee and lunch near the high end." },
      { id: "costs", label: "Costs a month", before: "$", min: 8000, max: 30000, low: 16500, high: 21500, why: "Rent, wages, and what you sell." },
      { id: "fill", label: "Months until it fills up", min: 1, max: 18, low: 3, high: 12, whole: true, why: "Regulars take time to find." },
    ],
    parts: [
      { id: "sales", label: "Sales a month", formula: "customers * size / 100 * ramp(fill) * max(0, 1 + 0.1 * luck) * 26 * spend" },
      { id: "bills", label: "Bills a month", formula: "costs * running / 100" },
    ],
    surprises: [
      { label: "A rival opens next door", effects: [{ on: "customers", times: 0.8, from: 7 }] },
      { label: "Costs go up 15%", effects: [{ on: "costs", times: 1.15, from: 9 }] },
      { label: "The street is dug up", effects: [{ on: "customers", times: 0.45, from: 4, to: 7 }] },
      { label: "I raise prices 8%", effects: [{ on: "spend", times: 1.08, from: 3 }] },
    ],
    notes: ["Open 26 days a month.", "Sales wobble by about a tenth from month to month."],
  },
  thesis: {
    title: "Thesis by June",
    question: "Will I finish my thesis if I keep my job?",
    time: { unit: "week", steps: 26 },
    outcome: { label: "Finished pages", after: "pages", better: "more", start: "40", formula: "outcome + written" },
    goal: { value: 200, name: "Thesis done", words: "have all 200 pages" },
    choices: [
      { label: "Keep working full time", set: [{ id: "extra", label: "Extra writing days a week", value: 0 }] },
      { label: "Drop to four days", set: [{ id: "extra", label: "Extra writing days a week", value: 1 }] },
    ],
    doubts: [
      { id: "days", label: "Writing days a week", min: 1, max: 7, low: 2, high: 4, why: "Evenings and weekends that really happen, not the ones you plan." },
      { id: "pages", label: "Pages on a good day", min: 0.5, max: 6, low: 1.5, high: 4 },
      { id: "cut", label: "Cut when you revise", after: "%", min: 0, max: 60, low: 10, high: 30, whole: true, why: "Most drafts lose a tenth to a third." },
      { id: "warm", label: "Weeks to get going", min: 0, max: 10, low: 1, high: 5, whole: true },
    ],
    parts: [{ id: "written", label: "Pages kept a week", formula: "(days + extra) * pages * (1 - cut / 100) * ramp(warm) * max(0, 1 + 0.35 * luck)" }],
    surprises: [
      { label: "I'm ill for two weeks", effects: [{ on: "written", times: 0, from: 10, to: 11 }] },
      { label: "My advisor wants a chapter redone", effects: [{ on: "outcome", plus: -25, from: 16 }] },
      { label: "I go on a writing retreat", effects: [{ on: "days", plus: 3, from: 8, to: 9 }] },
      { label: "I can reuse my conference paper", effects: [{ on: "outcome", plus: 22, from: 5 }] },
    ],
    notes: ["You already have 40 pages that will stay."],
  },
  clinic: {
    title: "Our own scanner",
    question: "Should our clinic get its own scanner?",
    time: { unit: "month", steps: 36 },
    outcome: { label: "Money made so far", before: "$", better: "more", start: "-upfront", formula: "outcome + fees - bills" },
    goal: { value: 0, name: "Pays for itself", words: "see it pay for itself" },
    choices: [
      { label: "Buy it", set: [{ id: "upfront", label: "Paid on day one", value: 180000, before: "$" }, { id: "lease", label: "Lease a month", value: 0, before: "$" }] },
      { label: "Lease it", set: [{ id: "upfront", label: "Paid on day one", value: 20000, before: "$" }, { id: "lease", label: "Lease a month", value: 5600, before: "$" }] },
    ],
    doubts: [
      { id: "scans", label: "Scans a week", min: 5, max: 70, low: 16, high: 38, whole: true, why: "Count the ones you refer out today, then ask how many would stay." },
      { id: "fee", label: "Paid per scan", before: "$", min: 80, max: 300, low: 140, high: 190 },
      { id: "costs", label: "Running cost a month", before: "$", min: 4000, max: 22000, low: 9500, high: 14000, why: "Staff, service contract, space." },
      { id: "fill", label: "Months until it is busy", min: 1, max: 18, low: 2, high: 8, whole: true },
    ],
    parts: [
      { id: "fees", label: "Fees a month", formula: "scans * ramp(fill) * max(0, 1 + 0.12 * luck) * 4.3 * fee" },
      { id: "bills", label: "Bills a month", formula: "costs + lease" },
    ],
    surprises: [
      { label: "The hospital gets one too", effects: [{ on: "scans", times: 0.75, from: 12 }] },
      { label: "It breaks for three months", effects: [{ on: "scans", times: 0, from: 14, to: 16 }] },
      { label: "Insurers cut the fee 10%", effects: [{ on: "fee", times: 0.9, from: 10 }] },
      { label: "A second doctor joins", effects: [{ on: "scans", times: 1.25, from: 9 }] },
    ],
  },
  hire: {
    title: "First employee",
    question: "Should I hire my first employee?",
    time: { unit: "month", steps: 18 },
    outcome: { label: "Money made so far", before: "$", better: "more", start: "-8000", formula: "outcome + billed - salary" },
    goal: { value: 0, name: "Break even", words: "leave me better off" },
    doubts: [
      { id: "days", label: "Days I can bill for them", min: 2, max: 22, low: 8, high: 17, whole: true, why: "Each month, once they are up to speed." },
      { id: "rate", label: "Day rate", before: "$", min: 200, max: 1000, low: 420, high: 620 },
      { id: "salary", label: "Salary and costs a month", before: "$", min: 3000, max: 9000, low: 4800, high: 6200 },
      { id: "busy", label: "Months until they are busy", min: 1, max: 12, low: 2, high: 7, whole: true },
    ],
    parts: [{ id: "billed", label: "Billed a month", formula: "days * ramp(busy) * max(0, 1 + 0.15 * luck) * rate" }],
    surprises: [
      { label: "My best client leaves", effects: [{ on: "days", times: 0.65, from: 6 }] },
      { label: "They quit in month nine", effects: [{ on: "billed", times: 0, from: 9, to: 12 }, { on: "salary", times: 0.2, from: 9, to: 12 }, { on: "outcome", plus: -4000, from: 12 }] },
      { label: "A slow quarter", effects: [{ on: "days", times: 0.5, from: 4, to: 6 }] },
      { label: "I raise my rate 8%", effects: [{ on: "rate", times: 1.08, from: 4 }] },
    ],
    notes: ["$8,000 to find them and set them up."],
  },
};

/** The state of a lab that holds all four, the café opened last. */
export const LAB = { last: "cafe", ...Object.fromEntries(Object.entries(DECISIONS).map(([id, model], i) => [`d:${id}`, { id, created: 9 - i, changed: 9, model, talk: [] }])) };
