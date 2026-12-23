// The tools agents call. They read and change the saved boards, so they work from the page, the widget, or the page
// Lobby loads unseen. An agent can pin a fact, never settle a disagreement: that is the person's to do.
import { byTime, freeSpot } from "./layout";
import { connect, currentId, day, distrusted, factOf, listBoards, loadBoard, MAX_FACTS, saveBoard, sourceLine, type Board } from "./board";

type Hooks = { busy?: () => boolean; before?: () => Promise<void>; after?: (id: string) => Promise<void> };
type Input = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

async function find(name: unknown): Promise<Board | { error: string }> {
  const all = await listBoards(), want = text(name).toLowerCase();
  if (all.length === 0) return { error: "There is no board yet. The person makes one in Evidence board." };
  let id = want ? undefined : await currentId();
  if (want) {
    const hits = all.filter((e) => e.id === want || e.title.toLowerCase() === want);
    const some = hits.length ? hits : all.filter((e) => e.title.toLowerCase().includes(want));
    if (some.length !== 1) return { error: `${some.length ? "More than one board has" : "No board has"} that name. The boards: ${all.map((e) => e.title).join("; ")}` };
    id = some[0]!.id;
  }
  return (id && (await loadBoard(id))) || { error: "That board could not be read." };
}

// A card's height as the wall draws it, near enough to find a free place while no wall is on screen.
export const roughHeight = (b: Board) => (id: string): number => 74 + Math.ceil((factOf(b, id)?.quote.length ?? 0) / 21) * 20;

export function serveTools(hooks: Hooks = {}): void {
  const tool = (name: string, execute: (input: Input) => Promise<unknown>) => document.modelContext.registerTool({ name, execute: async (i: unknown) => { await hooks.before?.(); return execute(i as Input); } });

  tool("list_boards", async () => ({ boards: (await listBoards()).map((e) => ({ name: e.title, facts: e.facts, disagreements_to_settle: e.open, ...(e.sample ? { made_up_sample: true } : {}) })) }));

  tool("get_board", async (i) => {
    const b = await find(i["board"]);
    if ("error" in b) return b;
    const lost = distrusted(b);
    return {
      name: b.title, ...(b.sample ? { made_up_sample: true } : {}),
      facts: b.facts.map((f) => ({ id: f.id, quote: f.quote, source: sourceLine(b, f), ...(f.date ? { date: f.date } : {}), quote_checked: f.check, ...(lost.has(f.id) ? { person_does_not_trust: true } : {}) })),
      connections: b.links.filter((l) => l.kind === "link").map((l) => ({ between: [l.a, l.b], why: l.text })),
      disagreements: b.links.filter((l) => l.kind === "clash").map((l) => ({ between: [l.a, l.b], question: l.text, settled: l.trust === undefined ? "not yet" : l.trust === "both" ? "both can be true" : `the person trusts ${l.trust}` })),
    };
  });

  tool("add_fact", async (i) => {
    // The page is writing to the board itself: two hands at once would lose one's facts.
    if (hooks.busy?.()) return { error: "The person's agent is working on that board right now. Try again in a minute." };
    const b = await find(i["board"]);
    if ("error" in b) return b;
    if (b.sample) return { error: "That is the made-up sample board. Ask the person to make a board of their own first." };
    if (b.facts.length >= MAX_FACTS) return { error: `The board is full: ${MAX_FACTS} facts.` };
    const quote = text(i["quote"]), source = text(i["source"]), date = day(i["date"]);
    if (!quote || !source) return { error: "A fact needs a quote and a source." };
    if (i["date"] !== undefined && !date) return { error: "The date is not a day written as YYYY-MM-DD." };
    const tie = ["connects_to", "disagrees_with"].flatMap((k) => (i[k] === undefined ? [] : [[k, text(i[k])] as const]));
    const lost = tie.find(([, id]) => !factOf(b, id));
    if (lost) return { error: `There is no fact ${lost[1]} on that board. get_board lists them.` };
    const id = `f${b.next++}`, near = tie[0] && factOf(b, tie[0][1]);
    b.facts.push({ id, quote, source, check: "unchecked", x: 0, y: 0, ...(date ? { date } : {}) });
    const height = roughHeight(b);
    if (b.facts.length === 1) byTime(b, height);
    else Object.assign(factOf(b, id)!, freeSpot(b, height, id, near ? near.x + 260 : 0, near ? near.y + 60 : Math.max(...b.facts.map((f) => f.y)) + 200));
    for (const [k, to] of tie) connect(b, id, to, k === "connects_to" ? "link" : "clash", text(i["why"]));
    await saveBoard(b);
    await hooks.after?.(b.id);
    return { added: id, board: b.title };
  });
}
