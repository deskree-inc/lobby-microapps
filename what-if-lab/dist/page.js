// src/formula.ts
var FUNCTIONS = {
  min: [2, 8],
  max: [2, 8],
  abs: [1, 1],
  round: [1, 1],
  floor: [1, 1],
  ceil: [1, 1],
  sqrt: [1, 1],
  exp: [1, 1],
  ln: [1, 1],
  pow: [2, 2],
  ramp: [1, 2],
  chance: [1, 1]
};
var BUILT_INS = ["t", "steps", "luck"];
function tokens(source) {
  const out = [];
  const re = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|==|!=|&&|\|\||[-+*/%^()<>?:,]))/y;
  let at = 0;
  while (source.slice(at).trim() !== "") {
    re.lastIndex = at;
    const m = re.exec(source);
    if (!m) throw new Error(`"${source.slice(at).trim().slice(0, 12)}" is not something a formula may hold`);
    at = re.lastIndex;
    out.push(m[1] !== void 0 ? { k: "num", n: Number(m[1]) } : m[2] !== void 0 ? { k: "id", s: m[2] } : { k: "op", s: m[3] });
  }
  return out;
}
function compile(source, names, site) {
  const ts = tokens(source);
  let i = 0, depth = 0;
  const peek = (s) => ts[i]?.k === "op" && ts[i].s === s;
  const take = (s) => peek(s) ? (i++, true) : false;
  const need = (s) => {
    if (!take(s)) throw new Error(`a "${s}" is missing`);
  };
  const LEVELS = [
    [["||", (a, b) => a || b ? 1 : 0]],
    [["&&", (a, b) => a && b ? 1 : 0]],
    [["<=", (a, b) => +(a <= b)], [">=", (a, b) => +(a >= b)], ["==", (a, b) => +(a === b)], ["!=", (a, b) => +(a !== b)], ["<", (a, b) => +(a < b)], [">", (a, b) => +(a > b)]],
    [["+", (a, b) => a + b], ["-", (a, b) => a - b]],
    [["*", (a, b) => a * b], ["/", (a, b) => b === 0 ? 0 : a / b], ["%", (a, b) => b === 0 ? 0 : a % b]]
  ];
  const level = (n) => {
    if (n === LEVELS.length) return unary();
    let left = level(n + 1);
    for (; ; ) {
      const found2 = LEVELS[n].find(([s]) => take(s));
      if (!found2) return left;
      const a = left, b = level(n + 1), op = found2[1];
      left = (f) => op(a(f), b(f));
    }
  };
  const unary = () => {
    if (take("-")) {
      const a2 = unary();
      return (f) => -a2(f);
    }
    if (take("+")) return unary();
    const a = atom();
    if (!take("^")) return a;
    const b = unary();
    return (f) => Math.pow(a(f), b(f));
  };
  const atom = () => {
    const t = ts[i++];
    if (!t) throw new Error("it stops too early");
    if (t.k === "num") {
      const n = t.n;
      return () => n;
    }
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
    if (at === void 0) throw new Error(`"${t.s}" is not one of the model's names`);
    return (f) => f.v[at];
  };
  const call = (name) => {
    const arity = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : void 0;
    if (!arity) throw new Error(`there is no function called ${name}`);
    need("(");
    const a = [];
    if (!peek(")")) do
      a.push(whole());
    while (take(","));
    need(")");
    if (a.length < arity[0] || a.length > arity[1]) throw new Error(`${name} takes ${arity[0]}${arity[1] > arity[0] ? ` to ${arity[1]}` : ""} value${arity[1] > 1 ? "s" : ""}`);
    const [x, y] = a;
    switch (name) {
      case "min":
        return (f) => {
          let m = Infinity;
          for (const g of a) m = Math.min(m, g(f));
          return m;
        };
      case "max":
        return (f) => {
          let m = -Infinity;
          for (const g of a) m = Math.max(m, g(f));
          return m;
        };
      case "pow":
        return (f) => Math.pow(x(f), y(f));
      case "ln":
        return (f) => {
          const n = x(f);
          return n > 0 ? Math.log(n) : 0;
        };
      case "sqrt":
        return (f) => Math.sqrt(Math.max(0, x(f)));
      // ramp(n, from): 0 until the step from (0 when left out), then up to 1 over n steps, then 1.
      case "ramp":
        return (f) => {
          const n = x(f), since = f.t - (y ? y(f) : 0);
          return since <= 0 ? 0 : n <= 0 ? 1 : Math.min(1, since / n);
        };
      // chance(p): 1 in this step with probability p, else 0.
      case "chance": {
        const s = site();
        return (f) => f.draw(s) < x(f) ? 1 : 0;
      }
      default: {
        const m = Math[name];
        return (f) => m(x(f));
      }
    }
  };
  const whole = () => {
    if (++depth > 40) throw new Error("it is nested too deeply");
    const a = level(0);
    depth--;
    if (!take("?")) return a;
    const b = whole();
    need(":");
    const c = whole();
    return (f) => a(f) ? b(f) : c(f);
  };
  if (ts.length === 0) throw new Error("it is empty");
  if (ts.length > 200) throw new Error("it is too long");
  const fn = whole();
  if (i < ts.length) throw new Error(`"${ts[i].s ?? ts[i].n}" is in the wrong place`);
  return fn;
}
function rampUnsaid(sources) {
  const all2 = sources.map(tokens), is = (t, s) => t?.k === "op" && t.s === s;
  const turns = all2.some((ts) => ts.some((x, i) => x.k === "id" && x.s === "t" && ["<", "<=", ">", ">="].some((s) => is(ts[i + 1], s) || is(ts[i - 1], s))));
  return turns && all2.some((ts) => ts.some((x, i) => {
    if (x.k !== "id" || x.s !== "ramp") return false;
    for (let k = i + 1, depth = 0; k < ts.length; k++) {
      if (is(ts[k], "(")) depth++;
      else if (is(ts[k], ")")) {
        if (--depth === 0) return true;
      } else if (depth === 1 && is(ts[k], ",")) return false;
    }
    return false;
  }));
}
function readable(source, label) {
  const signs = { "*": "\xD7", "/": "\xF7", "-": "\u2212", ">=": "\u2265", "<=": "\u2264", "!=": "\u2260", "==": "=", "&&": "and", "||": "or" };
  let out = "";
  const ts = tokens(source);
  const ifs = /* @__PURE__ */ new Set();
  ts.forEach((t, i) => {
    if (t.k !== "op" || t.s !== "?") return;
    let depth = 0, k = i - 1;
    for (; k >= 0; k--) {
      const o = ts[k];
      if (o.k !== "op") continue;
      if (o.s === ")") depth++;
      else if (o.s === "(") {
        if (depth-- === 0) break;
      } else if (depth === 0 && (o.s === "," || o.s === "?" || o.s === ":")) break;
    }
    ifs.add(k + 1);
  });
  for (const [i, t] of ts.entries()) {
    if (ifs.has(i)) out += `${out === "" || out.endsWith("(") ? "" : " "}if`;
    if (t.k === "op" && (t.s === "?" || t.s === ":")) {
      out += t.s === "?" ? ", then" : ", otherwise";
      continue;
    }
    const s = t.k === "num" ? t.n.toLocaleString("en-US") : t.k === "id" ? t.s === "ramp" ? "build-up over" : t.s === "chance" ? "a chance of" : label(t.s) : signs[t.s] ?? t.s;
    const tight = s === ")" || s === "," || out.endsWith("(") || out === "" || s === "(" && /[a-z]$/.test(out) && t.k === "op" && /\b(min|max|abs|round|floor|ceil|sqrt|exp|ln|pow)$/.test(out);
    out += (tight ? "" : " ") + s;
  }
  return out;
}

// src/language.ts
var WORDS = {
  English: "the of and to is are should we our it in for with that this would i my be have not can on if they what at do from but more take will",
  Spanish: "el la los las de del y que en un una por para con no es son debo deber\xEDamos deber\xEDa nuestro nuestra mi si se lo como m\xE1s pero al sus hay est\xE1 sin quien",
  Portuguese: "o os as do da dos das e em um uma por para com n\xE3o \xE9 s\xE3o devo devemos dever\xEDamos nosso nossa meu minha se mais mas ao h\xE1 est\xE1 sem quem voc\xEA",
  French: "le la les des du de et en un une pour avec ne pas est sont dois devrions devrait notre nos mon ma si se plus mais au aux il y sans qui nous je ce",
  German: "der die das und ist sind ein eine f\xFCr mit nicht soll sollten wir unser unsere mein ich in zu den dem von auf wenn aber mehr es ohne wer sie",
  Italian: "il lo la gli le di del della e che in un una per con non \xE8 sono dovrei dovremmo nostro nostra mio mia se si pi\xF9 ma al ci senza chi",
  Dutch: "de het een en is zijn van voor met niet moet moeten we wij ons onze mijn ik in te op als maar meer zonder wie er dat"
};
var SETS = Object.entries(WORDS).map(([name, words2]) => ({ name, words: new Set(words2.split(" ")) }));
function languageOf(text2) {
  if (/[\u3040-\u30ff]/.test(text2)) return "Japanese";
  if (/[\uac00-\ud7af]/.test(text2)) return "Korean";
  const words2 = text2.toLowerCase().match(/\p{L}+/gu) ?? [];
  const [a, b] = SETS.map((s) => ({ name: s.name, n: words2.filter((w) => s.words.has(w)).length })).sort((x, y) => y.n - x.n);
  return a.n >= 2 && a.n > b.n ? a.name : void 0;
}
var languageFor = (question, details) => languageOf(question) ?? languageOf(details);
function strays(answer, wanted) {
  const got = wanted && languageOf(answer);
  return !!got && got !== wanted;
}

