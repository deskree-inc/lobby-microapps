// What the page, the widget and the tool share: the command that adds up Claude Code's usage logs on this computer, the
// reading of its output, the prices, the sums, and the state they keep in Lobby.

const lobby = () => window.lobby;

// ---------------------------------------------------------------------------------------------------------------
// The scan
//
// Claude Code writes every session as a JSONL file under ~/.claude/projects/<project>/ (or ~/.config/claude/projects/),
// one line per message, and each assistant message carries its token usage. The logs can run to gigabytes, and a
// command's output is capped at 1 MB, so the adding up happens on the Mac, in one perl run, and only the sums come
// back: one line per local day, folder and model, for the last 62 days, with
//   day \t folder \t model \t input output cache-write cache-read cache-write-1h messages
// A message is written once per content block, and again when a session is resumed, so each message id counts once.
// The timestamp is the line's last one (a tool's input may hold another); the rest are the first match, which is the
// message's own (text inside the message is JSON-escaped and never matches). /usr/bin/perl ships with macOS, so the
// command is given by its full path and the person can choose "Always run" in Lobby's dialog.
export const DAYS_KEPT = 62;
export const SCAN_SCRIPT = [
  "use Time::Local;$c=time-" + DAYS_KEPT * 86400 + ";",
  "@n=qw(input_tokens output_tokens cache_creation_input_tokens cache_read_input_tokens ephemeral_1h_input_tokens);",
  'for$f(map{glob"$ENV{HOME}/$_/projects/*/*.jsonl $ENV{HOME}/$_/projects/*/*/subagents/*.jsonl"}".claude",".config/claude"){',
  "next if-M$f>" + DAYS_KEPT + ";open F,$f;while(<F>){",
  '/"type":"assistant"/&&/"usage"/&&/"id":"(msg_\\w+)/&&!$s{$1}++or next;',
  '/.*"timestamp":"(\\d+)-(\\d+)-(\\d+)T(\\d+):(\\d+)/||next;',
  "$e=timegm(0,$5,$4,$3,$2-1,$1);$e<$c&&next;@l=localtime$e;",
  '($p)=/"cwd":"([^"]*)/;($m)=/"model":"([^"]*)/;',
  '$a=$t{sprintf("%d-%02d-%02d",$l[5]+1900,$l[4]+1,$l[3])."\\t$p\\t$m"}||=[];',
  'for$j(0..4){$$a[$j]+=/"$n[$j]":(\\d+)/?$1:0}$$a[5]++}}',
  'print"$_\\t@{$t{$_}}\\n"for keys%t',
].join("");
export const SCAN_ARGV = ["/usr/bin/perl", "-e", SCAN_SCRIPT];
export const SCAN_PURPOSE = "to add up the token use in Claude Code's logs on this computer (~/.claude/projects)";

// One line of the scan: a day, a folder and a model.
export type Row = { day: string; folder: string; model: string; input: number; output: number; cacheWrite: number; cacheRead: number; cacheWrite1h: number; messages: number };

// A JSON-escaped string from the log (a folder may hold \\ or \u escapes), as it reads; left as it is when it can't be read.
function unescape(s: string): string {
  if (!s.includes("\\")) return s;
  try {
    return JSON.parse(`"${s}"`) as string;
  } catch {
    return s;
  }
}

