// The test accounts of one project: what the agent said, checked and cut to size, what the person added, and where it
// is kept. A password never gets in: there is no field for one, and what looks like one is taken out of the others.
export type Account = {
  key: string;
  login: string;
  name?: string;
  role?: string;
  where: string;
  facts: string[];
  about?: string;
  password?: string;     // where it is kept, never what it is
  path?: string; line?: number;
  signin?: string;
  mine?: true;           // added by hand
};
export type Accounts = { folder: string; name: string; at: number; list: Account[]; hidden: string[]; notes: Record<string, string> };

const SAID = /\b(pass(?:word|wd|code)?|pwd|pw|secret|token)\b(["'`]?\s*(?:is|=|:)\s*)("[^"]*"|'[^']*'|`[^`]*`|\S+)/gi;
/** The text with any password in it blotted out. */
export const blot = (s: string) => s.replace(SAID, (all, word: string, sep: string, v: string) => {
  // ("the password is set in seed.ts" and "password: SEED_PASSWORD" say where it is)
  const named = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+[.,;)]?$/.test(v) || /[/\\]/.test(v);
  return named || (/is/.test(sep) && !/^["'`]/.test(v) && !likePassword(v)) ? all : `${word}${sep}•••`;
}).replace(/(:\/\/[^\s/:@]+:)[^\s/@]+@/g, "$1•••@");
/** Whether something typed as "where it's kept" is more likely the password itself. */
export function likePassword(s: string): boolean {
  const t = s.trim();
  if (/\s/.test(t) || t.length < 5 || /[/\\]|\.\w{1,5}(:\d+)?$/.test(t) || /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(t) || /^https?:/.test(t)) return false;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(t)).length;
  return kinds >= 3 || (kinds === 2 && /\d|[^A-Za-z0-9\-_]/.test(t)) || /^(password|passw|secret|admin|test|changeme|letmein|qwerty)\w*$/i.test(t);
}
const line = (v: unknown, most: number) => (typeof v === "string" ? blot(v.replace(/\s+/g, " ").trim()).slice(0, most) : "");
export const keyOf = (login: string, where: string) => `${login} | ${where}`.toLowerCase().slice(0, 300);

/** Where the password is, with anything in quotes taken out: a quoted word there is most likely the password. */
export function place(v: unknown): string | undefined {
  const s = line(v, 200).replace(/"[^"]{0,80}"|'[^']{0,80}'|`[^`]{0,80}`/g, (q) => (/[/\\]|\.\w{1,5}$|_/.test(q.slice(1, -1)) ? q.slice(1, -1) : "•••"));
  return !s || likePassword(s) ? undefined : s;
}
/** One account the agent said, or undefined when it can't be used. */
export function readAccount(told: Record<string, unknown>): Account | undefined {
  const login = line(told.login, 200);
  if (!login || /[{}$<>]|\s/.test(login)) return undefined;    // (a pattern is not an account anyone can sign in with)
  const where = line(told.where, 40) || "Local", out: Account = { key: keyOf(login, where), login, where, facts: [...new Set((Array.isArray(told.facts) ? told.facts : []).map((f) => line(f, 80)).filter(Boolean))].slice(0, 12) };
  const name = line(told.name, 80), role = line(told.role, 40), about = line(told.about, 300), kept = place(told.password), path = line(told.path, 300);
  if (name && name.toLowerCase() !== login.toLowerCase()) out.name = name;
  if (role) out.role = role;
  if (about) out.about = about;
  if (kept) out.password = kept;
  if (path && !/^[/\\~]|^[A-Za-z]:|(^|[/\\])\.\.([/\\]|$)/.test(path)) out.path = path;
  if (out.path && Number.isInteger(told.line) && (told.line as number) > 0) out.line = told.line as number;
  const signin = signinOf(told.signin);
  if (signin) out.signin = signin;
  return out;
}
export function signinOf(v: unknown): string | undefined {
  if (typeof v !== "string" || v.length > 300) return undefined;
  try { const u = new URL(v); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : undefined; } catch { return undefined; }
}
/** Reading a project again keeps what the person added, hid and noted, and says what is new and what is gone. */
export function renew(old: Accounts | undefined, list: Account[]): { list: Account[]; fresh: number; gone: number } {
  const mine = (old?.list ?? []).filter((a) => a.mine), keys = new Set(mine.map((a) => a.key)), read = list.filter((a) => !keys.has(a.key));
  const was = new Set((old?.list ?? []).filter((a) => !a.mine).map((a) => a.key)), now = new Set(read.map((a) => a.key));
  return { list: [...mine, ...read], fresh: old ? [...now].filter((k) => !was.has(k)).length : 0, gone: [...was].filter((k) => !now.has(k)).length };
}
export const shown = (a: Accounts) => a.list.filter((x) => !a.hidden.includes(x.key));

const INDEX = "projects";
const stateKey = (folder: string) => { let a = 5381, b = 52711; for (const c of folder) { const n = c.codePointAt(0)!; a = (Math.imul(a, 33) ^ n) >>> 0; b = (Math.imul(b, 31) + n) >>> 0; } return `accounts:${a.toString(36)}${b.toString(36)}`; };
const isAccount = (x: unknown): x is Account => { const a = x as Account; return !!a && typeof a.key === "string" && typeof a.login === "string" && typeof a.where === "string" && Array.isArray(a.facts); };
const folders = async () => { const v = await window.lobby.state.get(INDEX).catch(() => undefined); return Array.isArray(v) ? v.filter((f): f is string => typeof f === "string") : []; };

/** Every project read, the one used last first. */
export async function readAll(): Promise<Accounts[]> {
  const found = await Promise.all((await folders()).map((f) => window.lobby.state.get(stateKey(f)).catch(() => undefined)));
  return found.flatMap((v) => { const x = v as unknown as Accounts | undefined; return x && typeof x.folder === "string" && Array.isArray(x.list) ? [{ ...x, list: x.list.filter(isAccount), hidden: Array.isArray(x.hidden) ? x.hidden : [], notes: x.notes ?? {} }] : []; });
}
export async function save(a: Accounts): Promise<void> {
  await window.lobby.state.set(stateKey(a.folder), a as unknown as JsonValue);
  await first(a.folder);
}
export async function first(folder: string): Promise<void> {
  const known = await folders();
  if (known[0] !== folder) await window.lobby.state.set(INDEX, [folder, ...known.filter((f) => f !== folder)]);
}
export async function drop(folder: string): Promise<void> {
  await window.lobby.state.set(INDEX, (await folders()).filter((f) => f !== folder));
  await window.lobby.state.remove(stateKey(folder));
}
