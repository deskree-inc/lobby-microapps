// src/accounts.ts
var shown = (a2) => a2.list.filter((x) => !a2.hidden.includes(x.key));
var INDEX = "projects";
var stateKey = (folder) => {
  let a2 = 5381, b = 52711;
  for (const c of folder) {
    const n = c.codePointAt(0);
    a2 = (Math.imul(a2, 33) ^ n) >>> 0;
    b = Math.imul(b, 31) + n >>> 0;
  }
  return `accounts:${a2.toString(36)}${b.toString(36)}`;
};
var isAccount = (x) => {
  const a2 = x;
  return !!a2 && typeof a2.key === "string" && typeof a2.login === "string" && typeof a2.where === "string" && Array.isArray(a2.facts);
};
var folders = async () => {
  const v = await window.lobby.state.get(INDEX).catch(() => void 0);
  return Array.isArray(v) ? v.filter((f) => typeof f === "string") : [];
};
async function readAll() {
  const found = await Promise.all((await folders()).map((f) => window.lobby.state.get(stateKey(f)).catch(() => void 0)));
  return found.flatMap((v) => {
    const x = v;
    return x && typeof x.folder === "string" && Array.isArray(x.list) ? [{ ...x, list: x.list.filter(isAccount), hidden: Array.isArray(x.hidden) ? x.hidden : [], notes: x.notes ?? {} }] : [];
  });
}

// src/dom.ts
var $ = (id) => document.getElementById(id);

// src/find.ts
var SKIP = new Set("a an the of on in at to for with and or but who whose that which lots lot many some is are has have had be been its it one user users account accounts person someone somebody i want need test testing login log sign as from by their there my me can".split(" "));
var NUMBERS = { zero: "0", no: "0", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", none: "0" };
var SAME = [["expired", "ended", "over", "lapsed"], ["company", "organisation", "organization", "org", "workspace", "team"], ["admin", "administrator"], ["empty", "blank", "new", "fresh"], ["free", "unpaid"], ["paid", "paying", "subscribed", "pro"], ["declined", "failed", "refused"], ["readonly", "viewer"], ["banned", "blocked", "suspended", "disabled"], ["2fa", "mfa", "two-factor"]];
var stem = (w) => {
  const s = w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("s") && !/ss$|us$/.test(w) ? w.slice(0, -1) : w;
  return NUMBERS[s] ?? s;
};
var tokens = (s) => s.toLowerCase().replace(/two[- ]factor/g, "2fa").replace(/read[- ]only/g, "readonly").replace(/(\d),(?=\d{3})/g, "$1").split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem);
var NOT = /\b(no|not|never|none|nothing|without|cannot)\b|n['’]t\b/i;
var group = (w) => SAME.find((g) => g.includes(w)) ?? [w];
function rank(query, list, notes = {}) {
  const wanted = [...new Set(tokens(query).filter((w) => !SKIP.has(w)))];
  return list.map((account, i) => {
    const facts = account.facts.map((f) => ({ f, w: tokens(f), not: NOT.test(f) && !NOT.test(query) }));
    const more = [[account.role, 3], [account.where, 2], [account.about, 1.5], [notes[account.key], 3], [account.name, 2], [account.login, 2]].map(([t, n]) => ({ w: tokens(String(t ?? "")), n }));
    const hit = /* @__PURE__ */ new Set(), lacks = [];
    let score = 0;
    for (const w of wanted) {
      const any = group(w), has = (words) => words.some((x) => any.includes(x) || w.length > 2 && x.startsWith(w));
      let best2 = 0, against = 0;
      const at = wanted.indexOf(w), next = /^\d+$/.test(w) ? wanted[at + 1] : void 0, count = /^\d+$/.test(wanted[at - 1] ?? "") ? wanted[at - 1] : void 0;
      for (const { f, w: words, not } of facts) if (has(words) && (!next || words.some((x) => group(next).includes(x))) && (!count || words.includes(count) || !words.some((x) => /^\d+$/.test(x)))) {
        if (not) against = 1;
        else {
          hit.add(f);
          best2 = 4;
        }
      }
      for (const m of more) if (has(m.w)) best2 = Math.max(best2, m.n);
      if (best2) score += best2;
      else {
        score += against;
        lacks.push(w);
      }
    }
    return { account, score, all: wanted.length > 0 && !lacks.length, hit, lacks, i };
  }).sort((a2, b) => Number(b.all) - Number(a2.all) || b.score - a2.score || Number(!!b.account.mine) - Number(!!a2.account.mine) || a2.i - b.i);
}

// src/widget.ts
var want = $("want");
var out = $("answer");
var login = $("login");
var why = $("why");
var a;
var back = 0;
var best = () => {
  const q = want.value.trim();
  return a && q ? rank(q, shown(a), a.notes).find((f) => f.score > 0) : void 0;
};
function draw() {
  want.hidden = !a;
  if (!a) {
    login.textContent = "Which test account?";
    why.textContent = "Open to read a project.";
    return;
  }
  const f = best();
  login.textContent = f ? f.account.login : want.value.trim() ? "None fits" : "";
  why.textContent = f ? [...f.hit].join(", ") || [f.account.role, f.account.where].filter(Boolean).join(", ") : want.value.trim() ? "Open to ask your agent" : `${shown(a).length} accounts in ${a.name}`;
}
want.addEventListener("input", draw);
out.addEventListener("click", () => {
  const f = best();
  if (!f) return void window.lobby.openPage();
  const t = document.createElement("textarea");
  t.value = f.account.login;
  t.className = "unseen";
  document.body.append(t);
  t.select();
  const ok = document.execCommand("copy");
  t.remove();
  why.textContent = ok ? "Copied" : "Couldn't copy";
  clearTimeout(back);
  back = window.setTimeout(draw, 1600);
});
want.addEventListener("keydown", (e) => {
  if (e.key === "Enter") out.click();
});
var load = async () => {
  a = (await readAll())[0];
  draw();
};
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void load();
});
void load();