// src/model.ts
var N = 400;
var LIMITS = { doubts: 8, choices: 4, parts: 16, surprises: 12, effects: 6, steps: 120 };
var obj = (v, what) => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error(`${what} must be an object.`);
  return v;
};
var list = (v, what, max, min = 0) => {
  if (v === void 0 || v === null) v = [];
  if (!Array.isArray(v)) throw new Error(`${what} must be a list.`);
  if (v.length < min) throw new Error(`${what} must hold at least ${min}.`);
  if (v.length > max) throw new Error(`${what} may hold at most ${max}.`);
  return v;
};
var text = (v, what, max) => {
  if (typeof v !== "string" || v.trim() === "") throw new Error(`${what} must be a text.`);
  const s = v.replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "\u2026" : s;
};
var maybe = (v, max) => typeof v === "string" && v.trim() !== "" ? v.replace(/\s+/g, " ").trim().slice(0, max) : void 0;
var num = (v, what) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > 1e15) throw new Error(`${what} must be a number.`);
  return n;
};
var formula = (v, what) => {
  const s = typeof v === "number" ? String(v) : v;
  if (typeof s !== "string" || s.trim() === "") throw new Error(`${what} must be a formula.`);
  if (s.length > 600) throw new Error(`${what} is too long.`);
  return s.trim();
};
var units = (r) => {
  const before = maybe(r.before, 6), after = maybe(r.after, 16);
  return { ...before ? { before } : {}, ...after ? { after } : {} };
};
function readSurprise(v, model, what = "The surprise") {
  const r = obj(v, what), label = text(r.label, `${what}'s label`, 48);
  const known = /* @__PURE__ */ new Set(["outcome", ...model.doubts.map((d2) => d2.id), ...(model.choices?.[0]?.set ?? []).map((s) => s.id), ...(model.parts ?? []).map((p) => p.id)]);
  const effects = list(r.effects, `${what}'s effects`, LIMITS.effects, 1).map((e) => {
    const x = obj(e, `An effect of "${label}"`), on = text(x.on, `"on" in "${label}"`, 40);
    if (!known.has(on)) throw new Error(`"${label}" acts on "${on}", which is not a doubt, a setting, a part or "outcome".`);
    const times = x.times === void 0 || x.times === null ? void 0 : num(x.times, `"times" in "${label}"`);
    const plus = x.plus === void 0 || x.plus === null ? void 0 : num(x.plus, `"plus" in "${label}"`);
    if (times === void 0 && plus === void 0) throw new Error(`An effect of "${label}" needs "times" or "plus".`);
    const from = Math.round(clamp(x.from === void 0 || x.from === null ? 1 : num(x.from, `"from" in "${label}"`), 1, model.time.steps));
    const to = Math.round(clamp(x.to === void 0 || x.to === null ? on === "outcome" ? from : model.time.steps : num(x.to, `"to" in "${label}"`), from, model.time.steps));
    return { on, ...times !== void 0 ? { times } : {}, ...plus !== void 0 ? { plus } : {}, from, to };
  });
  return { label, effects };
}
function readModel(v) {
  const r = obj(v, "The model"), names = /* @__PURE__ */ new Set();
  const id = (x, what) => {
    if (typeof x !== "string" || !/^[a-z][a-zA-Z0-9_]{0,39}$/.test(x)) throw new Error(`${what} needs an id of letters, digits and underscores that starts with a small letter.`);
    if (x === "outcome" || BUILT_INS.includes(x) || Object.hasOwn(FUNCTIONS, x)) throw new Error(`"${x}" is a name the formulas already use; call it something else.`);
    if (names.has(x)) throw new Error(`Two things are called "${x}".`);
    names.add(x);
    return x;
  };
  const time = obj(r.time, "time");
  if (!["day", "week", "month", "quarter", "year"].includes(time.unit)) throw new Error('time.unit must be "day", "week", "month", "quarter" or "year".');
  const steps = Math.round(num(time.steps, "time.steps"));
  if (steps < 4 || steps > LIMITS.steps) throw new Error(`time.steps must be from 4 to ${LIMITS.steps}.`);
  const o = obj(r.outcome, "outcome"), g = obj(r.goal, "goal");
  const doubts = list(r.doubts, "doubts", LIMITS.doubts, 1).map((x) => {
    const d2 = obj(x, "A doubt"), did = id(d2.id, "A doubt"), label = text(d2.label, `The label of "${did}"`, 48);
    let [min, max, low, high] = ["min", "max", "low", "high"].map((k) => num(d2[k], `${k} of "${did}"`));
    if (low > high) [low, high] = [high, low];
    min = Math.min(min, low);
    max = Math.max(max, high);
    if (min === max) throw new Error(`"${did}" needs a max above its min.`);
    return { id: did, label, ...units(d2), min, max, low, high, ...d2.whole === true ? { whole: true } : {}, ...maybe(d2.why, 200) ? { why: maybe(d2.why, 200) } : {} };
  });
  const rawChoices = list(r.choices, "choices", LIMITS.choices);
  if (rawChoices.length === 1) throw new Error("choices needs at least two, or leave it out.");
  let keys;
  const choices = rawChoices.map((x) => {
    const c = obj(x, "A choice"), label = text(c.label, "A choice's label", 44);
    const set = list(c.set, `"set" of "${label}"`, 12, 1).map((y) => {
      const s = obj(y, `A setting of "${label}"`);
      const sid = keys ? String(s.id) : id(s.id, `A setting of "${label}"`);
      return { id: sid, label: text(s.label ?? sid, "A setting's label", 72), value: num(s.value, `The value of "${sid}"`), ...units(s) };
    });
    const mine = set.map((s) => s.id);
    if (!keys) keys = mine;
    else if (mine.length !== keys.length || new Set(mine).size !== mine.length || !mine.every((k) => keys.includes(k))) throw new Error(`Every choice must set the same ids: ${keys.join(", ")}.`);
    return { label, set: keys.map((k) => set.find((s) => s.id === k)) };
  });
  const parts = list(r.parts, "parts", LIMITS.parts).map((x) => {
    const p = obj(x, "A part"), pid = id(p.id, "A part");
    return { id: pid, label: text(p.label ?? pid, `The label of "${pid}"`, 48), ...p.start !== void 0 && p.start !== null ? { start: formula(p.start, `The start of "${pid}"`) } : {}, formula: formula(p.formula, `The formula of "${pid}"`) };
  });
  const model = {
    title: text(r.title ?? r.question, "title", 32),
    question: text(r.question, "question", 140),
    time: { unit: time.unit, steps },
    outcome: { label: text(o.label, "outcome.label", 40), ...units(o), better: o.better === "less" ? "less" : "more", start: formula(o.start ?? 0, "outcome.start"), formula: formula(o.formula, "outcome.formula") },
    goal: { value: num(g.value, "goal.value"), name: text(g.name, "goal.name", 28), words: text(g.words ?? g.name, "goal.words", 60) },
    doubts,
    ...choices.length ? { choices } : {},
    ...parts.length ? { parts } : {},
    surprises: []
  };
  model.surprises = list(r.surprises, "surprises", LIMITS.surprises).map((s) => readSurprise(s, model, "A surprise"));
  const notes2 = list(r.notes, "notes", 8).map((n) => text(n, "A note", 240));
  if (notes2.length) model.notes = notes2;
  const run = futures(model, startOf(model));
  const all2 = run.flatMap((f) => [...f.path]);
  if (all2.some((n) => Math.abs(n) > 1e15)) throw new Error("The outcome grows without end. Check the outcome's formula.");
  const wide = futures(model, { ...startOf(model), ranges: Object.fromEntries(doubts.map((d2) => [d2.id, [d2.min, d2.max]])) }).map(end);
  if (wide.every((n) => n === wide[0])) throw new Error("The outcome is the same in every future. Its formula must use the doubts.");
  return model;
}
var startOf = (m) => ({ ranges: Object.fromEntries(m.doubts.map((d2) => [d2.id, [d2.low, d2.high]])), goal: m.goal.value, choice: 0, on: [] });
function fitNow(m, now) {
  const start = startOf(m);
  if (!now) return start;
  for (const d2 of m.doubts) {
    const r = now.ranges?.[d2.id];
    if (Array.isArray(r) && r.length === 2 && r.every(Number.isFinite)) start.ranges[d2.id] = [Math.min(r[0], r[1]), Math.max(r[0], r[1])];
  }
  if (Number.isFinite(now.goal)) start.goal = now.goal;
  start.choice = clamp(Math.floor(Number(now.choice) || 0), 0, Math.max(0, (m.choices?.length ?? 1) - 1));
  start.on = (now.on ?? []).filter((o, k, all2) => m.surprises[o.i] && all2.findIndex((x) => x.i === o.i) === k).map((o) => ({ i: o.i, shift: Math.round(o.shift) || 0 }));
  return start;
}
function bake(m, now) {
  return {
    ...m,
    goal: now.goal === m.goal.value ? m.goal : { value: now.goal, name: "Your goal", words: `end ${m.outcome.better === "less" ? "at or below" : "at or above"} ${show(now.goal, m.outcome)}` },
    doubts: m.doubts.map((d2) => {
      const [low, high] = now.ranges[d2.id];
      return { ...d2, low, high, min: Math.min(d2.min, low), max: Math.max(d2.max, high) };
    })
  };
}
function hash(a, b, c) {
  let h = Math.imul(a + 2654435769, 2246822507) ^ Math.imul(b + 2135587861, 3266489909) ^ Math.imul(c + 374761393, 668265263);
  h = Math.imul(h ^ h >>> 15, 739982445);
  h = Math.imul(h ^ h >>> 12, 695872825);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
var seedOf = (s) => {
  let h = 7;
  for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0;
  return h;
};
var drawn = /* @__PURE__ */ new Map();
function draws(id) {
  let d2 = drawn.get(id);
  if (!d2) {
    const s = seedOf(id), order = Array.from({ length: N }, (_, j) => j).sort((a, b) => hash(s, a, 1) - hash(s, b, 1));
    d2 = new Float64Array(N);
    order.forEach((j, k) => {
      const u = (k + hash(s, j, 2)) / N;
      d2[j] = u < 0.5 ? Math.sqrt(u / 2) : 1 - Math.sqrt((1 - u) / 2);
    });
    drawn.set(id, d2);
  }
  return d2;
}
var lucky = /* @__PURE__ */ new Map();
function luck(j) {
  let l = lucky.get(j);
  if (!l) lucky.set(j, l = Float32Array.from({ length: LIMITS.steps + 1 }, (_, t) => Math.sqrt(-2 * Math.log(1 - hash(j, t, 11))) * Math.cos(2 * Math.PI * hash(j, t, 12))));
  return l;
}
var compiled = /* @__PURE__ */ new WeakMap();
function ready(m) {
  const had = compiled.get(m);
  if (had) return had;
  const names = /* @__PURE__ */ new Map();
  for (const id of [...m.doubts.map((d2) => d2.id), ...(m.choices?.[0]?.set ?? []).map((s) => s.id), ...(m.parts ?? []).map((p) => p.id), "outcome"]) names.set(id, names.size);
  let sites = 0;
  const read2 = (source, what) => {
    try {
      return compile(source, names, () => sites++);
    } catch (e) {
      throw new Error(`The formula of ${what} cannot be read: ${e.message}. It is: ${source}`);
    }
  };
  const r = {
    names,
    out: names.get("outcome"),
    parts: (m.parts ?? []).map((p) => ({ at: names.get(p.id), start: p.start === void 0 ? null : read2(p.start, `the start of ${p.id}`), fn: read2(p.formula, p.id) })),
    start: read2(m.outcome.start, "the outcome's start"),
    fn: read2(m.outcome.formula, "the outcome")
  };
  compiled.set(m, r);
  return r;
}
function span(m, e, shift) {
  const from = clamp(e.from + shift, 1, m.time.steps);
  return [from, e.to >= m.time.steps ? m.time.steps : Math.min(m.time.steps, e.to - e.from + from)];
}
function futures(m, now, choice = now.choice, count = N) {
  const r = ready(m), T = m.time.steps, sets = (m.choices?.[choice]?.set ?? []).map((s) => s.value), D = m.doubts.length;
  const effects = now.on.flatMap(({ i, shift }) => m.surprises[i].effects.map((e) => {
    const [from, to] = span(m, e, shift);
    return { at: r.names.get(e.on), times: e.times ?? 1, plus: e.plus ?? 0, from, to };
  }));
  const inputs = effects.filter((e) => e.at < D + sets.length), later = effects.filter((e) => e.at >= D + sets.length);
  const base = new Float64Array(D + sets.length);
  const all2 = [];
  for (let j = 0; j < count; j++) {
    const u = m.doubts.map((d2) => draws(d2.id)[j]);
    const x = m.doubts.map((d2, k) => {
      const [a, b] = now.ranges[d2.id], v = a + (b - a) * u[k];
      return d2.whole ? Math.round(v) : v;
    });
    x.forEach((v, k) => {
      base[k] = v;
    });
    sets.forEach((v, k) => {
      base[D + k] = v;
    });
    const f = { v: new Float64Array(r.names.size), t: 0, steps: T, luck: 0, draw: (s) => hash(j, f.t, 100 + s) }, luckOf = luck(j);
    f.v.set(base);
    for (const p of r.parts) if (p.start) f.v[p.at] = sane(p.start(f), 0);
    const path = new Float64Array(T + 1);
    f.v[r.out] = path[0] = sane(r.start(f), 0);
    for (let t = 1; t <= T; t++) {
      f.t = t;
      f.luck = luckOf[t];
      f.v.set(base);
      for (const e of inputs) if (t >= e.from && t <= e.to) f.v[e.at] = f.v[e.at] * e.times + e.plus;
      const settle = (at, v) => {
        let n = sane(v, f.v[at]);
        for (const e of later) if (e.at === at && t >= e.from && t <= e.to) n = n * e.times + e.plus;
        f.v[at] = n;
      };
      for (const p of r.parts) settle(p.at, p.fn(f));
      settle(r.out, r.fn(f));
      path[t] = f.v[r.out];
    }
    all2.push({ u, x, path });
  }
  return all2;
}
var sane = (n, instead) => Number.isFinite(n) ? n : instead;
var end = (f) => f.path[f.path.length - 1];
var good = (m, goal, v) => m.outcome.better === "less" ? v <= goal : v >= goal;
var odds = (m, goal, fs2) => share(m, goal, fs2.map(end));
function share(m, goal, ends) {
  const n = ends.filter((v) => good(m, goal, v)).length / ends.length * 100;
  return n > 0 && n < 1 ? 1 : n > 99 && n < 100 ? 99 : Math.round(n);
}
function middle(fs2) {
  const e = fs2.map(end).sort((a, b) => a - b), at = (q) => e[Math.min(e.length - 1, Math.floor(q * e.length))];
  return { low: at(0.25), mid: at(0.5), high: at(0.75) };
}
var held = (m, now) => m.doubts.map((_, k) => holdOne(m, now, k));
function holdOne(m, now, k) {
  const { id } = m.doubts[k], [a, b] = now.ranges[id], at = (v) => futures(m, { ...now, ranges: { ...now.ranges, [id]: [v, v] } }).map(end), low = at(a);
  return { low, high: a === b ? low : at(b) };
}
function swings(m, goal, h) {
  const mean = (e) => e.reduce((t, v) => t + v, 0) / e.length;
  return h.map(({ low, high }) => ({ low: share(m, goal, low), high: share(m, goal, high), moves: Math.abs(mean(high) - mean(low)) }));
}
var sways = (s) => Math.abs(s.high - s.low) >= 4;
function mattersMost(s) {
  const by = s.some(sways) ? (x) => Math.abs(x.high - x.low) : (x) => x.moves, most = Math.max(...s.map(by));
  return most > 0 ? s.findIndex((x) => by(x) === most) : -1;
}
var clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function show(v, unit = {}) {
  const a = Math.abs(v);
  const n = a >= 999500 ? `${trim(a / 1e6, a >= 1e7 ? 0 : 1)}M` : a >= 9950 ? `${trim(a / 1e3, a >= 99950 ? 0 : 1)}k` : a >= 100 ? Math.round(a).toLocaleString("en-US") : trim(a, a >= 10 ? 1 : 2);
  const after = unit.after ? /^[\p{L}]/u.test(unit.after) ? ` ${unit.after}` : unit.after : "";
  return `${v < 0 && n !== "0" ? "\u2212" : ""}${unit.before ?? ""}${n}${after}`;
}
var trim = (n, digits) => String(Number(n.toFixed(digits)));
function niceStep(range2, parts = 100) {
  const raw = Math.max(range2, 1e-9) / parts, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}
var snap = (v, step) => Number((Math.round(v / step) * step).toPrecision(12));
var stepOf = (d2) => d2.whole ? 1 : niceStep(d2.max - d2.min, 150);
var COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
function length(m, steps = m.time.steps) {
  let { unit } = m.time, n = steps;
  if (unit === "month" && n >= 12 && n % 12 === 0) {
    unit = "year";
    n /= 12;
  }
  if (unit === "quarter" && n % 4 === 0) {
    unit = "year";
    n /= 4;
  }
  return `${COUNT[n] ?? n} ${unit}${n === 1 ? "" : "s"}`;
}
function goalWords(m, goal) {
  if (goal !== m.goal.value) return ` end ${m.outcome.better === "less" ? "at or below" : "at or above"} ${show(goal, m.outcome)} after ${length(m)}`;
  const other = (languageOf(m.question) ?? languageOf(m.goal.words) ?? "English") !== "English";
  return other ? `, after ${length(m)}: \u201C${m.goal.words}\u201D` : ` ${m.goal.words} after ${length(m)}`;
}
function story(m, now, f) {
  const lower = (s) => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
  const facts = m.doubts.map((d2, k) => `${lower(d2.label)} ${show(f.x[k], d2)}`).join(", ");
  const unit = m.time.unit, last = end(f), ok = good(m, now.goal, last);
  const worst = m.outcome.better === "less" ? Math.max(...f.path) : Math.min(...f.path), when = f.path.indexOf(worst);
  const reached = f.path.findIndex((v, t) => t > 0 && good(m, now.goal, v));
  const low = when > 0 && when < f.path.length - 1 ? `It is at its worst in ${unit} ${when}, at ${show(worst, m.outcome)}. ` : "";
  const first = good(m, now.goal, f.path[0]) ? "" : reached > 0 ? ok ? `It reaches your goal in ${unit} ${reached}` : `It touches your goal in ${unit} ${reached}, slips back` : "It never reaches your goal";
  return `In this future: ${facts}. ${low}${first ? `${first} and ends at` : "It ends at"} ${show(last, m.outcome)}.`;
}

// src/examples.ts
var EXAMPLES = [
  { id: "example-cafe", model: readModel({
    title: "Second caf\xE9",
    question: "Should I open a second caf\xE9?",
    time: { unit: "month", steps: 24 },
    outcome: { label: "Money made so far", before: "$", better: "more", start: "-upfront", formula: "outcome + sales - bills" },
    goal: { value: 0, name: "Break even", words: "have earned it all back" },
    choices: [
      { label: "Full caf\xE9", set: [{ id: "upfront", label: "Money to open", value: 6e4, before: "$" }, { id: "size", label: "Of those customers, it can serve", value: 100, after: "%" }, { id: "running", label: "Of those costs, it has", value: 100, after: "%" }] },
      { label: "Takeaway window", set: [{ id: "upfront", label: "Money to open", value: 18e3, before: "$" }, { id: "size", label: "Of those customers, it can serve", value: 55, after: "%" }, { id: "running", label: "Of those costs, it has", value: 50, after: "%" }] }
    ],
    doubts: [
      { id: "customers", label: "Customers a day", min: 40, max: 260, low: 90, high: 170, whole: true, why: "Your first caf\xE9 is the best guide, but a new street is a new street." },
      { id: "spend", label: "They spend", before: "$", min: 3, max: 14, low: 6, high: 9, why: "Coffee alone is near the low end, coffee and lunch near the high end." },
      { id: "costs", label: "Costs a month", before: "$", min: 8e3, max: 3e4, low: 16500, high: 21500, why: "Rent, wages, and what you sell." },
      { id: "fill", label: "Months until it fills up", min: 1, max: 18, low: 3, high: 12, whole: true, why: "Regulars take time to find." }
    ],
    parts: [
      { id: "sales", label: "Sales a month", formula: "customers * size / 100 * ramp(fill) * max(0, 1 + 0.1 * luck) * 26 * spend" },
      { id: "bills", label: "Bills a month", formula: "costs * running / 100" }
    ],
    surprises: [
      { label: "A rival opens next door", effects: [{ on: "customers", times: 0.8, from: 7 }] },
      { label: "Costs go up 15%", effects: [{ on: "costs", times: 1.15, from: 9 }] },
      { label: "The street is dug up", effects: [{ on: "customers", times: 0.45, from: 4, to: 7 }] },
      { label: "I raise prices 8%", effects: [{ on: "spend", times: 1.08, from: 3 }] }
    ],
    notes: ["Open 26 days a month.", "Sales wobble by about a tenth from month to month."]
  }) },
  { id: "example-thesis", model: readModel({
    title: "Thesis by June",
    question: "Will I finish my thesis if I keep my job?",
    time: { unit: "week", steps: 26 },
    outcome: { label: "Finished pages", after: "pages", better: "more", start: "40", formula: "outcome + written" },
    goal: { value: 200, name: "Thesis done", words: "have all 200 pages" },
    choices: [
      { label: "Keep working full time", set: [{ id: "extra", label: "Extra writing days a week", value: 0 }] },
      { label: "Drop to four days", set: [{ id: "extra", label: "Extra writing days a week", value: 1 }] }
    ],
    doubts: [
      { id: "days", label: "Writing days a week", min: 1, max: 7, low: 2, high: 4, why: "Evenings and weekends that really happen, not the ones you plan." },
      { id: "pages", label: "Pages on a good day", min: 0.5, max: 6, low: 1.5, high: 4 },
      { id: "cut", label: "Cut when you revise", after: "%", min: 0, max: 60, low: 10, high: 30, whole: true, why: "Most drafts lose a tenth to a third." },
      { id: "warm", label: "Weeks to get going", min: 0, max: 10, low: 1, high: 5, whole: true }
    ],
    parts: [{ id: "written", label: "Pages kept a week", formula: "(days + extra) * pages * (1 - cut / 100) * ramp(warm) * max(0, 1 + 0.35 * luck)" }],
    surprises: [
      { label: "I'm ill for two weeks", effects: [{ on: "written", times: 0, from: 10, to: 11 }] },
      { label: "My advisor wants a chapter redone", effects: [{ on: "outcome", plus: -25, from: 16 }] },
      { label: "I go on a writing retreat", effects: [{ on: "days", plus: 3, from: 8, to: 9 }] },
      { label: "I can reuse my conference paper", effects: [{ on: "outcome", plus: 22, from: 5 }] }
    ],
    notes: ["You already have 40 pages that will stay."]
  }) },
  { id: "example-clinic", model: readModel({
    title: "Our own scanner",
    question: "Should our clinic get its own scanner?",
    time: { unit: "month", steps: 36 },
    outcome: { label: "Money made so far", before: "$", better: "more", start: "-upfront", formula: "outcome + fees - bills" },
    goal: { value: 0, name: "Pays for itself", words: "see it pay for itself" },
    choices: [
      { label: "Buy it", set: [{ id: "upfront", label: "Paid on day one", value: 18e4, before: "$" }, { id: "lease", label: "Lease a month", value: 0, before: "$" }] },
      { label: "Lease it", set: [{ id: "upfront", label: "Paid on day one", value: 2e4, before: "$" }, { id: "lease", label: "Lease a month", value: 5600, before: "$" }] }
    ],
    doubts: [
      { id: "scans", label: "Scans a week", min: 5, max: 70, low: 16, high: 38, whole: true, why: "Count the ones you refer out today, then ask how many would stay." },
      { id: "fee", label: "Paid per scan", before: "$", min: 80, max: 300, low: 140, high: 190 },
      { id: "costs", label: "Running cost a month", before: "$", min: 4e3, max: 22e3, low: 9500, high: 14e3, why: "Staff, service contract, space." },
      { id: "fill", label: "Months until it is busy", min: 1, max: 18, low: 2, high: 8, whole: true }
    ],
    parts: [
      { id: "fees", label: "Fees a month", formula: "scans * ramp(fill) * max(0, 1 + 0.12 * luck) * 4.3 * fee" },
      { id: "bills", label: "Bills a month", formula: "costs + lease" }
    ],
    surprises: [
      { label: "The hospital gets one too", effects: [{ on: "scans", times: 0.75, from: 12 }] },
      { label: "It breaks for three months", effects: [{ on: "scans", times: 0, from: 14, to: 16 }] },
      { label: "Insurers cut the fee 10%", effects: [{ on: "fee", times: 0.9, from: 10 }] },
      { label: "A second doctor joins", effects: [{ on: "scans", times: 1.25, from: 9 }] }
    ]
  }) },
  { id: "example-hire", model: readModel({
    title: "First employee",
    question: "Should I hire my first employee?",
    time: { unit: "month", steps: 18 },
    outcome: { label: "Money made so far", before: "$", better: "more", start: "-8000", formula: "outcome + billed - salary" },
    goal: { value: 0, name: "Break even", words: "leave me better off" },
    doubts: [
      { id: "days", label: "Days I can bill for them", min: 2, max: 22, low: 8, high: 17, whole: true, why: "Each month, once they are up to speed." },
      { id: "rate", label: "Day rate", before: "$", min: 200, max: 1e3, low: 420, high: 620 },
      { id: "salary", label: "Salary and costs a month", before: "$", min: 3e3, max: 9e3, low: 4800, high: 6200 },
      { id: "busy", label: "Months until they are busy", min: 1, max: 12, low: 2, high: 7, whole: true }
    ],
    parts: [{ id: "billed", label: "Billed a month", formula: "days * ramp(busy) * max(0, 1 + 0.15 * luck) * rate" }],
    surprises: [
      { label: "My best client leaves", effects: [{ on: "days", times: 0.65, from: 6 }] },
      { label: "They quit in month nine", effects: [{ on: "billed", times: 0, from: 9, to: 12 }, { on: "salary", times: 0.2, from: 9, to: 12 }, { on: "outcome", plus: -4e3, from: 12 }] },
      { label: "A slow quarter", effects: [{ on: "days", times: 0.5, from: 4, to: 6 }] },
      { label: "I raise my rate 8%", effects: [{ on: "rate", times: 1.08, from: 4 }] }
    ],
    notes: ["$8,000 to find them and set them up."]
  }) }
];

// src/store.ts
var MAX = 60;
var KEY = "d:";
var LAST = "last";
var SEEDED = "seeded";
var EVENT = "decision-changed";
var state = () => window.lobby.state;
var json = (v) => JSON.parse(JSON.stringify(v));
function revive(v) {
  try {
    const d2 = v, model = readModel(d2.model);
    let before;
    try {
      if (d2.before) {
        const m = readModel(d2.before.model);
        before = { model: m, now: fitNow(m, d2.before.now) };
      }
    } catch {
    }
    return {
      id: String(d2.id),
      ...d2.example ? { example: true } : {},
      created: Number(d2.created) || 0,
      changed: Number(d2.changed) || 0,
      model,
      now: fitNow(model, d2.now),
      talk: (Array.isArray(d2.talk) ? d2.talk : []).filter((l) => l && typeof l.text === "string").map((l) => ({ who: l.who === "you" ? "you" : "agent", text: l.text, at: Number(l.at) || 0 })),
      ...before ? { before } : {}
    };
  } catch {
    return null;
  }
}
async function readAll() {
  if (!await state().get(SEEDED)) {
    for (const e of EXAMPLES) await state().set(KEY + e.id, json(fromExample(e)));
    await state().set(SEEDED, true);
  }
  const all2 = await Promise.all((await state().keys()).filter((k) => k.startsWith(KEY)).map((k) => state().get(k)));
  const order = EXAMPLES.map((e) => e.id);
  return all2.map(revive).filter((d2) => d2 !== null).sort((a, b) => Number(!!a.example) - Number(!!b.example) || (a.example ? order.indexOf(a.id) - order.indexOf(b.id) : b.created - a.created));
}
var fromExample = (e) => ({ id: e.id, example: true, created: 0, changed: 0, model: e.model, now: startOf(e.model), talk: [] });
async function read(id) {
  return revive(await state().get(KEY + id));
}
async function save(d2, from) {
  d2.changed = Date.now();
  d2.talk = d2.talk.slice(-30);
  await state().set(KEY + d2.id, json(d2));
  tell(d2.id, from);
}
async function add(model, from, talk = []) {
  if ((await state().keys()).filter((k) => k.startsWith(KEY)).length >= MAX) throw new Error(`The lab holds ${MAX} decisions. Delete one first.`);
  const at = Date.now(), d2 = { id: `${at.toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, "0")}`, created: at, changed: at, model, now: startOf(model), talk };
  await save(d2, from);
  return d2;
}
async function remove(id, from) {
  await state().remove(KEY + id);
  tell(id, from);
}
var lastOpened = async () => await state().get(LAST);
async function setLast(id, from) {
  await state().set(LAST, id);
  tell(id, from);
}
function tell(id, from) {
  void window.lobby.events?.publish(EVENT, { id, from }).catch(() => void 0);
}
function onChanged(cb) {
  window.lobby.events?.on("what-if-lab", EVENT, (e) => {
    const d2 = e;
    cb(String(d2?.id), String(d2?.from));
  });
}
function results(d2) {
  const { model: m, now } = d2, fs2 = futures(m, now), s = swings(m, now.goal, held(m, now)), mid = middle(fs2), most = mattersMost(s);
  return {
    odds_in_100: odds(m, now.goal, fs2),
    goal: `${m.outcome.label} ${m.outcome.better === "less" ? "at or below" : "at or above"} ${show(now.goal, m.outcome)} after ${length(m)}`,
    middle_half_ends_between: [show(mid.low, m.outcome), show(mid.high, m.outcome)],
    ...m.choices ? { choices: m.choices.map((c, i) => ({ label: c.label, odds_in_100: odds(m, now.goal, futures(m, now, i)), chosen: i === now.choice })) } : {},
    matters_most: most < 0 ? null : m.doubts[most].label,
    doubts: m.doubts.map((x, k) => ({ id: x.id, label: x.label, low: now.ranges[x.id][0], high: now.ranges[x.id][1], odds_if_low: s[k].moves ? s[k].low : null, odds_if_high: s[k].moves ? s[k].high : null })),
    surprises: m.surprises.map((x, i) => ({ label: x.label, thrown_in: now.on.some((o) => o.i === i) }))
  };
}
function asText(d2) {
  const r = results(d2), m = d2.model;
  return [
    m.question,
    `${r.odds_in_100} in 100 futures reach the goal: ${r.goal}.`,
    `Half of them end between ${r.middle_half_ends_between[0]} and ${r.middle_half_ends_between[1]}.`,
    ...r.choices ? ["", ...r.choices.map((c) => `${c.label}: ${c.odds_in_100} in 100`)] : [],
    "",
    "Not sure about:",
    ...m.doubts.map((x) => `- ${x.label}: ${show(d2.now.ranges[x.id][0], x)} to ${show(d2.now.ranges[x.id][1], x)}${x.label === r.matters_most ? " (matters most)" : ""}`),
    ...d2.now.on.length ? ["", "What happens along the way:", ...d2.now.on.map((o) => `- ${m.surprises[o.i].label}`)] : [],
    "",
    "Worked out from these guesses in What-if lab. It is not a forecast."
  ].join("\n");
}
function putSurprise(d2, s) {
  let i = d2.model.surprises.findIndex((x) => x.label.toLowerCase() === s.label.toLowerCase());
  const surprises = [...d2.model.surprises];
  if (i < 0) {
    if (surprises.length >= 12) throw new Error("This decision has 12 surprises already.");
    i = surprises.push(s) - 1;
  } else surprises[i] = s;
  d2.model = { ...d2.model, surprises };
  d2.now = { ...d2.now, on: [...d2.now.on.filter((o) => o.i !== i), { i, shift: 0 }] };
}
function serveTools(from) {
  const found2 = async (id) => {
    const d2 = await read(String(id));
    if (!d2) throw new Error("There is no decision with that id. Call list_decisions.");
    return d2;
  };
  const serve = (name, run) => document.modelContext.registerTool({
    name,
    // Lobby hides why a call failed, so what the agent can put right is an answer, not an error.
    execute: async (input) => {
      try {
        return await run(input);
      } catch (e) {
        return { ok: false, problem: e instanceof Error ? e.message : String(e) };
      }
    }
  });
  serve("create_decision", async (input) => {
    const d2 = await add(readModel(input), from);
    await setLast(d2.id, from);
    return { ok: true, id: d2.id, ...results(d2) };
  });
  serve("list_decisions", async () => ({
    decisions: (await readAll()).filter((d2) => !d2.example).map((d2) => ({ id: d2.id, question: d2.model.question, odds_in_100: odds(d2.model, d2.now.goal, futures(d2.model, d2.now)), changed: new Date(d2.changed).toISOString() }))
  }));
  serve("get_decision", async ({ id }) => {
    const d2 = await found2(id);
    return { ok: true, id: d2.id, question: d2.model.question, ...results(d2), model: bake(d2.model, d2.now) };
  });
  serve("add_surprise", async ({ id, label, effects }) => {
    const d2 = await found2(id), was2 = results(d2).odds_in_100;
    putSurprise(d2, readSurprise({ label, effects }, d2.model));
    await save(d2, from);
    return { ok: true, odds_before: was2, ...results(d2) };
  });
  serve("set_doubt", async ({ id, doubt, low, high }) => {
    const d2 = await found2(id), was2 = results(d2).odds_in_100;
    setRange(d2, String(doubt), Number(low), Number(high));
    await save(d2, from);
    return { ok: true, odds_before: was2, ...results(d2) };
  });
}
function setRange(d2, id, low, high) {
  const x = d2.model.doubts.find((y) => y.id === id);
  if (!x) throw new Error(`There is no doubt "${id}". There are: ${d2.model.doubts.map((y) => y.id).join(", ")}.`);
  if (![low, high].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e15)) throw new Error("low and high must be numbers.");
  const lo = Math.min(low, high), hi = Math.max(low, high);
  if (lo < x.min || hi > x.max) d2.model = { ...d2.model, doubts: d2.model.doubts.map((y) => y === x ? { ...x, min: Math.min(x.min, lo), max: Math.max(x.max, hi) } : y) };
  d2.now = { ...d2.now, ranges: { ...d2.now.ranges, [id]: [lo, hi] } };
}

