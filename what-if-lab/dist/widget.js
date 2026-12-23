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
var SETS = Object.entries(WORDS).map(([name, words]) => ({ name, words: new Set(words.split(" ")) }));
function languageOf(text2) {
  if (/[\u3040-\u30ff]/.test(text2)) return "Japanese";
  if (/[\uac00-\ud7af]/.test(text2)) return "Korean";
  const words = text2.toLowerCase().match(/\p{L}+/gu) ?? [];
  const [a, b] = SETS.map((s) => ({ name: s.name, n: words.filter((w) => s.words.has(w)).length })).sort((x, y) => y.n - x.n);
  return a.n >= 2 && a.n > b.n ? a.name : void 0;
}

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
      const found = LEVELS[n].find(([s]) => take(s));
      if (!found) return left;
      const a = left, b = level(n + 1), op = found[1];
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
  const known = /* @__PURE__ */ new Set(["outcome", ...model.doubts.map((d) => d.id), ...(model.choices?.[0]?.set ?? []).map((s) => s.id), ...(model.parts ?? []).map((p) => p.id)]);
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
    const d = obj(x, "A doubt"), did = id(d.id, "A doubt"), label = text(d.label, `The label of "${did}"`, 48);
    let [min, max, low, high] = ["min", "max", "low", "high"].map((k) => num(d[k], `${k} of "${did}"`));
    if (low > high) [low, high] = [high, low];
    min = Math.min(min, low);
    max = Math.max(max, high);
    if (min === max) throw new Error(`"${did}" needs a max above its min.`);
    return { id: did, label, ...units(d), min, max, low, high, ...d.whole === true ? { whole: true } : {}, ...maybe(d.why, 200) ? { why: maybe(d.why, 200) } : {} };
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
  const notes = list(r.notes, "notes", 8).map((n) => text(n, "A note", 240));
  if (notes.length) model.notes = notes;
  const run = futures(model, startOf(model));
  const all = run.flatMap((f) => [...f.path]);
  if (all.some((n) => Math.abs(n) > 1e15)) throw new Error("The outcome grows without end. Check the outcome's formula.");
  const wide = futures(model, { ...startOf(model), ranges: Object.fromEntries(doubts.map((d) => [d.id, [d.min, d.max]])) }).map(end);
  if (wide.every((n) => n === wide[0])) throw new Error("The outcome is the same in every future. Its formula must use the doubts.");
  return model;
}
var startOf = (m) => ({ ranges: Object.fromEntries(m.doubts.map((d) => [d.id, [d.low, d.high]])), goal: m.goal.value, choice: 0, on: [] });
function fitNow(m, now) {
  const start = startOf(m);
  if (!now) return start;
  for (const d of m.doubts) {
    const r = now.ranges?.[d.id];
    if (Array.isArray(r) && r.length === 2 && r.every(Number.isFinite)) start.ranges[d.id] = [Math.min(r[0], r[1]), Math.max(r[0], r[1])];
  }
  if (Number.isFinite(now.goal)) start.goal = now.goal;
  start.choice = clamp(Math.floor(Number(now.choice) || 0), 0, Math.max(0, (m.choices?.length ?? 1) - 1));
  start.on = (now.on ?? []).filter((o, k, all) => m.surprises[o.i] && all.findIndex((x) => x.i === o.i) === k).map((o) => ({ i: o.i, shift: Math.round(o.shift) || 0 }));
  return start;
}
function bake(m, now) {
  return {
    ...m,
    goal: now.goal === m.goal.value ? m.goal : { value: now.goal, name: "Your goal", words: `end ${m.outcome.better === "less" ? "at or below" : "at or above"} ${show(now.goal, m.outcome)}` },
    doubts: m.doubts.map((d) => {
      const [low, high] = now.ranges[d.id];
      return { ...d, low, high, min: Math.min(d.min, low), max: Math.max(d.max, high) };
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
  let d = drawn.get(id);
  if (!d) {
    const s = seedOf(id), order = Array.from({ length: N }, (_, j) => j).sort((a, b) => hash(s, a, 1) - hash(s, b, 1));
    d = new Float64Array(N);
    order.forEach((j, k) => {
      const u = (k + hash(s, j, 2)) / N;
      d[j] = u < 0.5 ? Math.sqrt(u / 2) : 1 - Math.sqrt((1 - u) / 2);
    });
    drawn.set(id, d);
  }
  return d;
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
  for (const id of [...m.doubts.map((d) => d.id), ...(m.choices?.[0]?.set ?? []).map((s) => s.id), ...(m.parts ?? []).map((p) => p.id), "outcome"]) names.set(id, names.size);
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
  const all = [];
  for (let j = 0; j < count; j++) {
    const u = m.doubts.map((d) => draws(d.id)[j]);
    const x = m.doubts.map((d, k) => {
      const [a, b] = now.ranges[d.id], v = a + (b - a) * u[k];
      return d.whole ? Math.round(v) : v;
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
    all.push({ u, x, path });
  }
  return all;
}
var sane = (n, instead) => Number.isFinite(n) ? n : instead;
var end = (f) => f.path[f.path.length - 1];
var good = (m, goal, v) => m.outcome.better === "less" ? v <= goal : v >= goal;
var odds = (m, goal, fs) => share(m, goal, fs.map(end));
function share(m, goal, ends) {
  const n = ends.filter((v) => good(m, goal, v)).length / ends.length * 100;
  return n > 0 && n < 1 ? 1 : n > 99 && n < 100 ? 99 : Math.round(n);
}
function middle(fs) {
  const e = fs.map(end).sort((a, b) => a - b), at = (q) => e[Math.min(e.length - 1, Math.floor(q * e.length))];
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
function niceStep(range, parts = 100) {
  const raw = Math.max(range, 1e-9) / parts, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}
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

// src/chart.ts
var still = matchMedia("(prefers-reduced-motion: reduce)");
function rangeOf(fs, goal) {
  const lows = fs.map((f) => Math.min(...f.path)).sort((a, b) => a - b), highs = fs.map((f) => Math.max(...f.path)).sort((a, b) => a - b), cut = Math.floor(fs.length * 0.012);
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
  set(m, goal, fs, range, how) {
    const same = this.at.length === fs.length && this.at[0]?.length === fs[0].path.length;
    this.m = m;
    this.goal = goal;
    this.fs = fs;
    this.from = same ? this.at.map((p) => p.slice()) : fs.map((f) => f.path);
    this.fromRange = same ? [...this.atRange] : range;
    this.range = range;
    this.growing = how === "grow" || !same;
    this.lasts = still.matches || how === "now" && same ? 0 : this.growing ? 1100 : 380;
    this.began = performance.now();
    if (this.growing) {
      this.fromRange = range;
      this.at = fs.map((f) => f.path.slice());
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
    let best = -1, near = 26;
    this.at.forEach((p, j) => {
      const d = Math.abs(this.y(p[a] + (p[a + 1] - p[a]) * k) - y);
      if (d < near) {
        near = d;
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
    const d = v, model = readModel(d.model);
    let before;
    try {
      if (d.before) {
        const m = readModel(d.before.model);
        before = { model: m, now: fitNow(m, d.before.now) };
      }
    } catch {
    }
    return {
      id: String(d.id),
      ...d.example ? { example: true } : {},
      created: Number(d.created) || 0,
      changed: Number(d.changed) || 0,
      model,
      now: fitNow(model, d.now),
      talk: (Array.isArray(d.talk) ? d.talk : []).filter((l) => l && typeof l.text === "string").map((l) => ({ who: l.who === "you" ? "you" : "agent", text: l.text, at: Number(l.at) || 0 })),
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
  const all = await Promise.all((await state().keys()).filter((k) => k.startsWith(KEY)).map((k) => state().get(k)));
  const order = EXAMPLES.map((e) => e.id);
  return all.map(revive).filter((d) => d !== null).sort((a, b) => Number(!!a.example) - Number(!!b.example) || (a.example ? order.indexOf(a.id) - order.indexOf(b.id) : b.created - a.created));
}
var fromExample = (e) => ({ id: e.id, example: true, created: 0, changed: 0, model: e.model, now: startOf(e.model), talk: [] });
async function read(id) {
  return revive(await state().get(KEY + id));
}
async function save(d, from) {
  d.changed = Date.now();
  d.talk = d.talk.slice(-30);
  await state().set(KEY + d.id, json(d));
  tell(d.id, from);
}
async function add(model, from, talk = []) {
  if ((await state().keys()).filter((k) => k.startsWith(KEY)).length >= MAX) throw new Error(`The lab holds ${MAX} decisions. Delete one first.`);
  const at = Date.now(), d = { id: `${at.toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, "0")}`, created: at, changed: at, model, now: startOf(model), talk };
  await save(d, from);
  return d;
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
    const d = e;
    cb(String(d?.id), String(d?.from));
  });
}
function results(d) {
  const { model: m, now } = d, fs = futures(m, now), s = swings(m, now.goal, held(m, now)), mid = middle(fs), most = mattersMost(s);
  return {
    odds_in_100: odds(m, now.goal, fs),
    goal: `${m.outcome.label} ${m.outcome.better === "less" ? "at or below" : "at or above"} ${show(now.goal, m.outcome)} after ${length(m)}`,
    middle_half_ends_between: [show(mid.low, m.outcome), show(mid.high, m.outcome)],
    ...m.choices ? { choices: m.choices.map((c, i) => ({ label: c.label, odds_in_100: odds(m, now.goal, futures(m, now, i)), chosen: i === now.choice })) } : {},
    matters_most: most < 0 ? null : m.doubts[most].label,
    doubts: m.doubts.map((x, k) => ({ id: x.id, label: x.label, low: now.ranges[x.id][0], high: now.ranges[x.id][1], odds_if_low: s[k].moves ? s[k].low : null, odds_if_high: s[k].moves ? s[k].high : null })),
    surprises: m.surprises.map((x, i) => ({ label: x.label, thrown_in: now.on.some((o) => o.i === i) }))
  };
}
function putSurprise(d, s) {
  let i = d.model.surprises.findIndex((x) => x.label.toLowerCase() === s.label.toLowerCase());
  const surprises = [...d.model.surprises];
  if (i < 0) {
    if (surprises.length >= 12) throw new Error("This decision has 12 surprises already.");
    i = surprises.push(s) - 1;
  } else surprises[i] = s;
  d.model = { ...d.model, surprises };
  d.now = { ...d.now, on: [...d.now.on.filter((o) => o.i !== i), { i, shift: 0 }] };
}
function serveTools(from) {
  const found = async (id) => {
    const d = await read(String(id));
    if (!d) throw new Error("There is no decision with that id. Call list_decisions.");
    return d;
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
    const d = await add(readModel(input), from);
    await setLast(d.id, from);
    return { ok: true, id: d.id, ...results(d) };
  });
  serve("list_decisions", async () => ({
    decisions: (await readAll()).filter((d) => !d.example).map((d) => ({ id: d.id, question: d.model.question, odds_in_100: odds(d.model, d.now.goal, futures(d.model, d.now)), changed: new Date(d.changed).toISOString() }))
  }));
  serve("get_decision", async ({ id }) => {
    const d = await found(id);
    return { ok: true, id: d.id, question: d.model.question, ...results(d), model: bake(d.model, d.now) };
  });
  serve("add_surprise", async ({ id, label, effects }) => {
    const d = await found(id), was = results(d).odds_in_100;
    putSurprise(d, readSurprise({ label, effects }, d.model));
    await save(d, from);
    return { ok: true, odds_before: was, ...results(d) };
  });
  serve("set_doubt", async ({ id, doubt, low, high }) => {
    const d = await found(id), was = results(d).odds_in_100;
    setRange(d, String(doubt), Number(low), Number(high));
    await save(d, from);
    return { ok: true, odds_before: was, ...results(d) };
  });
}
function setRange(d, id, low, high) {
  const x = d.model.doubts.find((y) => y.id === id);
  if (!x) throw new Error(`There is no doubt "${id}". There are: ${d.model.doubts.map((y) => y.id).join(", ")}.`);
  if (![low, high].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e15)) throw new Error("low and high must be numbers.");
  const lo = Math.min(low, high), hi = Math.max(low, high);
  if (lo < x.min || hi > x.max) d.model = { ...d.model, doubts: d.model.doubts.map((y) => y === x ? { ...x, min: Math.min(x.min, lo), max: Math.max(x.max, hi) } : y) };
  d.now = { ...d.now, ranges: { ...d.now.ranges, [id]: [lo, hi] } };
}

// src/widget.ts
serveTools("tools-widget");
var box = document.querySelector(".widget");
var title = document.querySelector(".title");
var number = document.querySelector(".odds b");
var says = document.querySelector(".odds span");
var chart = new Chart(document.querySelector(".chart"), true);
var shown = "";
async function draw() {
  const [all, last] = await Promise.all([readAll(), lastOpened()]);
  const d = all.find((x) => x.id === last) ?? all[0];
  if (!d) {
    title.textContent = "What-if lab";
    number.textContent = "";
    says.textContent = "What are you deciding?";
    box.setAttribute("aria-label", "Open What-if lab");
    return;
  }
  const fs = futures(d.model, d.now), n = odds(d.model, d.now.goal, fs);
  title.textContent = d.model.question;
  number.textContent = String(n);
  says.textContent = innerWidth > 250 ? `in 100${goalWords(d.model, d.now.goal)}` : "in 100";
  box.setAttribute("aria-label", `${d.model.question} ${n} in 100 futures${goalWords(d.model, d.now.goal)}. Open What-if lab`);
  chart.set(d.model, d.now.goal, fs, rangeOf(fs, d.now.goal), shown === d.id ? "move" : "grow");
  shown = d.id;
}
var redraw = () => void draw().catch((e) => {
  says.textContent = e instanceof Error ? e.message : String(e);
});
onChanged(redraw);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") redraw();
});
box.addEventListener("click", () => void window.lobby.openPage());
box.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    void window.lobby.openPage();
  }
});
redraw();