// The scan's output as rows. A line that isn't one (the cut-off end of output that ran past 1 MB, say) is left out.
export function parseScan(stdout: string): Row[] {
  const rows: Row[] = [];
  for (const line of stdout.split("\n")) {
    const parts = line.split("\t");
    if (parts.length !== 4 || !/^\d{4}-\d{2}-\d{2}$/.test(parts[0])) continue;
    const n = parts[3].trim().split(/\s+/).map(Number);
    if (n.length !== 6 || n.some((x) => !Number.isFinite(x) || x < 0)) continue;
    const model = unescape(parts[2]);
    if (model === "<synthetic>") continue;
    rows.push({ day: parts[0], folder: unescape(parts[1]), model, input: n[0], output: n[1], cacheWrite: n[2], cacheRead: n[3], cacheWrite1h: Math.min(n[4], n[2]), messages: n[5] });
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------------------------
// Prices
//
// Anthropic's API list prices in dollars per million tokens: input, output, cache read. A cache write costs 1.25 times
// the input price (5-minute cache) or 2 times (1-hour cache). On a Claude plan nobody pays per token: the figure is
// what the same work would cost at API rates. The first pattern that matches the model's id wins.
type Price = { label: string; input: number; output: number; cacheRead: number };
const PRICES: [RegExp, Price][] = [
  [/fable-5-2|mythos-5-2/, { label: "Fable 5.2", input: 8, output: 40, cacheRead: 0.2 }],
  [/fable-5|mythos-5/, { label: "Fable 5", input: 10, output: 50, cacheRead: 1 }],
  [/opus-5-5/, { label: "Opus 5.5", input: 4, output: 20, cacheRead: 0.2 }],
  [/opus-5/, { label: "Opus 5", input: 5, output: 25, cacheRead: 0.5 }],
  [/opus-4-[5-9]/, { label: "Opus 4.5+", input: 5, output: 25, cacheRead: 0.5 }],
  [/opus-4|opus-3|3-opus/, { label: "Opus 4", input: 15, output: 75, cacheRead: 1.5 }],
  [/sonnet-5-5/, { label: "Sonnet 5.5", input: 2, output: 10, cacheRead: 0.1 }],
  [/sonnet-5/, { label: "Sonnet 5", input: 2, output: 10, cacheRead: 0.2 }],
  [/sonnet|3-5-sonnet|3-7-sonnet/, { label: "Sonnet 4", input: 3, output: 15, cacheRead: 0.3 }],
  [/haiku-5/, { label: "Haiku 5.5", input: 0.1, output: 0.5, cacheRead: 0.01 }],
  [/haiku-4/, { label: "Haiku 4.5", input: 1, output: 5, cacheRead: 0.1 }],
  [/haiku/, { label: "Haiku 3.5", input: 0.8, output: 4, cacheRead: 0.08 }],
];
export const priceOf = (model: string): Price | undefined => PRICES.find(([re]) => re.test(model))?.[1];

// A row's estimated cost in dollars; 0 for a model with no known price.
export function costOf(r: Row): number {
  const p = priceOf(r.model);
  if (!p) return 0;
  const write5m = r.cacheWrite - r.cacheWrite1h;
  return (r.input * p.input + r.output * p.output + write5m * p.input * 1.25 + r.cacheWrite1h * p.input * 2 + r.cacheRead * p.cacheRead) / 1e6;
}
export const tokensOf = (r: Pick<Row, "input" | "output" | "cacheWrite" | "cacheRead">) => r.input + r.output + r.cacheWrite + r.cacheRead;

// ---------------------------------------------------------------------------------------------------------------
// Days and projects

const pad = (n: number) => String(n).padStart(2, "0");
// A date as the scan writes it, in local time: YYYY-MM-DD.
export const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// The day `back` days before `from`, by the calendar (a day of 23 or 25 hours is still one day).
export function daysBack(from: Date, back: number): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() - back, 12);
  return dayOf(d);
}
// The last `n` days up to and including `today`, oldest first.
export function lastDays(today: Date, n: number): string[] {
  return Array.from({ length: n }, (_, i) => daysBack(today, n - 1 - i));
}

// A folder's last part; the folder itself when it has none.
export const baseName = (folder: string) => folder.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || folder || "Unknown folder";
// Claude Code's own worktrees (<repo>/.claude/worktrees/<name>) count as their repository.
export const projectOf = (folder: string) => folder.replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, "");

// True when the agent's `project` (a folder, a folder inside it, or a name) names this folder.
export function matchesProject(folder: string, project: string): boolean {
  const p = project.trim().replace(/[\\/]+$/, "");
  if (!p) return true;
  const f = projectOf(folder);
  if (/[\\/]/.test(p)) return f === p || p.startsWith(f + "/") || f.startsWith(p + "/");
  return baseName(f).toLowerCase() === p.toLowerCase();
}

// ---------------------------------------------------------------------------------------------------------------
// Sums