// src/agent.ts
var SHAPE = `A model is JSON of this shape:
{
  "title": "Second caf\xE9",                      // at most 32 characters
  "question": "Should I open a second caf\xE9?",  // in the person's own voice
  "time": { "unit": "month", "steps": 24 },    // unit: day, week, month, quarter or year; 4 to 120 steps
  "outcome": { "label": "Money made so far", "before": "$", "after": "", "better": "more", "start": "-upfront", "formula": "outcome + sales - bills" },
  "goal": { "value": 0, "name": "Break even", "words": "have earned it all back" },
  "choices": [
    { "label": "Full caf\xE9", "set": [{ "id": "upfront", "label": "Money to open", "before": "$", "value": 60000 }, { "id": "size", "label": "Of those customers, it can serve", "after": "%", "value": 100 }] },
    { "label": "Takeaway window", "set": [{ "id": "upfront", "label": "Money to open", "before": "$", "value": 18000 }, { "id": "size", "label": "Of those customers, it can serve", "after": "%", "value": 55 }] }
  ],
  "doubts": [
    { "id": "customers", "label": "Customers a day", "min": 40, "max": 260, "low": 90, "high": 170, "whole": true, "why": "Your first caf\xE9 is the best guide." },
    { "id": "spend", "label": "They spend", "before": "$", "min": 3, "max": 14, "low": 6, "high": 9 },
    { "id": "costs", "label": "Costs a month", "before": "$", "min": 8000, "max": 30000, "low": 16500, "high": 21500, "why": "Rent, wages and stock." },
    { "id": "fill", "label": "Months until it fills up", "min": 1, "max": 18, "low": 3, "high": 12, "whole": true }
  ],
  "parts": [
    { "id": "sales", "label": "Sales a month", "formula": "customers * size / 100 * ramp(fill) * max(0, 1 + 0.1 * luck) * 26 * spend" },
    { "id": "bills", "label": "Bills a month", "formula": "costs" }
  ],
  "surprises": [
    { "label": "A rival opens next door", "effects": [{ "on": "customers", "times": 0.8, "from": 7 }] },
    { "label": "The street is dug up", "effects": [{ "on": "customers", "times": 0.45, "from": 4, "to": 7 }] },
    { "label": "I win a grant", "effects": [{ "on": "outcome", "plus": 10000, "from": 6 }] }
  ],
  "notes": ["Open 26 days a month."]
}
How it is worked out: 400 futures are drawn. In each, every doubt falls somewhere between its low and high and stays there. Then, for each step t from 1 to steps, each part's formula is worked out in order, and then the outcome's.
- outcome: the one number the goal is about, whatever fits the decision: money, pages, kilos, days, members, points. "better" is "more" or "less". Give it a unit ("before" or "after") so its numbers can be read alone. "start" is its formula before step 1. In a formula, "outcome" is its value at the step before, so a running total is "outcome + ...".
- goal.words finishes the sentence "44 in 100 futures ...", with a plural verb, and names no length of time. Choose a goal the ways to go can really differ on: one that doing nothing always meets, such as "still have the savings I have today" when staying put adds to them, tells them nothing: aim higher. goal.name is a label of at most 28 characters for the line on the chart.
- doubts: 3 to 5 things the person cannot know yet and that really decide it. low and high are an honest range, wide when little is known; min and max are the ends of its slider, well past them. Any number you guess yourself belongs here, where they can drag it, and not inside a formula. "why" is one short sentence on where the range comes from. "before" and "after" are the unit ("$", "%", "kg"). A percentage is a number from 0 to 100, so divide it by 100 in the formula.
- Keep to what they said. "Keep my job" means the whole job at its whole pay. Never cut, halve or stretch a fact they gave, and never add a condition they did not mention.
- choices: 2 to 4 ways to go, only when the person is weighing ways that differ in numbers; doing nothing may be one. The first is the one their question asks about, since the lab opens on it. Its label is at most 28 characters. Settings are amounts a person can picture (hours a week, months, a share), never a yes/no switch. Every choice sets the same ids. Leave choices out otherwise.
- parts: named steps on the way, so the sums can be read. A part may have a "start" formula; its own name, or a later part's, means the value at the step before.
- surprises: 4 to 6 things that could really happen, good and bad, each on a doubt, a setting, a part or "outcome": times and/or plus, from a step, to a step (left out: to the end; for "outcome", once). The effect must be the size of what the label says: one hard song out of twelve does not make all twelve harder, and an extra rehearsal a week is a whole one.
- Formulas hold numbers, the ids above, t (the step), steps, luck (a new random number each step, mean 0, spread 1), + - * / % ^, comparisons, && || and ? :, and min, max, abs, round, floor, ceil, sqrt, exp, ln, pow, ramp(n, from) (0 until step from, then up to 1 over n steps; from is 0 when left out, so give it when something starts later, such as work that builds up only once they leave their job) and chance(p) (1 with probability p in this step, else 0). Nothing else.
- Every label is short, at most 40 characters, and in plain words the person would use, in the language they wrote in. No jargon.
- Check the units: a cost per month in a model with weekly steps must be divided.`;
var CREATE = `Someone is weighing a decision, told in their own words in the data below. Turn it into a model that a tool called What-if lab can play out as hundreds of possible futures.

${SHAPE}

Use every number they give. Where they give none, use what is usual for a case like theirs, keep the range wide, and say in "why" that it is a guess. Before you answer, work one middling future through in your head, and make sure the sums give a believable size. The odds should come out as they come out: do not steer them.

Do not use any tools and do not ask anything back. Answer with the model's JSON and nothing else.`;
var CHANGE = `Someone is using a tool called What-if lab, which plays a decision out as hundreds of possible futures. The data below holds the decision's model as they have it set now, what it says, the last things said, and what they just wrote to you.

${SHAPE}

Do what they ask, and answer with JSON and nothing else, as one of these:
- They name something that could happen: { "say": "...", "surprise": { "label": "...", "effects": [...] } }
- They correct or add to the model (a number they know, a doubt that is missing, another way to go, another goal, a longer time): { "say": "...", "model": { ...the whole model, with the change... } }. Leave everything they did not mention as it is, ids included.
- They ask something: { "say": "..." }, answered from the model and what it says. When you compare odds, use only odds given in the data: never make one up.
"say" is one to three short sentences in plain words, in their language, telling them what you did or the answer. They can drag the doubts, and click the numbers under the way to go to change its settings. Do not state new odds in it: the tool works them out and shows them.
Do not use any tools and do not ask anything back.`;
function jsonIn(answer) {
  const a = answer.indexOf("{"), b = answer.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("There is no JSON in the answer.");
  try {
    return JSON.parse(answer.slice(a, b + 1));
  } catch (e) {
    throw new Error(`The JSON cannot be read: ${e.message}`);
  }
}
function inLanguage(prompt, data, language) {
  const own = "Your settings, your instructions and the person's name say nothing about the language to write in.";
  return language ? { prompt: `${prompt}

${own} Write every text in the JSON in ${language}. Keep its keys and ids in English.`, data: `${data}

Language of the answer: ${language}` } : { prompt: `${prompt}

${own} Write every text in the JSON in the language of what they wrote. Keep its keys and ids in English.`, data };
}
var inRight = (texts, language) => {
  if (strays(texts.filter(Boolean).join(" "), language)) throw new Error(`The texts are in the wrong language. Write them in ${language} only.`);
};
function inTime() {
  let asked = false;
  return (m) => {
    if (asked || !rampUnsaid([...(m.parts ?? []).map((p) => p.formula), m.outcome.formula])) return;
    asked = true;
    throw new Error("Something in the sums changes at a step (a comparison with t), but a ramp(n) counts from step 1. Go through every way to go, before and after that step. Does each formula that should change there change there? Someone who still has a job, say, has only a part of their time for other work until they leave. And where a build-up starts at that step, write ramp(n, from) and keep what already ran before it apart, for example (t <= keep ? side : side + (1 - side) * ramp(fill, keep)). Where it really does start at step 1, write ramp(n, 0).");
  };
}
var textsOf = (m) => [m.question, m.goal.words, ...m.doubts.flatMap((d2) => [d2.label, d2.why]), ...(m.choices ?? []).map((c) => c.label), ...m.surprises.map((s) => s.label), ...m.notes ?? []];
function namedSoFar(answer) {
  const at = answer.indexOf('"doubts"');
  if (at < 0) return [];
  const out = [...answer.slice(at).matchAll(/"label"\s*:\s*("(?:[^"\\]|\\.)*")/g)].map((m) => {
    try {
      return JSON.parse(m[1]);
    } catch {
      return "";
    }
  });
  return [...new Set(out.filter(Boolean))];
}
function ask(prompt, data, read2, onText) {
  let taskId = null, cancelled = false;
  const turn = (start) => new Promise((resolve) => {
    let text2 = "", message2 = -1;
    start((e) => {
      if (e.type === "text") {
        const n = e.message ?? 0;
        if (n > message2) {
          message2 = n;
          text2 = "";
        }
        if (n === message2) text2 += e.text ?? "";
        onText(text2);
      } else if (e.type === "done") resolve(e.outcome === "completed" ? { ok: true, text: text2 } : { ok: false, reason: e.reason ?? "Your agent stopped before it finished. Try again." });
    }).then((s) => {
      if (!s.ok) return resolve({ ok: false, reason: s.reason });
      taskId = s.taskId;
      if (cancelled) void window.lobby.agent.cancel(s.taskId);
    }, (e) => resolve({ ok: false, reason: e instanceof Error ? e.message : String(e) }));
  });
  const work2 = async () => {
    let got = await turn((on) => window.lobby.agent.run({ prompt, data, keep: true }, on));
    for (let again = 0; ; again++) {
      if (cancelled) return { ok: false, reason: "Stopped.", cancelled: true };
      if (!got.ok) return got;
      try {
        return { ok: true, ...read2(jsonIn(got.text)) };
      } catch (e) {
        if (again === 2 || !taskId) return { ok: false, reason: `Your agent's answer could not be used. ${e.message} Try again, or say it another way.` };
        const why = e.message, id = taskId;
        got = await turn((on) => window.lobby.agent.followUp(id, { prompt: "What-if lab could not use that answer; the data says why. Answer again with the whole corrected JSON and nothing else.", data: why }, on));
      }
    }
  };
  const done = work2().finally(() => {
    if (taskId) void window.lobby.agent.end(taskId).catch(() => void 0);
  });
  return { done, cancel: () => {
    cancelled = true;
    if (taskId) void window.lobby.agent.cancel(taskId);
  } };
}
function askForModel(words2, onText) {
  const language = languageFor(words2, ""), timed = inTime(), a = inLanguage(CREATE, `The decision, in their words:
${words2}`, language);
  return ask(a.prompt, a.data, (v) => {
    const model = readModel(v?.model ?? v);
    inRight(textsOf(model), language);
    timed(model);
    return { model, say: "" };
  }, onText);
}
function askAbout(d2, words2, onText) {
  const model = bake(d2.model, d2.now), { surprises, choices, ...says } = results(d2);
  const data = [
    `The model:
${JSON.stringify(model)}`,
    `What it says now:
${JSON.stringify({ ...says, choices, surprises_thrown_in: surprises.filter((s) => s.thrown_in).map((s) => s.label) })}`,
    ...d2.talk.length ? [`The last things said:
${d2.talk.slice(-6).map((l) => `${l.who === "you" ? "They" : "You"}: ${l.text}`).join("\n")}`] : [],
    `What they just wrote:
${words2}`
  ].join("\n\n");
  let first = "";
  const language = languageFor(words2, d2.model.question), timed = inTime(), a = inLanguage(CHANGE, data, language);
  return ask(a.prompt, a.data, (v) => {
    const r = v;
    let say2 = typeof r?.say === "string" ? r.say.trim().slice(0, 900) : "";
    inRight([say2], language);
    say2 = first ||= say2;
    if (r?.model) {
      const changed2 = readModel(r.model);
      if (JSON.stringify([changed2.parts, changed2.outcome]) !== JSON.stringify([model.parts, model.outcome])) timed(changed2);
      return { model: changed2, say: say2 };
    }
    if (r?.surprise) return { surprise: readSurprise(r.surprise, model), say: say2 };
    if (!say2) throw new Error('The answer needs "say", and "surprise" or "model" when something changes.');
    return { say: say2 };
  }, onText);
}

