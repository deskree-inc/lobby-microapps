// The small language a decision's sums are written in: numbers, names, + - * / % ^, comparisons, && || and ? :, and a
// few functions. It is read into closures here, never evaluated as JavaScript, so a model an agent wrote can only do
// arithmetic on the names it was given.

/** One moment of one future: the named values, and the random draws. */
export interface Frame {
  /** Every name's value now, by its place in the model's list of names. */
  v: Float64Array;
  /** The step, from 1. */
  t: number;
  /** The steps in all. */
  steps: number;
  /** This step's luck: a normal draw, mean 0, spread 1. */
  luck: number;
  /** A draw from 0 to 1 for one chance() in the formulas, the same whenever this future is worked out again. */
  draw(site: number): number;
}
export type Fn = (f: Frame) => number;

type Token = { k: "num"; n: number } | { k: "id"; s: string } | { k: "op"; s: string };

export const FUNCTIONS: Record<string, [number, number]> = {
  min: [2, 8], max: [2, 8], abs: [1, 1], round: [1, 1], floor: [1, 1], ceil: [1, 1], sqrt: [1, 1], exp: [1, 1], ln: [1, 1], pow: [2, 2],
  ramp: [1, 2], chance: [1, 1],
};
export const BUILT_INS = ["t", "steps", "luck"];

export function tokens(source: string): Token[] {
  const out: Token[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|==|!=|&&|\|\||[-+*/%^()<>?:,]))/y;
  let at = 0;
  while (source.slice(at).trim() !== "") {
    re.lastIndex = at;
    const m = re.exec(source);
    if (!m) throw new Error(`"${source.slice(at).trim().slice(0, 12)}" is not something a formula may hold`);
    at = re.lastIndex;
    out.push(m[1] !== undefined ? { k: "num", n: Number(m[1]) } : m[2] !== undefined ? { k: "id", s: m[2] } : { k: "op", s: m[3] });
  }
  return out;
}

/** Reads a formula. names gives a name's place in Frame.v; site numbers each chance() so each has draws of its own. */
export function compile(source: string, names: Map<string, number>, site: () => number): Fn {
  const ts = tokens(source);
  let i = 0, depth = 0;
  const peek = (s: string) => ts[i]?.k === "op" && (ts[i] as { s: string }).s === s;
  const take = (s: string) => (peek(s) ? (i++, true) : false);
  const need = (s: string) => { if (!take(s)) throw new Error(`a "${s}" is missing`); };

  const LEVELS: [string, (a: number, b: number) => number][][] = [
    [["||", (a, b) => (a || b ? 1 : 0)]],
    [["&&", (a, b) => (a && b ? 1 : 0)]],
    [["<=", (a, b) => +(a <= b)], [">=", (a, b) => +(a >= b)], ["==", (a, b) => +(a === b)], ["!=", (a, b) => +(a !== b)], ["<", (a, b) => +(a < b)], [">", (a, b) => +(a > b)]],
    [["+", (a, b) => a + b], ["-", (a, b) => a - b]],
    [["*", (a, b) => a * b], ["/", (a, b) => (b === 0 ? 0 : a / b)], ["%", (a, b) => (b === 0 ? 0 : a % b)]],
  ];
  const level = (n: number): Fn => {
    if (n === LEVELS.length) return unary();
    let left = level(n + 1);
    for (;;) {
      const found = LEVELS[n].find(([s]) => take(s));
      if (!found) return left;
      const a = left, b = level(n + 1), op = found[1];
      left = (f) => op(a(f), b(f));
    }
  };
  const unary = (): Fn => {
    if (take("-")) { const a = unary(); return (f) => -a(f); }
    if (take("+")) return unary();
    const a = atom();
    if (!take("^")) return a;
    const b = unary();
    return (f) => Math.pow(a(f), b(f));
  };
  const atom = (): Fn => {
    const t = ts[i++];
    if (!t) throw new Error("it stops too early");
    if (t.k === "num") { const n = t.n; return () => n; }
    if (t.k === "op") {
      if (t.s !== "(") throw new Error(`"${t.s}" is in the wrong place`);
      const a = whole();
      need(")");
      return a;
    }
    if (peek("(")) return call(t.s);
    if (t.s === "t") return (f) => f.t;
    if (t.s === "steps") return (f) => f.steps;
    if (t.s === "luck") return (f) => f.luck;
    const at = names.get(t.s);
    if (at === undefined) throw new Error(`"${t.s}" is not one of the model's names`);
    return (f) => f.v[at];
  };
  const call = (name: string): Fn => {
    const arity = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined;
    if (!arity) throw new Error(`there is no function called ${name}`);
    need("(");
    const a: Fn[] = [];
    if (!peek(")")) do a.push(whole()); while (take(","));
    need(")");
    if (a.length < arity[0] || a.length > arity[1]) throw new Error(`${name} takes ${arity[0]}${arity[1] > arity[0] ? ` to ${arity[1]}` : ""} value${arity[1] > 1 ? "s" : ""}`);
    const [x, y] = a;
    switch (name) {
      case "min": return (f) => { let m = Infinity; for (const g of a) m = Math.min(m, g(f)); return m; };
      case "max": return (f) => { let m = -Infinity; for (const g of a) m = Math.max(m, g(f)); return m; };
      case "pow": return (f) => Math.pow(x(f), y(f));
      case "ln": return (f) => { const n = x(f); return n > 0 ? Math.log(n) : 0; };
      case "sqrt": return (f) => Math.sqrt(Math.max(0, x(f)));
      // ramp(n, from): 0 until the step from (0 when left out), then up to 1 over n steps, then 1.
      case "ramp": return (f) => { const n = x(f), since = f.t - (y ? y(f) : 0); return since <= 0 ? 0 : n <= 0 ? 1 : Math.min(1, since / n); };
      // chance(p): 1 in this step with probability p, else 0.
      case "chance": { const s = site(); return (f) => (f.draw(s) < x(f) ? 1 : 0); }
      default: { const m = Math[name as "abs" | "round" | "floor" | "ceil" | "exp"]; return (f) => m(x(f)); }
    }
  };
  const whole = (): Fn => {
    if (++depth > 40) throw new Error("it is nested too deeply");
    const a = level(0);
    depth--;
    if (!take("?")) return a;
    const b = whole();
    need(":");
    const c = whole();
    return (f) => (a(f) ? b(f) : c(f));
  };
  if (ts.length === 0) throw new Error("it is empty");
  if (ts.length > 200) throw new Error("it is too long");
  const fn = whole();
  if (i < ts.length) throw new Error(`"${(ts[i] as { s?: string; n?: number }).s ?? (ts[i] as { n: number }).n}" is in the wrong place`);
  return fn;
}