export type Sum = { cost: number; tokens: number; input: number; output: number; cacheWrite: number; cacheRead: number; messages: number };
export const zero = (): Sum => ({ cost: 0, tokens: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0, messages: 0 });
function add(s: Sum, r: Row): Sum {
  s.cost += costOf(r);
  s.input += r.input;
  s.output += r.output;
  s.cacheWrite += r.cacheWrite;
  s.cacheRead += r.cacheRead;
  s.tokens += tokensOf(r);
  s.messages += r.messages;
  return s;
}
export const sum = (rows: Row[]) => rows.reduce(add, zero());

// The rows from `from` to `to`, both days included.
export const between = (rows: Row[], from: string, to: string) => rows.filter((r) => r.day >= from && r.day <= to);

// Sums by a key, biggest cost first.
export function groupBy(rows: Row[], key: (r: Row) => string): { key: string; sum: Sum }[] {
  const m = new Map<string, Sum>();
  for (const r of rows) add(m.get(key(r)) ?? m.set(key(r), zero()).get(key(r))!, r);
  return [...m].map(([k, s]) => ({ key: k, sum: s })).sort((a, b) => b.sum.cost - a.sum.cost || b.sum.tokens - a.sum.tokens);
}

// Each project's name: its folder's last part, or the last two when two projects share a last part.
export function projectNames(folders: string[]): Map<string, string> {
  const byBase = new Map<string, string[]>();
  for (const f of new Set(folders)) byBase.set(baseName(f), [...(byBase.get(baseName(f)) ?? []), f]);
  const names = new Map<string, string>();
  for (const [base, list] of byBase) {
    for (const f of list) {
      const parent = baseName(f.slice(0, Math.max(0, f.replace(/[\\/]+$/, "").length - base.length)));
      names.set(f, list.length > 1 && parent !== f ? `${parent}/${base}` : base);
    }
  }
  return names;
}

// Models not in the price list, which count as $0.
export const unpriced = (rows: Row[]) => [...new Set(rows.filter((r) => !priceOf(r.model) && tokensOf(r) > 0).map((r) => r.model))];

// ---------------------------------------------------------------------------------------------------------------
// Formatting

export function money(n: number): string {
  if (n === 0) return "$0";
  if (n < 0.01) return "<$0.01";
  if (n < 100) return `$${n.toFixed(2)}`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}