// src/chart.ts
var still = matchMedia("(prefers-reduced-motion: reduce)");
function rangeOf(fs2, goal) {
  const lows = fs2.map((f) => Math.min(...f.path)).sort((a, b) => a - b), highs = fs2.map((f) => Math.max(...f.path)).sort((a, b) => a - b), cut = Math.floor(fs2.length * 0.012);
  let lo = Math.min(lows[cut], goal), hi = Math.max(highs[highs.length - 1 - cut], goal);
  const allLo = Math.min(lo, lows[0]), allHi = Math.max(hi, highs[highs.length - 1]);
  if (allHi - allLo < (hi - lo) * 1.35) {
    lo = allLo;
    hi = allHi;
  }
  if (hi - lo < 1e-9) {
    lo -= 1;
    hi += 1;
  }
  const room = (hi - lo) * 0.06;
  return [lo - room, hi + room];
}
var Chart = class {
  constructor(canvas, bare = false) {
    this.canvas = canvas;
    this.bare = bare;
    new ResizeObserver(() => this.draw()).observe(canvas);
    matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => this.draw());
  }
  view = null;
  hot = -1;
  /** Room kept free above the lines, for the flags of what was thrown in. */
  headroom = 0;
  onDraw = () => void 0;
  m = null;
  goal = 0;
  fs = [];
  from = [];
  at = [];
  range = [0, 1];
  fromRange = [0, 1];
  atRange = [0, 1];
  began = 0;
  lasts = 0;
  /** How far along the time axis the lines have grown, from 0 to 1. */
  grown = 1;
  growing = false;
  frame = 0;
  /** Shows these futures. "grow" draws them from today outwards, "move" eases there, "now" jumps (while a hand drags). */
  set(m, goal, fs2, range2, how) {
    const same = this.at.length === fs2.length && this.at[0]?.length === fs2[0].path.length;
    this.m = m;
    this.goal = goal;
    this.fs = fs2;
    this.from = same ? this.at.map((p) => p.slice()) : fs2.map((f) => f.path);
    this.fromRange = same ? [...this.atRange] : range2;
    this.range = range2;
    this.growing = how === "grow" || !same;
    this.lasts = still.matches || how === "now" && same ? 0 : this.growing ? 1100 : 380;
    this.began = performance.now();
    if (this.growing) {
      this.fromRange = range2;
      this.at = fs2.map((f) => f.path.slice());
    }
    cancelAnimationFrame(this.frame);
    this.tick();
  }
  setGoal(goal) {
    this.goal = goal;
    this.draw();
  }
  tick = () => {
    const p = this.lasts ? clamp((performance.now() - this.began) / this.lasts, 0, 1) : 1, e = 1 - (1 - p) ** 3;
    this.grown = this.growing ? this.lasts ? p * p * (3 - 2 * p) : 1 : 1;
    this.atRange = [this.fromRange[0] + (this.range[0] - this.fromRange[0]) * e, this.fromRange[1] + (this.range[1] - this.fromRange[1]) * e];
    this.at = this.growing || p === 1 ? this.fs.map((f) => f.path.slice()) : this.fs.map((f, j) => f.path.map((v, t) => this.from[j][t] + (v - this.from[j][t]) * e));
    this.draw();
    if (p < 1) this.frame = requestAnimationFrame(this.tick);
  };
  x(t) {
    const v = this.view;
    return v.left + t / v.T * (v.right - v.left);
  }
  y(n) {
    const v = this.view;
    return v.bottom - (n - v.lo) / (v.hi - v.lo) * (v.bottom - v.top);
  }
  /** The outcome at a height, and the step at a place across. */
  valueAt(y) {
    const v = this.view;
    return v.lo + (v.bottom - y) / (v.bottom - v.top) * (v.hi - v.lo);
  }
  stepAt(x) {
    const v = this.view;
    return (x - v.left) / (v.right - v.left) * v.T;
  }
  /** The future nearest to a place on the chart, or -1 when none is near. */
  nearest(x, y) {
    const v = this.view;
    if (!v || x > v.right + 8 || x < v.left - 8) return -1;
    const t = clamp(this.stepAt(x), 0, v.T), a = Math.min(v.T - 1, Math.floor(t)), k = t - a;
    let best = -1, near2 = 26;
    this.at.forEach((p, j) => {
      const d2 = Math.abs(this.y(p[a] + (p[a + 1] - p[a]) * k) - y);
      if (d2 < near2) {
        near2 = d2;
        best = j;
      }
    });
    return best;
  }
  draw() {
    const c = this.canvas, w = c.clientWidth, h = c.clientHeight, m = this.m;
    if (!m || w < 20 || h < 20) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext("2d"), css = getComputedStyle(c), color = (n) => css.getPropertyValue(n).trim();
    const up = color("--up"), down = color("--down"), ink = color("--lobby-color-text"), quiet = color("--lobby-color-text-muted"), line = color("--lobby-color-border");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const bars = this.bare ? 0 : clamp(w * 0.1, 44, 84), T = m.time.steps;
    const v = this.view = { left: this.bare ? 0 : 58, right: w - (bars ? bars + 8 : 0), top: this.bare ? 2 : 6 + this.headroom, bottom: h - (this.bare ? 2 : 26), w, h, lo: this.atRange[0], hi: this.atRange[1], T };
    if (!this.bare) {
      g.font = `12px ${css.fontFamily}`;
      g.textBaseline = "middle";
      g.textAlign = "right";
      g.lineWidth = 1;
      const step = niceStep(v.hi - v.lo, 5);
      for (let n = Math.ceil(v.lo / step) * step; n <= v.hi; n += step) {
        const y = Math.round(this.y(n)) + 0.5;
        g.strokeStyle = line;
        g.beginPath();
        g.moveTo(v.left, y);
        g.lineTo(w, y);
        g.stroke();
        g.fillStyle = quiet;
        g.fillText(show(Math.abs(n) < step / 1e6 ? 0 : n, { before: m.outcome.before, after: (m.outcome.after ?? "").length <= 2 ? m.outcome.after : "" }), v.left - 8, y);
      }
      g.textBaseline = "alphabetic";
      const half = Math.round(T / 2);
      for (const [s, t, align] of [["Today", 0, "left"], [span2(m, half), half, "center"], [span2(m, T), T, "right"]]) {
        g.textAlign = align;
        g.fillText(s, this.x(t), h - 6);
      }
    }
    g.save();
    g.beginPath();
    g.rect(v.left, 0, w - v.left, v.bottom + 1);
    g.clip();
    const upto = this.grown * T, whole = Math.floor(upto), rest = upto - whole;
    const trace = (p) => {
      g.moveTo(this.x(0), this.y(p[0]));
      for (let t = 1; t <= whole; t++) g.lineTo(this.x(t), this.y(p[t]));
      if (rest > 0 && whole < T) g.lineTo(this.x(whole + rest), this.y(p[whole] + (p[whole + 1] - p[whole]) * rest));
    };
    g.lineJoin = "round";
    g.lineWidth = this.bare ? 1 : 1.2;
    const wins = this.fs.map((f) => good(m, this.goal, end(f)));
    const every = this.bare ? 3 : 1, alpha = this.bare ? 0.35 : this.hot >= 0 ? 0.08 : 0.24;
    g.globalAlpha = alpha;
    for (let j = 0; j < this.at.length; j += every) {
      g.strokeStyle = wins[j] ? up : down;
      g.beginPath();
      trace(this.at[j]);
      g.stroke();
    }
    g.globalAlpha = 1;
    if (bars) {
      const B = Math.max(12, Math.round((v.bottom - v.top) / 11)), size = (v.bottom - v.top) / B, won = new Array(B).fill(0), lost = new Array(B).fill(0);
      this.at.forEach((p, j) => {
        const k = clamp(Math.floor((p[T] - v.lo) / (v.hi - v.lo) * B), 0, B - 1);
        (wins[j] ? won : lost)[k]++;
      });
      const most = Math.max(...won.map((n, k) => n + lost[k])), room = bars * clamp((this.grown - 0.75) * 4, 0, 1);
      for (let k = 0; k < B; k++) {
        const y = v.bottom - (k + 1) * size + 1, a = won[k] / most * room, b = lost[k] / most * room;
        g.fillStyle = up;
        if (a) {
          g.beginPath();
          g.roundRect(v.right + 8, y, a, size - 2, b ? 0 : [0, 3, 3, 0]);
          g.fill();
        }
        g.fillStyle = down;
        if (b) {
          g.beginPath();
          g.roundRect(v.right + 8 + a, y, b, size - 2, [0, 3, 3, 0]);
          g.fill();
        }
      }
    }
    if (this.bare) {
      g.strokeStyle = quiet;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.moveTo(0, this.y(this.goal));
      g.lineTo(w, this.y(this.goal));
      g.stroke();
      g.setLineDash([]);
    }
    if (this.hot >= 0 && this.at[this.hot]) {
      const p = this.at[this.hot], X = this.x(T), Y = this.y(p[T]);
      g.strokeStyle = color("--lobby-color-bg");
      g.lineWidth = 7;
      g.beginPath();
      trace(p);
      g.stroke();
      g.strokeStyle = ink;
      g.lineWidth = 3;
      g.beginPath();
      trace(p);
      g.stroke();
      g.fillStyle = wins[this.hot] ? up : down;
      g.strokeStyle = ink;
      g.beginPath();
      g.arc(X, Y, 6, 0, 7);
      g.fill();
      g.stroke();
    }
    g.restore();
    this.onDraw();
  }
};
var span2 = (m, t) => {
  const s = length(m, t);
  return s[0].toUpperCase() + s.slice(1);
};