/** Whether formulas that belong together change at some step and yet let a ramp count from the first one without saying
 *  so: likely a build-up that should start later, such as work that grows only once a job is left. */
export function rampUnsaid(sources: string[]): boolean {
  const all = sources.map(tokens), is = (t: Token | undefined, s: string) => t?.k === "op" && t.s === s;
  const turns = all.some((ts) => ts.some((x, i) => x.k === "id" && x.s === "t" && ["<", "<=", ">", ">="].some((s) => is(ts[i + 1], s) || is(ts[i - 1], s))));
  return turns && all.some((ts) => ts.some((x, i) => {
    if (x.k !== "id" || x.s !== "ramp") return false;
    for (let k = i + 1, depth = 0; k < ts.length; k++) {
      if (is(ts[k], "(")) depth++;
      else if (is(ts[k], ")")) { if (--depth === 0) return true; }
      else if (depth === 1 && is(ts[k], ",")) return false;
    }
    return false;
  }));
}

/** The formula as a person reads it: each name as its label, × and ÷ for the signs. */
export function readable(source: string, label: (name: string) => string): string {
  const signs: Record<string, string> = { "*": "×", "/": "÷", "-": "−", ">=": "≥", "<=": "≤", "!=": "≠", "==": "=", "&&": "and", "||": "or" };
  let out = "";
  const ts = tokens(source);
  // "a ? b : c" reads as "if a, then b, otherwise c": the "if" goes where its condition starts.
  const ifs = new Set<number>();
  ts.forEach((t, i) => {
    if (t.k !== "op" || t.s !== "?") return;
    let depth = 0, k = i - 1;
    for (; k >= 0; k--) {
      const o = ts[k];
      if (o.k !== "op") continue;
      if (o.s === ")") depth++;
      else if (o.s === "(") { if (depth-- === 0) break; }
      else if (depth === 0 && (o.s === "," || o.s === "?" || o.s === ":")) break;
    }
    ifs.add(k + 1);
  });
  for (const [i, t] of ts.entries()) {
    if (ifs.has(i)) out += `${out === "" || out.endsWith("(") ? "" : " "}if`;
    if (t.k === "op" && (t.s === "?" || t.s === ":")) { out += t.s === "?" ? ", then" : ", otherwise"; continue; }
    const s = t.k === "num" ? t.n.toLocaleString("en-US") : t.k === "id" ? (t.s === "ramp" ? "build-up over" : t.s === "chance" ? "a chance of" : label(t.s)) : signs[t.s] ?? t.s;
    const tight = s === ")" || s === "," || out.endsWith("(") || out === "" || (s === "(" && /[a-z]$/.test(out) && t.k === "op" && /\b(min|max|abs|round|floor|ceil|sqrt|exp|ln|pow)$/.test(out));
    out += (tight ? "" : " ") + s;
  }
  return out;
}