export function tokens(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1e6) return `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}K`;
  if (n < 1e9) return `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M`;
  return `${(n / 1e9).toFixed(2)}B`;
}
export function ago(at: number, now = Date.now()): string {
  const m = Math.round((now - at) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

// ---------------------------------------------------------------------------------------------------------------
// State

const KEYS = { snap: "snapshot", budget: "budget", auto: "auto", running: "running", told: "told" } as const;
// A scan older than this is refreshed by the widget when "Keep it current" is on.
export const STALE_AFTER = 15 * 60_000;
// A refresh marked as running longer ago than this is taken to have died with its page.
const RUNNING_FOR = 3 * 60_000;

// The last scan: when it ran, whether its output was cut off, and its rows as arrays to keep the state small.
export type Snapshot = { at: number; truncated: boolean; rows: Row[] };
type Stored = { v: 1; at: number; truncated: boolean; rows: [string, string, string, number, number, number, number, number, number][] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export async function readSnapshot(): Promise<Snapshot | null> {
  const v = await lobby().state.get(KEYS.snap).catch(() => undefined);
  if (!isObj(v) || v.v !== 1 || typeof v.at !== "number" || !Array.isArray(v.rows)) return null;
  const rows: Row[] = [];
  for (const a of (v as unknown as Stored).rows) {
    if (!Array.isArray(a) || a.length !== 9) continue;
    const [day, folder, model, input, output, cacheWrite, cacheRead, cacheWrite1h, messages] = a;
    rows.push({ day, folder, model, input, output, cacheWrite, cacheRead, cacheWrite1h, messages });
  }
  return { at: v.at, truncated: v.truncated === true, rows };
}
export async function writeSnapshot(s: Snapshot): Promise<void> {
  const stored: Stored = { v: 1, at: s.at, truncated: s.truncated, rows: s.rows.map((r) => [r.day, r.folder, r.model, r.input, r.output, r.cacheWrite, r.cacheRead, r.cacheWrite1h, r.messages]) };
  await lobby().state.set(KEYS.snap, stored as unknown as JsonValue);
}

// The daily budget in dollars, or null for none.
export async function readBudget(): Promise<number | null> {
  const v = await lobby().state.get(KEYS.budget).catch(() => undefined);
  return typeof v === "number" && v > 0 ? v : null;
}
export const writeBudget = (n: number | null) => (n === null ? lobby().state.remove(KEYS.budget) : lobby().state.set(KEYS.budget, n));

export const readAuto = async () => (await lobby().state.get(KEYS.auto).catch(() => false)) === true;
export const writeAuto = (on: boolean) => lobby().state.set(KEYS.auto, on);

// ---------------------------------------------------------------------------------------------------------------
// Refresh

// declined: the person chose Don't run. off: commands are switched off. busy: another view is already reading.
export type Outcome = { ok: true; snap: Snapshot } | { ok: false; reason: string; declined?: boolean; off?: boolean; busy?: boolean };

const NO_PERL = "This computer has no /usr/bin/perl, which Spend meter needs to read the logs. Every Mac and most Linux computers have it; Windows doesn't.";

// Runs the scan and keeps what it read. Only one view reads at a time.
export async function refresh(): Promise<Outcome> {
  const lock = await lobby().state.get(KEYS.running).catch(() => undefined);
  if (typeof lock === "number" && Date.now() - lock < RUNNING_FOR) return { ok: false, reason: "Spend meter is already reading your logs.", busy: true };
  await lobby().state.set(KEYS.running, Date.now()).catch(() => undefined);
  try {
    const r = await lobby().commands.run(SCAN_ARGV, { purpose: SCAN_PURPOSE, timeoutMs: 150_000 })
      .catch((e: unknown) => ({ ok: false as const, reason: e instanceof Error ? e.message : "The command could not start." }));
    if (!r.ok) return { ok: false, reason: /could not start/i.test(r.reason) ? NO_PERL : r.reason, declined: /chose not to run/i.test(r.reason), off: /switched off/i.test(r.reason) };
    if (r.code !== 0) {
      const why = r.code === 127 || /no such file/i.test(r.stderr) ? NO_PERL : `The logs could not be read: ${r.stderr.trim().split("\n")[0] || `perl stopped with code ${r.code}`}.`;
      return { ok: false, reason: why };
    }
    const snap: Snapshot = { at: Date.now(), truncated: r.truncated, rows: parseScan(r.stdout) };
    await writeSnapshot(snap);
    return { ok: true, snap };
  } finally {
    await lobby().state.remove(KEYS.running).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Keeping it current on its own, and the budget notifications

// How far today is into the budget: 0 under 80 %, 1 from 80 %, 2 over it.
export const budgetLevel = (spent: number, budget: number | null) => (!budget ? 0 : spent > budget ? 2 : spent >= budget * 0.8 ? 1 : 0);

// The notification for a level, in Lobby's limits (a title of at most 80 characters, a body of at most 240).
export function budgetMessage(level: number, spent: number, budget: number): { title: string; body: string } | null {
  if (level === 0) return null;
  return {
    title: level === 2 ? `Over today's ${money(budget)} budget` : `${Math.round((spent / budget) * 100)}% of today's ${money(budget)} budget`,
    body: `${money(spent)} of Claude Code use today, estimated at API list prices.`,
  };
}

// After a read: when today has reached a higher level than it was told today, notifies (only when `tell`: a read the
// person started from the page tells them nothing they don't see) and remembers it, so each level is said once a day.
export async function tellBudget(snap: Snapshot, tell: boolean, now = new Date()): Promise<void> {
  const budget = await readBudget();
  const today = dayOf(now), spent = sum(between(snap.rows, today, today)).cost;
  const level = budgetLevel(spent, budget);
  const told = await lobby().state.get(KEYS.told).catch(() => undefined);
  const before = isObj(told) && told.day === today && typeof told.level === "number" ? told.level : 0;
  if (level <= before) return;
  await lobby().state.set(KEYS.told, { day: today, level }).catch(() => undefined);
  const m = budgetMessage(level, spent, budget!);
  if (tell && m) await lobby().notify?.(m).catch(() => undefined);
}

// The read "Keep it current" runs, from the widget or a wake: only when it is on and the last read is old (a minute
// early, so a wake every 15 minutes finds it due). Don't run switches it off, so Lobby's dialog stops coming.
export async function autoRefresh(): Promise<Outcome | null> {
  if (!(await readAuto())) return null;
  const last = await readSnapshot();
  if (last && Date.now() - last.at < STALE_AFTER - 60_000) return null;
  const r = await refresh();
  if (r.ok) await tellBudget(r.snap, true);
  else if (r.declined) await writeAuto(false).catch(() => undefined);
  return r;
}

// Wakes from Lobby every 15 minutes (lobby.json's "wake") under the "Run on its own" switch: the widget or the page
// gets them when open, and otherwise Lobby loads the page unseen for a minute. An older Lobby has no wakes.
export const onWake = (cb: () => void) => lobby().onWake?.(cb);

// ---------------------------------------------------------------------------------------------------------------
// The tool

const NOTE = "Estimated at Anthropic's API list prices from Claude Code's local logs. On a Claude plan this is not what the person pays; read it as how much work the agents did.";
const round = (n: number) => Math.round(n * 100) / 100;
const brief = (s: Sum) => ({ costUsd: round(s.cost), tokens: s.tokens, inputTokens: s.input, outputTokens: s.output, cacheWriteTokens: s.cacheWrite, cacheReadTokens: s.cacheRead, messages: s.messages });

// get_spend: today's spend, the last `days` days, by project, by day and by model, and the daily budget.
export async function getSpend(input: { days?: number; project?: string }, now = new Date()): Promise<JsonValue> {
  const snap = await readSnapshot();
  const budget = await readBudget();
  if (!snap) return { asOf: null, note: "Spend meter has not read the logs yet. Ask the person to open Spend meter in Lobby and press Read my usage." };
  const days = Math.min(Math.max(Math.round(input.days ?? 7), 1), 60);
  const project = (input.project ?? "").trim();
  const rows = project ? snap.rows.filter((r) => matchesProject(r.folder, project)) : snap.rows;
  const today = dayOf(now), from = daysBack(now, days - 1);
  const period = between(rows, from, today);
  const todaySum = sum(between(rows, today, today));
  const allToday = project ? sum(between(snap.rows, today, today)) : todaySum;
  const names = projectNames(snap.rows.map((r) => projectOf(r.folder)));
  const out: Record<string, JsonValue> = {
    asOf: new Date(snap.at).toISOString(),
    minutesOld: Math.round((now.getTime() - snap.at) / 60_000),
    currency: "USD",
    note: NOTE,
    project: project || null,
    today: { day: today, ...brief(todaySum) },
    period: { from, to: today, days, ...brief(sum(period)) },
    budget: budget === null ? null : { dailyUsd: budget, spentTodayUsd: round(allToday.cost), leftTodayUsd: round(Math.max(0, budget - allToday.cost)), over: allToday.cost > budget },
    byProject: groupBy(period, (r) => projectOf(r.folder)).slice(0, 20).map((g) => ({ name: names.get(g.key) ?? baseName(g.key), folder: g.key, ...brief(g.sum) })),
    byDay: lastDays(now, days).map((d) => ({ day: d, costUsd: round(sum(between(period, d, d)).cost), tokens: sum(between(period, d, d)).tokens })),
    byModel: groupBy(period, (r) => r.model).map((g) => ({ model: g.key, ...brief(g.sum) })),
  };
  if (project && rows.length === 0) out.knownProjects = [...new Set(names.values())].slice(0, 40);
  if (snap.truncated) out.warning = "The last read was cut off at 1 MB, so some usage is missing.";
  return out;
}

// Serves get_spend. It reads only what the last scan kept, never the logs, so it never asks the person anything.
export function serveTools(): void {
  document.modelContext.registerTool({ name: "get_spend", execute: (input) => getSpend(input as { days?: number; project?: string }) });
}