// src/page.ts
var ME = `page-${Math.random().toString(36).slice(2)}`;
serveTools(`tools-${ME}`);
var $ = (s) => document.querySelector(s);
var el = (tag, cls = "", text2) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text2 !== void 0) e.textContent = text2;
  if (e instanceof HTMLButtonElement) e.type = "button";
  return e;
};
var message = (e) => e instanceof Error ? e.message : String(e);
var lab = $(".lab");
var askView = $(".ask-view");
var tabs = $(".tabs");
var number = $(".number");
var delta = $(".delta");
var reset = $(".reset");
var storyLine = $(".story");
var plot = $(".plot");
var goalLine = $(".goal");
var flags = $(".flags");
var words = $("#words");
var tell2 = $("#tell");
var tellGo = $(".tell-go");
var said = $(".said");
var all = [];
var d = null;
var fs = [];
var range = [0, 1];
var kept = -1;
var over = -1;
var was = null;
var shown = 0;
var chart = new Chart($(".chart"));
var queued = null;
function update(how) {
  if (queued === null) requestAnimationFrame(() => {
    const h = queued;
    queued = null;
    if (d) work(h);
  });
  if (queued === null || how !== "now") queued = how;
}
function work(how) {
  const m = d.model, now = d.now;
  fs = futures(m, now);
  const fit = rangeOf(fs, now.goal);
  range = how === "now" ? [Math.min(range[0], fit[0]), Math.max(range[1], fit[1])] : fit;
  chart.set(m, now.goal, fs, range, how);
  drawOdds();
  holdDoubts(how);
  drawStory();
  drawFlags();
}
function drawOdds() {
  const m = d.model, now = d.now, n = odds(m, now.goal, fs), mid = middle(fs), base = startOf(m);
  countTo(n);
  number.classList.toggle("likely", n >= 50);
  $(".says").textContent = `in 100 futures${goalWords(m, now.goal)}`;
  $(".under").textContent = `Half of them end between ${show(mid.low, m.outcome)} and ${show(mid.high, m.outcome)}.`;
  if (was !== null) {
    const by = n - was, says = by === 0 ? "" : `${by > 0 ? "\u25B2" : "\u25BC"} ${Math.abs(by)}`;
    if (delta.textContent !== says) {
      delta.textContent = says;
      delta.title = says && `It was ${was} before that.`;
      delta.style.animation = "none";
      void delta.offsetWidth;
      delta.style.animation = "";
    }
  } else delta.textContent = "";
  reset.hidden = JSON.stringify({ ...now, on: now.on.length }) === JSON.stringify({ ...base, choice: now.choice, on: 0 });
  m.choices?.forEach((c, i) => {
    const b = $(".choices").children[i], o = i === now.choice ? n : odds(m, now.goal, futures(m, now, i));
    if (!b) return;
    b.setAttribute("aria-checked", String(i === now.choice));
    b.tabIndex = i === now.choice ? 0 : -1;
    b.querySelector("b").textContent = String(o);
    b.querySelector(".bar i").style.width = `${o}%`;
    b.setAttribute("aria-label", `${c.label}, ${o} in 100`);
  });
  drawSwings();
  const tab = tabs.querySelector(`[data-id="${d.id}"] small`);
  if (tab) tab.textContent = String(n);
  announce(`${n} in 100 futures${goalWords(m, now.goal)}.`);
}
var holds = null;
var holding = 0;
function holdDoubts(how) {
  if (how !== "now") {
    clearTimeout(holding);
    holding = 0;
    holds = held(d.model, d.now);
    return drawSwings();
  }
  if (holding) return;
  const next = [], of = d, step = () => {
    holding = 0;
    if (d !== of) return;
    next.push(holdOne(of.model, of.now, next.length));
    if (next.length < of.model.doubts.length) holding = window.setTimeout(step, 24);
    else {
      holds = next;
      drawSwings();
    }
  };
  holding = window.setTimeout(step, 60);
}
function drawSwings() {
  const { model: m, now } = d;
  if (holds?.length !== m.doubts.length) return;
  const s = swings(m, now.goal, holds), most = mattersMost(s);
  document.querySelectorAll(".doubt").forEach((row, k) => {
    row.classList.toggle("most", k === most);
    const { low, high, moves } = s[k], x = m.doubts[k], [a, b] = now.ranges[x.id];
    row.querySelector(".swing").textContent = a === b ? "You're sure of this one." : moves === 0 ? m.choices ? "It changes nothing for this way to go." : "It changes nothing." : !sways(s[k]) ? `It moves the end by about ${show(moves, m.outcome)}, not enough to change the odds.` : `At ${show(a, x)}, ${low} in 100. At ${show(b, x)}, ${high}.`;
  });
}
var telling = 0;
function announce(s) {
  clearTimeout(telling);
  telling = window.setTimeout(() => {
    $(".live").textContent = s;
  }, 700);
}
var counting = 0;
function countTo(n) {
  const from = Number(number.textContent) || 0, began = performance.now(), quick = Math.abs(n - from) < 4 || matchMedia("(prefers-reduced-motion: reduce)").matches;
  shown = n;
  cancelAnimationFrame(counting);
  const step = () => {
    const p = quick ? 1 : Math.min(1, (performance.now() - began) / 420);
    number.textContent = String(Math.round(from + (n - from) * (1 - (1 - p) ** 3)));
    if (p < 1) counting = requestAnimationFrame(step);
  };
  step();
}
function drawStory() {
  const j = over >= 0 ? over : kept;
  storyLine.classList.toggle("told", j >= 0);
  storyLine.textContent = j >= 0 && fs[j] ? story(d.model, d.now, fs[j]) : "Each line is one way it could go. Move over the lines to hear one's story, or drag the dashed goal line up and down.";
}
chart.onDraw = () => {
  if (!d || !chart.view) return;
  const { model: m, now } = d, v = chart.view;
  goalLine.style.top = `${clamp(chart.y(now.goal), v.top, v.bottom)}px`;
  goalLine.firstElementChild.textContent = now.goal === m.goal.value ? m.goal.name : `Goal: ${show(now.goal, m.outcome)}`;
  goalLine.setAttribute("aria-valuemin", String(v.lo));
  goalLine.setAttribute("aria-valuemax", String(v.hi));
  goalLine.setAttribute("aria-valuenow", String(now.goal));
  goalLine.setAttribute("aria-valuetext", show(now.goal, m.outcome));
  placeFlags();
};
function setGoal(v) {
  const m = d.model, step = niceStep(range[1] - range[0], 120), at = snap(clamp(v, range[0], range[1]), step);
  d.now.goal = Math.abs(at - m.goal.value) <= step * 1.2 ? m.goal.value : at;
  chart.setGoal(d.now.goal);
  drawOdds();
  drawStory();
  keep();
}
goalLine.addEventListener("pointerdown", (e) => {
  if (!d || e.button !== 0) return;
  e.preventDefault();
  goalLine.setPointerCapture(e.pointerId);
  goalLine.focus({ focusVisible: false });
  goalLine.classList.add("drag");
  hold();
});
goalLine.addEventListener("pointermove", (e) => {
  if (goalLine.hasPointerCapture(e.pointerId)) setGoal(chart.valueAt(e.clientY - plot.getBoundingClientRect().top));
});
goalLine.addEventListener("lostpointercapture", () => {
  goalLine.classList.remove("drag");
});
goalLine.addEventListener("focus", hold);
goalLine.addEventListener("dblclick", () => {
  if (d) setGoal(d.model.goal.value);
});
goalLine.addEventListener("keydown", (e) => {
  const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
  if (!by || !d) return;
  e.preventDefault();
  const step = niceStep(range[1] - range[0], 30), own = d.model.goal.value, at = d.now.goal;
  setGoal(own !== at && Math.sign(own - at) === Math.sign(by) && Math.abs(own - at) < step ? own : at + by * step);
});
var chartCanvas = $(".chart");
var near = (e) => {
  const r = plot.getBoundingClientRect();
  return chart.nearest(e.clientX - r.left, e.clientY - r.top);
};
function lookAt(j) {
  over = j;
  chart.hot = over >= 0 ? over : kept;
  chart.draw();
  drawStory();
}
chartCanvas.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse" && !e.buttons) {
    const j = near(e);
    if (j !== over) lookAt(j);
  }
});
chartCanvas.addEventListener("pointerleave", () => lookAt(-1));
chartCanvas.addEventListener("click", (e) => {
  const j = near(e);
  kept = j === kept ? -1 : j;
  lookAt(e.pointerType === "mouse" ? j : -1);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && kept >= 0) {
    kept = -1;
    lookAt(-1);
  }
});
function drawFlags() {
  const on = d.now.on, m = d.model;
  if (flags.childElementCount === on.length && [...flags.children].every((f, k) => f.dataset.i === String(on[k].i))) return placeFlags();
  flags.replaceChildren(...on.map((o) => {
    const s = m.surprises[o.i], flag = el("div", "flag"), body = el("span"), pull = el("div", "pull", s.label), off2 = el("button", "off", "\xD7");
    flag.dataset.i = String(o.i);
    pull.tabIndex = 0;
    pull.setAttribute("role", "slider");
    pull.setAttribute("aria-label", `When: ${s.label}`);
    off2.setAttribute("aria-label", `Take away: ${s.label}`);
    off2.addEventListener("click", () => toss(o.i));
    let grab = 0;
    const moveTo = (step) => {
      const mine = d.now.on.find((x) => x.i === o.i), first = firstOf(o.i), shift = clamp(Math.round(step), 1, m.time.steps) - first;
      if (shift === mine.shift) return;
      mine.shift = shift;
      update("now");
      keep();
    };
    pull.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      pull.setPointerCapture(e.pointerId);
      pull.focus({ focusVisible: false });
      flag.classList.add("drag");
      grab = e.clientX - plot.getBoundingClientRect().left - chart.x(whenOf(o.i));
      hold();
    });
    pull.addEventListener("pointermove", (e) => {
      if (pull.hasPointerCapture(e.pointerId)) moveTo(chart.stepAt(e.clientX - plot.getBoundingClientRect().left - grab));
    });
    pull.addEventListener("lostpointercapture", () => {
      flag.classList.remove("drag");
      update("move");
    });
    pull.addEventListener("focus", hold);
    pull.addEventListener("keydown", (e) => {
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (by) {
        e.preventDefault();
        moveTo(whenOf(o.i) + by);
      }
      if (e.key === "Backspace" || e.key === "Delete") toss(o.i);
    });
    body.append(pull, off2);
    flag.append(body);
    return flag;
  }));
  placeFlags();
}
var firstOf = (i) => Math.min(...d.model.surprises[i].effects.map((e) => e.from));
var whenOf = (i) => clamp(firstOf(i) + (d.now.on.find((o) => o.i === i)?.shift ?? 0), 1, d.model.time.steps);
function placeFlags() {
  const v = chart.view;
  if (!v || !d) return;
  const rows = [];
  for (const f of flags.children) {
    const i = Number(f.dataset.i), when = whenOf(i), x = chart.x(when), label = f.firstElementChild, w = label.offsetWidth, left = x + w > v.w && x - w > 0;
    const from = left ? x - w : x, to = left ? x : x + w;
    let row = rows.findIndex((r) => r.every(([a, b]) => to + 6 < a || from - 6 > b));
    if (row < 0) row = rows.push([]) - 1;
    rows[row].push([from, to]);
    f.style.left = `${x - 1}px`;
    f.style.top = `${row * 36}px`;
    f.classList.toggle("left", left);
    const pull = f.querySelector(".pull"), m = d.model;
    pull.setAttribute("aria-valuemin", "1");
    pull.setAttribute("aria-valuemax", String(m.time.steps));
    pull.setAttribute("aria-valuenow", String(when));
    pull.setAttribute("aria-valuetext", `${m.time.unit} ${when}`);
    pull.title = `${m.time.unit[0].toUpperCase()}${m.time.unit.slice(1)} ${when}. Drag to change when it happens.`;
  }
  const room = rows.length ? rows.length * 36 + 12 : 0;
  if (room !== chart.headroom) {
    chart.headroom = room;
    chart.draw();
  }
}
function hold() {
  was = shown;
}
function drawDoubts() {
  $(".doubts").replaceChildren(...d.model.doubts.map((x) => {
    const row = el("div", "doubt"), value = el("button", "value"), dual = el("div", "dual"), fill = el("i"), mid = el("div", "mid");
    const inputs = [0, 1].map((k) => {
      const i = el("input");
      i.type = "range";
      i.min = String(x.min);
      i.max = String(x.max);
      i.step = "any";
      i.setAttribute("aria-label", `${x.label}, ${k ? "at most" : "at least"}`);
      return i;
    });
    const step = stepOf(x), r = () => d.now.ranges[x.id], at = (v) => (v - x.min) / (x.max - x.min) * 100;
    const paint = () => {
      const [a, b] = r();
      value.textContent = a === b ? show(a, x) : `${show(a, x)} to ${show(b, x)}`;
      const px = (v) => `calc(12px + ${at(v) / 100} * (100% - 24px))`;
      fill.style.left = mid.style.left = px(a);
      fill.style.right = mid.style.right = `calc(100% - (12px + ${at(b) / 100} * (100% - 24px)))`;
      inputs.forEach((i, k) => {
        if (Number(i.value) !== r()[k]) i.value = String(r()[k]);
        i.setAttribute("aria-valuetext", show(r()[k], x));
      });
      inputs[0].style.zIndex = at(a) > 60 ? "3" : "2";
      inputs[1].style.zIndex = "2";
      mid.style.zIndex = "1";
    };
    const set = (a, b) => {
      d.now.ranges = { ...d.now.ranges, [x.id]: [a, b] };
      paint();
      update("now");
      keep();
    };
    inputs.forEach((i, k) => {
      i.addEventListener("pointerdown", hold);
      i.addEventListener("input", () => {
        const v = clamp(snap(Number(i.value), step), x.min, x.max), [a, b] = r();
        if (k) set(a, Math.max(a, v));
        else set(Math.min(b, v), b);
        i.value = String(r()[k]);
      });
      i.addEventListener("change", () => update("move"));
      i.addEventListener("focus", hold);
      i.addEventListener("keydown", (e) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
        if (!by) return;
        e.preventDefault();
        const [a, b] = r(), v = clamp(snap(r()[k] + by * step, step), x.min, x.max);
        if (k) set(a, Math.max(a, v));
        else set(Math.min(b, v), b);
      });
    });
    let grab = null;
    mid.addEventListener("pointerdown", (e) => {
      if (e.button === 0) {
        e.preventDefault();
        mid.setPointerCapture(e.pointerId);
        grab = { x: e.clientX, a: r()[0], b: r()[1] };
        hold();
      }
    });
    mid.addEventListener("pointermove", (e) => {
      if (!grab) return;
      const by = clamp((e.clientX - grab.x) / (dual.clientWidth - 24) * (x.max - x.min), x.min - grab.a, x.max - grab.b), a = snap(grab.a + by, step);
      set(clamp(a, x.min, x.max), clamp(snap(a + grab.b - grab.a, step), x.min, x.max));
    });
    mid.addEventListener("lostpointercapture", () => {
      grab = null;
      update("move");
    });
    value.title = "Type the numbers you know";
    value.addEventListener("click", () => typeIn(x, value));
    dual.append(fill, mid, ...inputs);
    const name = el("span", "name", x.label);
    if (x.why) row.title = x.why;
    row.append(name, value, dual, el("small", "swing"));
    paint();
    return row;
  }));
}
function typeIn(x, value) {
  const box = el("span", "typed"), [a, b] = d.now.ranges[x.id], of = d;
  const fields = [a, b].map((v, k) => {
    const i = el("input");
    i.inputMode = "decimal";
    i.value = String(v);
    i.setAttribute("aria-label", `${x.label}, ${k ? "at most" : "at least"}`);
    return i;
  });
  box.append(fields[0], "to", fields[1]);
  value.replaceWith(box);
  fields[0].select();
  let over2 = false;
  const done = (use) => {
    if (over2 || d !== of) return;
    over2 = true;
    const [lo, hi] = fields.map((f) => numberIn(f.value));
    hold();
    if (use && lo !== null && hi !== null) {
      setRange(d, x.id, x.whole ? Math.round(lo) : lo, x.whole ? Math.round(hi) : hi);
      keep();
    }
    drawDoubts();
    update("move");
  };
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter") done(true);
    if (e.key === "Escape") {
      e.stopPropagation();
      done(false);
    }
  });
  box.addEventListener("focusout", (e) => {
    if (!box.contains(e.relatedTarget)) done(true);
  });
}
function drawSurprises() {
  const m = d.model;
  $(".surprises").replaceChildren(...m.surprises.map((s, i) => {
    const b = el("button", "chip", s.label);
    b.setAttribute("aria-pressed", String(d.now.on.some((o) => o.i === i)));
    b.addEventListener("click", () => toss(i));
    return b;
  }));
  $(".surprises").previousElementSibling.hidden = m.surprises.length === 0;
}
function toss(i) {
  hold();
  const on = d.now.on;
  d.now.on = on.some((o) => o.i === i) ? on.filter((o) => o.i !== i) : [...on, { i, shift: 0 }];
  drawSurprises();
  update("move");
  keep();
}
function drawChoices() {
  const box = $(".choices"), cs = d.model.choices;
  box.hidden = !cs;
  box.replaceChildren(...(cs ?? []).map((c, i) => {
    const b = el("button", "choice"), bar = el("span", "bar");
    b.setAttribute("role", "radio");
    b.title = c.set.map((s) => `${s.label}: ${show(s.value, s)}`).join("\n");
    bar.append(el("i"));
    b.append(el("span", "", c.label), bar, el("b"));
    const pick = (k) => {
      hold();
      d.now.choice = k;
      drawSettings();
      update("move");
      keep();
      box.children[k].focus();
    };
    b.addEventListener("click", () => pick(i));
    b.addEventListener("keydown", (e) => {
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (by) {
        e.preventDefault();
        pick((i + by + cs.length) % cs.length);
      }
    });
    return b;
  }));
}
function drawSettings() {
  const box = $(".settings"), of = d, choice = of.model.choices?.[of.now.choice];
  box.hidden = !choice;
  box.replaceChildren(...(choice?.set ?? []).map((s, k) => {
    const item = el("span", "setting"), b = el("button", "value", show(s.value, s));
    b.title = "Type another number";
    b.setAttribute("aria-label", `${s.label}: ${show(s.value, s)}. Change it`);
    b.addEventListener("click", () => {
      const i = el("input");
      i.inputMode = "decimal";
      i.value = String(s.value);
      i.setAttribute("aria-label", s.label);
      b.replaceWith(i);
      i.select();
      let over2 = false;
      const done = (use) => {
        if (over2 || d !== of) return;
        over2 = true;
        const v = numberIn(i.value);
        if (use && v !== null && v !== s.value) {
          hold();
          of.model = { ...of.model, choices: of.model.choices.map((c) => c === choice ? { ...c, set: c.set.map((x, j) => j === k ? { ...x, value: v } : x) } : c) };
          update("move");
          keep();
        }
        drawSettings();
      };
      i.addEventListener("keydown", (e) => {
        if (e.key === "Enter") done(true);
        if (e.key === "Escape") {
          e.stopPropagation();
          done(false);
        }
      });
      i.addEventListener("blur", () => done(true));
    });
    item.append(`${s.label} `, b);
    return item;
  }));
}
function numberIn(s) {
  const n = s.replace(/[\s,$€£%]/g, "").replace("\u2212", "-");
  return n !== "" && Number.isFinite(Number(n)) && Math.abs(Number(n)) <= 1e15 ? Number(n) : null;
}
function drawSums() {
  const m = d.model, body = $(".sums-body"), names = /* @__PURE__ */ new Map([["outcome", `${m.outcome.label} (the ${m.time.unit} before)`], ["t", `${m.time.unit} number`], ["steps", `number of ${m.time.unit}s`], ["luck", "luck"]]);
  for (const x of [...m.doubts, ...m.choices?.[0].set ?? [], ...m.parts ?? []]) names.set(x.id, x.label);
  const say2 = (s) => readable(s, (n) => names.get(n) ?? n);
  const terms = el("dl");
  const add2 = (a, b) => terms.append(el("dt", "", a), el("dd", "", b));
  for (const p of m.parts ?? []) if (say2(p.formula) !== p.label) add2(p.label, say2(p.formula));
  add2(m.outcome.label, `${say2(m.outcome.formula)}. It starts at ${say2(m.outcome.start)}.`);
  for (const x of m.doubts) if (x.why) add2(x.label, x.why);
  for (const s of m.surprises) add2(s.label, s.effects.map((e) => {
    const what = names.get(e.on) && e.on !== "outcome" ? names.get(e.on) : m.outcome.label, [from, to] = span(m, e, d.now.on.find((o) => o.i === m.surprises.indexOf(s))?.shift ?? 0);
    return `${what} ${[e.times !== void 0 ? `\xD7 ${e.times}` : "", e.plus !== void 0 ? `${e.plus < 0 ? "\u2212" : "+"} ${Math.abs(e.plus).toLocaleString("en-US")}` : ""].filter(Boolean).join(" ")}, ${from === to ? `in ${m.time.unit} ${from}` : to === m.time.steps ? `from ${m.time.unit} ${from} on` : `${m.time.unit}s ${from} to ${to}`}`;
  }).join("; "));
  body.replaceChildren(
    el("p", "soft", `400 futures of ${length(m)}. In each, every doubt lands somewhere in its range, more often near the middle, and stays there. Luck then nudges each ${m.time.unit}. The odds are only as good as the guesses: this is a way to think, not a forecast.${d.example ? " This example's numbers are made up." : ""}`),
    terms,
    ...(m.notes ?? []).map((n) => el("p", "soft", n))
  );
}
$(".sums").addEventListener("toggle", () => {
  if (d && $(".sums").open) {
    drawSums();
    $(".sums").scrollIntoView({ block: "end" });
  }
});
reset.addEventListener("click", () => {
  if (!d) return;
  hold();
  d.now = { ...startOf(d.model), choice: d.now.choice };
  drawDoubts();
  drawSurprises();
  update("move");
  keep();
});
$(".copy").addEventListener("click", () => {
  if (!d) return;
  const box = $(".copy-box");
  box.value = asText(d);
  box.select();
  const ok = document.execCommand("copy");
  flash($(".copy"), ok ? "Copied" : "Couldn't copy", "Copy");
});
var removeButton = $(".delete");
var sure = 0;
removeButton.addEventListener("click", async () => {
  if (!d) return;
  if (!sure) {
    removeButton.textContent = "Delete it?";
    sure = window.setTimeout(() => {
      sure = 0;
      removeButton.textContent = "Delete";
    }, 3e3);
    return;
  }
  clearTimeout(sure);
  sure = 0;
  removeButton.textContent = "Delete";
  const gone = d.id;
  clearTimeout(saving);
  saving = 0;
  d = null;
  await remove(gone, ME);
  await refresh();
  if (all[0]) open(all[0].id);
  else compose();
});
function flash(b, s, back) {
  b.textContent = s;
  setTimeout(() => {
    b.textContent = back;
  }, 1600);
}
function drawTabs() {
  tabs.replaceChildren(...all.map((x) => {
    const b = el("button", `tab${fresh.has(x.id) ? " fresh" : ""}`, x.model.title);
    b.dataset.id = x.id;
    b.title = x.example ? `${x.model.question} An example, with made-up numbers.` : x.model.question;
    if (x.id === d?.id && !lab.hidden) b.setAttribute("aria-current", "true");
    b.append(el("small", "", String(odds(x.model, x.now.goal, futures(x.model, x.now)))));
    b.addEventListener("click", () => open(x.id));
    return b;
  }));
}
var fresh = /* @__PURE__ */ new Set();
function open(id) {
  const next = all.find((x) => x.id === id);
  if (!next) return;
  flush();
  d = next;
  fresh.delete(id);
  holds = null;
  kept = over = chart.hot = -1;
  was = null;
  number.textContent = "0";
  askView.hidden = true;
  lab.hidden = false;
  dream.stop();
  void setLast(id, ME).catch(() => void 0);
  drawAll("grow");
  drawTabs();
  tabs.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function drawAll(how) {
  const m = d.model;
  $(".question").textContent = m.question;
  chartCanvas.setAttribute("aria-label", `${m.outcome.label} in 400 possible futures over ${length(m)}`);
  tell2.placeholder = "What did it get wrong or miss?";
  drawChoices();
  drawSettings();
  drawDoubts();
  drawSurprises();
  drawTalk();
  if ($(".sums").open) drawSums();
  flags.replaceChildren();
  update(how);
}
var saving = 0;
function keep() {
  clearTimeout(saving);
  const of = d;
  saving = window.setTimeout(() => {
    saving = 0;
    void write(of);
  }, 350);
  if ($(".sums").open) drawSums();
}
async function write(x) {
  try {
    await save(x, ME);
  } catch (e) {
    note(message(e));
  }
}
function flush() {
  if (saving && d) {
    clearTimeout(saving);
    saving = 0;
    void write(d);
  }
}
addEventListener("pagehide", flush);
async function refresh() {
  all = await readAll();
  if (d) {
    const i = all.findIndex((x) => x.id === d.id);
    if (i >= 0) all[i] = d;
  }
  drawTabs();
}
async function changed(id, from) {
  if (from === ME) return;
  const isNew = !all.some((x) => x.id === id), theirs = await read(id);
  if (d?.id === id && theirs && !saving && !talking.has(id)) {
    const same = JSON.stringify([theirs.model, theirs.now]) === JSON.stringify([d.model, d.now]);
    Object.assign(d, theirs);
    if (!same) {
      hold();
      drawAll("move");
    }
  }
  if (isNew && theirs && from.startsWith("tools-")) fresh.add(id);
  await refresh();
}
onChanged((id, from) => void changed(id, from));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !window.lobby.events) void refresh();
});
var PUT_BACK = "Put back as it was.";
var talking = /* @__PURE__ */ new Map();
var notes = /* @__PURE__ */ new Map();
var off = (reason) => /switched off/.test(reason);
function note(text2) {
  if (d) {
    notes.set(d.id, { text: text2, allow: false, words: "" });
    drawTalk();
  }
}
function drawTalk() {
  const busy = talking.get(d.id), bad = notes.get(d.id), last = d.talk[d.talk.length - 1], lines = last?.text === PUT_BACK ? [last] : d.talk.slice(-2);
  let undoable = false;
  const out = (busy ? [] : lines).map((l) => el("p", l.who, l.text));
  if (busy) {
    out.push(el("p", "you", busy.words), el("p", "soft thinking", "Your agent is on it"));
    const stop = el("button", "link", "Stop"), row = el("div");
    stop.addEventListener("click", () => busy.asked.cancel());
    row.append(stop);
    out.push(row);
  } else if (bad) {
    out.push(el("p", "bad", bad.text));
    if (bad.allow) out.push(allowButton(() => {
      notes.delete(d.id);
      say(bad.words);
    }));
  } else if (d.before && lines.length) {
    undoable = true;
  }
  $(".undo").hidden = !undoable;
  said.replaceChildren(...out);
  said.scrollTop = busy || bad ? said.scrollHeight : said.querySelector(".agent")?.offsetTop ?? 0;
  tellGo.disabled = !!busy;
}
$(".undo").addEventListener("click", () => {
  if (!d?.before) return;
  hold();
  const { model, now } = d.before, ranges = { ...now.ranges };
  for (const x of d.model.doubts) {
    const r = d.now.ranges[x.id];
    if (ranges[x.id] && (r[0] !== x.low || r[1] !== x.high)) ranges[x.id] = r;
  }
  Object.assign(d, { model, now: { ...now, ranges } });
  delete d.before;
  d.talk.push({ who: "agent", text: PUT_BACK, at: Date.now() });
  drawAll("move");
  keep();
});
function allowButton(then) {
  const b = el("button", "btn", "Allow");
  b.addEventListener("click", async () => {
    if (await window.lobby.permissions.request(["agent-read"])) then();
  });
  return b;
}
function say(text2) {
  const of = d, asked = askAbout(of, text2, () => void 0);
  notes.delete(of.id);
  talking.set(of.id, { asked, words: text2 });
  drawTalk();
  void asked.done.then(async (a) => {
    talking.delete(of.id);
    if (!a.ok) {
      if (!a.cancelled) notes.set(of.id, { text: a.reason, allow: off(a.reason), words: text2 });
      if (d === of) {
        if (!tell2.value) tell2.value = text2;
        drawTalk();
      }
      return;
    }
    if (d === of) hold();
    const before = { model: of.model, now: structuredClone(of.now) };
    try {
      if (a.model) {
        const label = of.model.choices?.[of.now.choice]?.label, on = of.now.on.map((o) => ({ label: of.model.surprises[o.i].label, shift: o.shift }));
        of.model = a.model;
        const added = !before.model.choices ? 0 : a.model.choices?.findIndex((c) => !before.model.choices?.some((x) => x.label === c.label)) ?? -1;
        of.now = { ...startOf(a.model), choice: added >= 0 ? added : Math.max(0, a.model.choices?.findIndex((c) => c.label === label) ?? 0), on: on.map((o) => ({ i: a.model.surprises.findIndex((s) => s.label === o.label), shift: o.shift })).filter((o) => o.i >= 0) };
      } else if (a.surprise) putSurprise(of, readSurprise(a.surprise, of.model));
      if (a.model || a.surprise) of.before = before;
    } catch (e) {
      notes.set(of.id, { text: message(e), allow: false, words: text2 });
    }
    of.talk.push({ who: "you", text: text2, at: Date.now() }, { who: "agent", text: a.say || "Done.", at: Date.now() });
    if (d === of && !lab.hidden) {
      drawAll("move");
      await write(of);
    } else {
      await write(of);
      fresh.add(of.id);
    }
    drawTabs();
  });
}
function sendTell() {
  const text2 = tell2.value.trim();
  if (!text2 || !d || talking.has(d.id)) return;
  tell2.value = "";
  say(text2);
}
tellGo.addEventListener("click", sendTell);
tell2.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    sendTell();
  }
});
var STARTERS = [
  ["Rent or buy", "Should I buy a flat or keep renting? I pay  a month in rent, and I have  saved."],
  ["Leave my job", "Should I leave my job to work for myself? I earn  a month now, and I have  saved."],
  ["Launch on time", "Can we launch by the date we promised? We have  weeks left and about  things still to finish."],
  ["Raise the money", "Can our club raise  by summer? We have  members and usually hold a few events a year."]
];
$(".starters").replaceChildren(...STARTERS.map(([label, text2]) => {
  const b = el("button", "chip", label);
  b.addEventListener("click", () => {
    words.value = text2;
    words.focus();
    const at = text2.indexOf("  ") + 1;
    words.setSelectionRange(at, at);
  });
  return b;
}));
var making = null;
var trouble = $(".trouble");
var found = $(".found");
var allow = $(".allow");
function compose() {
  flush();
  lab.hidden = true;
  askView.hidden = false;
  $(".telling").hidden = making !== null;
  $(".working").hidden = making === null;
  dream.start();
  drawTabs();
  if (!making) words.focus();
}
$(".new").addEventListener("click", compose);
function make() {
  const text2 = words.value.trim();
  if (making) return;
  if (!text2) {
    words.focus();
    return;
  }
  trouble.classList.remove("on");
  found.replaceChildren();
  $(".working-words").textContent = `\u201C${text2}\u201D`;
  const asked = askForModel(text2, (soFar) => {
    const names = namedSoFar(soFar);
    for (const n of names.slice(found.childElementCount, 14)) found.append(el("li", "", n));
  });
  const mine = making = { asked, began: Date.now() };
  const clock = setInterval(() => {
    $(".working-time").textContent = `${Math.round((Date.now() - mine.began) / 1e3)} s. You can look at another decision meanwhile.`;
  }, 1e3);
  $(".working-time").textContent = "This usually takes about a minute.";
  compose();
  void asked.done.then(async (a) => {
    clearInterval(clock);
    making = null;
    const looking = !askView.hidden;
    try {
      if (!a.ok) throw new Error(a.reason);
      const made = await add(a.model, ME);
      words.value = "";
      if (!looking) fresh.add(made.id);
      await refresh();
      if (looking) open(made.id);
    } catch (e) {
      const stopped = !a.ok && a.cancelled;
      trouble.classList.toggle("on", !stopped);
      trouble.firstElementChild.textContent = message(e);
      allow.hidden = !off(message(e));
      if (looking) compose();
    }
  });
}
$(".go").addEventListener("click", make);
$(".stop").addEventListener("click", () => making?.asked.cancel());
words.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    make();
  }
});
allow.addEventListener("click", async () => {
  if (await window.lobby.permissions.request(["agent-read"])) {
    trouble.classList.remove("on");
    make();
  }
});
$(".share-go").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["outside-tools"]);
  if (yes) $(".share").textContent = "Shared. In a new agent session, say: put this decision in What-if lab.";
});
var dream = (() => {
  const c = $(".dream");
  let frame = 0, on = false, began = 0;
  const L = 46, S = 90, walks = Array.from({ length: L }, () => {
    let y = 0, v = (Math.random() - 0.5) * 0.012;
    return Array.from({ length: S }, () => {
      v += (Math.random() - 0.5) * 35e-4;
      y += v;
      return y;
    });
  });
  const draw = () => {
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1, g = c.getContext("2d"), css = getComputedStyle(c), still2 = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineWidth = 1.4;
    g.globalAlpha = making ? 0.5 : 0.28;
    const s = (performance.now() - began) / 1e3, grown = still2 ? 1 : Math.min(1, s / 3);
    walks.forEach((p, j) => {
      g.strokeStyle = css.getPropertyValue(p[S - 1] < 0 ? "--up" : "--down");
      g.beginPath();
      for (let k = 0; k < S * grown; k++) g.lineTo(k / (S - 1) * w, h / 2 + (p[k] * h * 0.55 + (still2 ? 0 : Math.sin(s * (making ? 1.6 : 0.5) + j) * 9 * (k / S))));
      g.stroke();
    });
    if (on && !still2) frame = requestAnimationFrame(draw);
  };
  return {
    start() {
      if (on) return;
      on = true;
      began = performance.now();
      frame = requestAnimationFrame(draw);
    },
    stop() {
      on = false;
      cancelAnimationFrame(frame);
    }
  };
})();
void (async () => {
  try {
    all = await readAll();
    const last = await lastOpened();
    if (all.length) open(all.some((x) => x.id === last) ? last : all.find((x) => !x.example)?.id ?? all[0].id);
    else compose();
  } catch (e) {
    compose();
    trouble.classList.add("on");
    trouble.firstElementChild.textContent = message(e);
  }
})();
