// The tools agents use, served by the page and by the widget. An agent can see what is hard for the person and add
// questions; it cannot answer one, take one away or change when it comes back.
import { asksTheSame, changeSet, dayOf, isDue, isNew, learned, makeSet, question, readSets, saveSet, type StudySet } from "./sets";

const find = (sets: StudySet[], name: string) => sets.find((s) => s.name.toLowerCase() === name.toLowerCase()) ?? sets.find((s) => s.name.toLowerCase().includes(name.toLowerCase()));

export function serveTools(after: () => void): void {
  document.modelContext.registerTool({
    name: "get_progress",
    execute: async ({ set }: { set?: string }) => {
      const all = await readSets(), one = set?.trim() ? find(all, set.trim()) : undefined;
      if (set?.trim() && !one) return { error: `There is no set called ${set}.`, sets: all.map((s) => s.name) };
      const today = dayOf(new Date());
      const told = (most: number) => ({
        ...(!one && all.length > 40 ? { sets_not_shown: all.length - 40 } : {}),
        sets: (one ? [one] : all).slice(0, 40).map((s) => ({
          name: s.name, questions: s.qs.length, due_today: s.qs.filter((q) => isDue(q, today)).length, not_started: s.qs.filter(isNew).length, learned: learned(s),
          missed_most: s.qs.filter((q) => q.misses > 0).sort((a, b) => b.misses - a.misses).slice(0, most)
            .map((q) => ({ question: q.q, right_answer: q.right, times_missed: q.misses, times_asked: q.seen, ...(q.quote ? { line_in_notes: q.quote } : {}), ...(q.from ? { from: q.from } : {}), ...(q.by ? { added_by: q.by === "quiz" ? "kept from someone else's live quiz" : "an agent" } : {}) })),
        })),
      });
      // Lobby takes a result of 100 KB at most, so long questions in many sets mean fewer from each.
      for (let most = one ? 20 : 3; ; most--) { const r = told(most); if (most === 0 || new TextEncoder().encode(JSON.stringify(r)).length < 90_000) return r; }
    },
  });
  document.modelContext.registerTool({
    name: "add_questions",
    execute: async ({ set, questions }: { set: string; questions: { question: string; right: string; wrong: string[]; why?: string; source?: string }[] }) => {
      const all = await readSets();
      let to = all.find((s) => s.name.toLowerCase() === set.trim().toLowerCase());
      const made = questions.map((x) => question({ q: x.question, right: x.right, wrong: x.wrong, why: x.why, from: x.source, by: "agent" }));
      if (!made.some(Boolean)) return { added: 0, error: "Each question needs one right answer and exactly three different wrong ones." };
      if (!to) { to = makeSet(set, all); await saveSet(to); }
      let added = 0;
      const next = await changeSet(to.id, (s) => {
        const qs = [...s.qs];
        added = 0;
        for (const q of made) if (q && !asksTheSame(qs, q)) { qs.push(q); added++; }
        return { ...s, qs };
      });
      after();
      return { added, left_out: questions.length - added, set: next?.name ?? to.name, questions_now: next?.qs.length ?? added };
    },
  });
}
