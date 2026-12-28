// The tools agents may call, served by the page when it is open and by the widget otherwise. None of them starts an
// agent task or moves an adviser: an agent can read the table and hand things over, and the person decides what
// goes on it.
import { Offer, readCurrent, saveOffer, saveTable } from "./store";
import { addFact, fiveRoles, lastWords, lean, MAX_DETAILS, MAX_QUESTION, onTable, reach, stands, Table, tidy, verdict } from "./table";

/** table: the one on show, when the page holds it in memory. changed: called after a tool changed something. */
export function serveTools(own: { table?(): Table | undefined; changed(what: { table?: Table; offer?: Offer }): void }): void {
  const current = async () => own.table?.() ?? (await readCurrent());

  document.modelContext.registerTool({
    name: "read_table",
    execute: async () => {
      const t = await current();
      if (!t) return { question: null, note: "The person has no decision on the table yet. offer_decision drafts one for them." };
      return {
        question: t.question, details: t.details, verdict: verdict(t),
        advisers: t.seats.filter((s) => s.in).map((s) => ({ name: s.name, looksAfter: s.cares, lean: s.base === null ? null : Math.round(lean(t, s)), stands: s.base === null ? "not asked yet" : stands(lean(t, s)), says: lastWords(t, s).say })),
        onTheTable: onTable(t).map((f) => ({ fact: f.text, source: f.source ?? null })),
        stillUnknown: t.facts.filter((f) => !f.on && f.by !== "round").map((f) => ({ fact: f.text, wouldMoveMost: reach(t, f).most?.name ?? null })),
        decided: t.decided ? { choice: t.decided.choice, why: t.decided.why } : null,
      };
    },
  });
  document.modelContext.registerTool({
    name: "offer_fact",
    execute: async (input) => {
      const { fact, source } = input as { fact: string; source?: string };
      const t = await current();
      if (!t) return { ok: false, reason: "Nothing is on the table yet. Use offer_decision to draft the person's decision first." };
      let f;
      try { f = addFact(t, { text: fact, by: "agent", ...(source?.trim() ? { source: tidy(source, 200) } : {}) }); }
      catch (e) { return { ok: false, reason: e instanceof Error ? e.message : "The fact could not be added." }; }
      await saveTable(t);
      own.changed({ table: t });
      return { ok: true, question: t.question, fact: f.text, onTheTable: f.on > 0, note: "The person sees it beside the table and decides whether to put it on." };
    },
  });
  document.modelContext.registerTool({
    name: "offer_decision",
    execute: async (input) => {
      const { question, details, seats } = input as { question: string; details?: string; seats?: { name: string; cares?: string }[] };
      const q = tidy(question, MAX_QUESTION);
      if (!q) return { ok: false, reason: "The question is empty." };
      const offer: Offer = { question: q, details: (details ?? "").trim().slice(0, MAX_DETAILS), seats: fiveRoles(seats), at: Date.now() };
      await saveOffer(offer);
      own.changed({ offer });
      return { ok: true, seats: offer.seats.map((s) => s.name), note: "The draft waits in Round table. The person starts it." };
    },
  });
}
