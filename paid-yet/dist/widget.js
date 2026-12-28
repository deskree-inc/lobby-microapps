// src/dates.ts
var MONTHS = {};
var names = [
  "january janvier januar enero janeiro gennaio januari jan ene janv gen",
  "february f\xE9vrier fevrier februar febrero fevereiro febbraio februari feb f\xE9v fev f\xE9vr",
  "march mars m\xE4rz marz marzo mar\xE7o marco maart mar m\xE4r mrt",
  "april avril abril aprile apr avr abr",
  "may mai mayo maio maggio mei maj mag",
  "june juin juni junio junho giugno jun giu",
  "july juillet juli julio julho luglio jul juil lug",
  "august ao\xFBt aout agosto augustus augusti aug ago",
  "september septembre septiembre setiembre setembro settembre sep sept set",
  "october octobre oktober octubre outubro ottobre oct okt out ott",
  "november novembre noviembre novembro nov",
  "december d\xE9cembre decembre dezember diciembre dezembro dicembre desember dec d\xE9c dez dic des"
];
names.forEach((l, i) => l.split(" ").forEach((n) => {
  MONTHS[n] = i + 1;
}));
var MONTH = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
function isoOf(y, m, d) {
  const year = y < 100 ? 2e3 + y : y;
  if (year < 1990 || year > 2100 || m < 1 || m > 12 || d < 1) return void 0;
  const t = new Date(Date.UTC(year, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : void 0;
}
var FORMS = [
  [/(?<![\d.])(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?![\d])/gu, (m) => one(isoOf(+m[1], +m[3], +m[4]))],
  [/(\d{4})\s?[年년]\s?(\d{1,2})\s?[月월]\s?(\d{1,2})\s?[日일]/gu, (m) => one(isoOf(+m[1], +m[2], +m[3]))],
  [new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th|er|\xBA|\xB0|\\.)?[\\s\\-./]*(?:de |of )?(${MONTH})(?!\\p{L})\\.?,?[\\s\\-./]*(?:de |del )?(\\d{4}|\\d{2})(?!\\d)`, "giu"), (m) => one(isoOf(+m[3], MONTHS[m[2].toLowerCase()], +m[1]))],
  [new RegExp(`(?<!\\p{L})(${MONTH})\\.?[\\s\\-]*(\\d{1,2})(?:st|nd|rd|th)?,?[\\s\\-]+(\\d{4})(?!\\d)`, "giu"), (m) => one(isoOf(+m[3], MONTHS[m[1].toLowerCase()], +m[2]))],
  [/(?<![\d.,/-])(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?![\d/]|[.,-]\d)/gu, (m) => {
    const dmy = isoOf(+m[4], +m[3], +m[1]), mdy = isoOf(+m[4], +m[1], +m[3]);
    if (m[2] === "." || dmy === mdy) return one(dmy);
    return dmy && mdy ? { dmy, mdy } : dmy ? { iso: dmy, dmy } : mdy ? { iso: mdy, mdy } : void 0;
  }]
];
var one = (iso) => iso ? { iso } : void 0;
var dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
var addDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
var daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
function showDay(day, lang, style = "medium") {
  let l;
  try {
    l = lang ? Intl.getCanonicalLocales(lang)[0] : void 0;
  } catch {
  }
  return new Intl.DateTimeFormat(l, { dateStyle: style, timeZone: "UTC" }).format(/* @__PURE__ */ new Date(`${day}T00:00:00Z`));
}

// src/find.ts
var same = (s) => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
var FORMS2 = new Set("ltd limited llc llp inc incorporated corp corporation co company plc gmbh mbh ag kg ug ohg gbr ek sl slu sa sas sarl srl spa bv nv ab as aps oy pty pte sp zoo lda ltda and und et y e i the".split(" "));
function plainName(s) {
  const words = s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}\s&+\-/,]/gu, "").split(/[\s&+\-/,]+/).filter(Boolean), own = words.filter((w) => !FORMS2.has(w));
  return (own.length ? own : words).join("");
}
var akin = (a, b) => {
  const x = plainName(a), y = plainName(b);
  return x === y || Math.min(x.length, y.length) > 3 && (x.startsWith(y) || y.startsWith(x));
};

// src/money.ts
var SIGNS = {
  "\u20AC": "EUR",
  "\xA3": "GBP",
  "\u20B9": "INR",
  "\u20A9": "KRW",
  "\u20AA": "ILS",
  "\u20BA": "TRY",
  "\u20B4": "UAH",
  "\u20AB": "VND",
  "\u20B1": "PHP",
  "\u0E3F": "THB",
  "\u20A6": "NGN",
  "\u20B5": "GHS",
  "\u20B8": "KZT",
  "z\u0142": "PLN",
  "K\u010D": "CZK",
  "US$": "USD",
  "U$S": "USD",
  "C$": "CAD",
  "CA$": "CAD",
  "A$": "AUD",
  "AU$": "AUD",
  "NZ$": "NZD",
  "HK$": "HKD",
  "S$": "SGD",
  "MX$": "MXN",
  "R$": "BRL",
  "NT$": "TWD",
  "B/.": "PAB",
  "S/": "PEN",
  "RM": "MYR",
  "Rp": "IDR",
  "Fr.": "CHF",
  R: "ZAR",
  Dhs: "AED",
  "Rs.": "Rs",
  "kr.": "kr",
  Kr: "kr"
};
var SHARED = {
  $: ["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "MXN", "ARS", "CLP", "COP", "UYU", "TWD"],
  "\xA5": ["JPY", "CNY"],
  kr: ["SEK", "NOK", "DKK", "ISK"],
  Rs: ["INR", "PKR", "LKR", "NPR"]
};
var CODES = ["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "CHF", "JPY", "CNY", "SEK", "NOK", "DKK", "ISK", "PLN", "CZK", "HUF", "RON", "BGN", "TRY", "UAH", "GEL", "ILS", "AED", "SAR", "QAR", "KWD", "BHD", "OMR", "JOD", "EGP", "MAD", "TND", "ZAR", "NGN", "KES", "GHS", "UGX", "TZS", "INR", "PKR", "LKR", "NPR", "BDT", "SGD", "MYR", "IDR", "THB", "VND", "PHP", "KRW", "TWD", "HKD", "KZT", "MXN", "BRL", "ARS", "CLP", "COP", "PEN", "UYU", "PAB", "CRC", "GTQ", "DOP", "XOF", "XAF"];
var esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
var marks = [...Object.keys(SIGNS), ...Object.keys(SHARED)].sort((a, b) => b.length - a.length).map(esc).join("|");
var MARK = `(?<![\\p{L}])(?:${CODES.join("|")})(?![\\p{L}])|(?<![\\p{L}])(?:${marks})`;
var NUMBER = String.raw`\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,'’]\d+)*`;
var ONE = new RegExp(`(?:(${MARK})[ \\u00a0]{0,2})?(?:(${MARK})[ \\u00a0]{0,2})?([-\u2212\u2013(]?[ ]?)(?:(${MARK})[ \\u00a0]{0,2})?(?<![\\d.,'\u2019])(${NUMBER})(?:[.,][-\u2013]{1,2})?(\\)?)(?:[ \\u00a0]{0,2}(${MARK})(?!\\d))?`, "gu");
var isShared = (cur) => cur in SHARED;
var tag = (lang) => {
  try {
    return lang ? Intl.getCanonicalLocales(lang)[0] : void 0;
  } catch {
    return void 0;
  }
};
function show(value, cur, lang) {
  const n = value / 1e3, digits = value % 10 ? 3 : value % 1e3 ? 2 : 0, l = tag(lang);
  if (/^[A-Z]{3}$/.test(cur)) {
    const sign = new Intl.NumberFormat(l, { style: "currency", currency: cur }).formatToParts(1).find((x) => x.type === "currency")?.value ?? "";
    const o = { style: "currency", currency: cur, ...isShared(sign) ? { currencyDisplay: "code" } : {} }, usual = new Intl.NumberFormat(l, o).resolvedOptions().minimumFractionDigits ?? 2;
    return new Intl.NumberFormat(l, digits > usual ? { ...o, minimumFractionDigits: digits } : o).format(n);
  }
  const s = new Intl.NumberFormat(l, { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(n);
  return !cur ? s : cur === "$" || cur === "\xA5" ? `${cur}${s}` : `${s} ${cur}`;
}

// src/invoices.ts
var PAID_FOLDER = /(?:^|\/)(?:_|\d+[-_. ]*)?(?:paid|pagad[ao]s?|pag[ao]s?|cobrad[ao]s?|pay[ée]e?s?|bezahlt|pagat[ei]|betaald|betalt|betald[ae]?)(?=\/)/iu;
var inPaidFolder = (path) => PAID_FOLDER.test(path.normalize("NFC"));
var fileOf = (path) => path.slice(path.lastIndexOf("/") + 1);
var KINDS = { invoice: "An invoice", credit: "A credit note", quote: "A quote or an order, not an invoice", receipt: "A receipt, already paid", other: "Not an invoice" };
function orderOf(all) {
  const seen = new Set(all.flatMap((i) => i.order ? [i.order] : []));
  return seen.size === 1 && !seen.has("both") ? [...seen][0] : void 0;
}
function dayFrom(d, order) {
  return d && (d.iso ?? (order ? d[order] : void 0));
}
function senders(all) {
  const by = /* @__PURE__ */ new Map();
  for (const i of all) {
    if (i.kind !== "invoice" || i.source === "hand" || i.out) continue;
    const name = i.from?.text ?? "", key = plainName(name), s = by.get(key) ?? { key, name, count: 0 };
    s.count++;
    by.set(key, s);
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}
var mustAsk = (all, set) => !set.me && senders(all).length > 0;
function rows(all, set, today) {
  const me = set.me, folder = set.order ?? orderOf(all.filter((i) => i.kind === "invoice" && (!me || me.includes(plainName(i.from?.text ?? "")))));
  const out = all.map((i) => one2(i, set, folder, today));
  const groups = [];
  for (const r of out) {
    if (r.inv.kind !== "invoice" || r.state === "aside") continue;
    const g = groups.find((x) => x.some((o) => r.inv.print && o.inv.print === r.inv.print || r.number && same(o.number) === same(r.number) && akin(o.customer, r.customer)));
    if (g) g.push(r);
    else groups.push([r]);
  }
  for (const g of groups) {
    if (g.length < 2) continue;
    const touched = (r) => Number(r.inv.paid !== void 0 || r.inv.payments.length > 0) * 2 + Number(!!r.inv.fix);
    g.sort((a, b) => touched(b) - touched(a) || Number(b.state === "paid") - Number(a.state === "paid") || Number(!!a.inv.gone) - Number(!!b.inv.gone) || Number(a.inv.source === "picture") - Number(b.inv.source === "picture") || a.inv.path.length - b.inv.path.length || (a.inv.path < b.inv.path ? -1 : 1));
    const [first, ...rest] = g;
    for (const r of rest) {
      const alike = r.inv.print && r.inv.print === first.inv.print || r.inv.source === "picture" && !r.inv.fix?.seen || r.value === first.value && r.cur === first.cur && (r.due === first.due || !r.due || !first.due);
      if (alike) {
        if (r.state === "paid" && first.state !== "paid" && first.inv.paid !== false) {
          first.state = "paid";
          first.why = r.why;
          first.doubts = [];
        }
        first.copies.push(r.inv.path);
        r.state = "aside";
        r.why = `Another copy of ${label(first)}`;
        r.doubts = [];
        continue;
      }
      const say = (o) => `${fileOf(o.inv.path) || "One you entered"} has the same number but not the same ${o.value === first.value && r.value === first.value ? "due date" : "amount"}. If one replaces the other, leave the old one out.`;
      if (first.state !== "paid" && !first.inv.fix?.seen) {
        first.doubts.push({ field: "copy", text: say(r) });
        first.state = "check";
      }
      if (r.state !== "paid" && !r.inv.fix?.seen) {
        r.doubts.push({ field: "copy", text: say(first) });
        r.state = "check";
      }
    }
  }
  const open = (r) => r.state === "overdue" || r.state === "coming" || r.state === "check";
  out.forEach((r, n) => {
    if (r.number || !open(r) || r.inv.kind !== "invoice" || r.inv.fix?.seen || r.value === void 0) return;
    const twin = out.find((o, m) => m < n && open(o) && o.inv.kind === "invoice" && o.value === r.value && o.cur === r.cur && o.due === r.due && o.issued === r.issued && akin(o.customer, r.customer));
    if (twin) {
      r.doubts.push({ field: "copy", text: `${fileOf(twin.inv.path) || "One you entered"} says the same, and this one has no number. If it is another copy, leave it out.` });
      r.state = "check";
    }
  });
  for (const c of out) {
    if (c.inv.kind !== "credit" || c.inv.out || me && c.inv.from && !me.includes(plainName(c.inv.from.text))) continue;
    const about = same(c.inv.about ?? ""), theirs = c.inv.customer?.text, theirsOnly = (of2) => theirs ? of2.filter((r) => akin(r.customer, theirs)) : [];
    const invoices = out.filter((r) => r.inv.kind === "invoice" && r.state !== "aside"), named = about ? invoices.filter((r) => same(r.number) === about) : [];
    const of = named.length ? theirsOnly(named).length ? theirsOnly(named) : named : theirsOnly(invoices);
    if (!of.length) {
      c.why = "A credit note, but not for an invoice in here";
      continue;
    }
    for (const r of of) {
      if (!open(r)) continue;
      r.credits.push(c.inv.id);
      if (r.inv.fix?.credits?.includes(c.inv.id)) continue;
      r.doubts.push({ field: "credit", text: `${fileOf(c.inv.path)} is a credit note for ${named.length ? "it" : `${r.customer}, and doesn't say for which invoice`}${c.inv.amount ? `, ${c.inv.amount.text}` : ""}. ${after(r.left, c.inv.amount && Math.abs(c.inv.amount.value), r.cur, c.inv.amount?.cur, r.inv.amount?.cur)}` });
      r.state = "check";
    }
  }
  return out;
}
function after(value, less, cur, theirs, ours) {
  return value !== void 0 && less !== void 0 && theirs === ours && less < value ? `That would leave ${show(value - less, cur)}. Write what is still owed.` : "Write what is still owed.";
}
var label = (r) => r.number ? `invoice ${r.number}` : fileOf(r.inv.path) || "an invoice you entered";
function one2(inv, set, folder, today) {
  const fix = inv.fix ?? {}, doubts = [], seen = !!fix.seen, order = inv.order && inv.order !== "both" ? inv.order : folder;
  const doubt = (field, text, either) => {
    doubts.push({ field, text, ...either ? { either } : {} });
  };
  const customer = fix.customer ?? inv.customer?.text ?? "", number = fix.number ?? inv.number?.text ?? "";
  const value = fix.value ?? inv.amount?.value;
  let cur = fix.cur ?? inv.amount?.cur ?? "";
  cur = set.signs?.[cur] ?? cur;
  let issued = dayFrom(inv.issued, order), due = fix.due, how = fix.due ? "you" : void 0;
  if (!due) {
    const n = inv.days?.n, d = inv.due, s = inv.issued;
    let mine = order;
    if (!mine && d?.dmy && d.mdy && n !== void 0 && s) {
      const fits = ["dmy", "mdy"].filter((o) => {
        const a = s.iso ?? s[o], b = d[o];
        return a && b && daysBetween(a, b) === n;
      });
      if (fits.length === 1) mine = fits[0];
    }
    if (mine && !order) issued = dayFrom(s, mine);
    if (d) {
      due = dayFrom(d, mine);
      if (due) how = "says";
      else if (d.dmy && d.mdy) doubt("due", `${d.text} can be read two ways.`, [d.dmy, d.mdy]);
    } else if (n !== void 0 && s) {
      const sent = dayFrom(s, mine);
      if (sent) {
        due = addDays(sent, n);
        how = "terms";
      } else if (s.dmy && s.mdy) doubt("due", `It is due ${n ? `${n} days after it was sent` : "when it was sent"}, but ${s.text} can be read two ways.`, [addDays(s.dmy, n), addDays(s.mdy, n)]);
    }
    if (!due && !doubts.length) doubt("due", inv.odd.due ?? (inv.kind === "invoice" ? "It gives no due date." : ""));
    else if (due && inv.odd.due) doubt("due", inv.odd.due);
    if (due && issued && due < issued) doubt("due", `It would be due before it was sent, on ${showDay(issued)}.`);
    else if (due && issued && daysBetween(issued, due) > 366) doubt("due", `It would be due more than a year after it was sent, on ${showDay(issued)}.`);
  }
  if (fix.value === void 0) {
    if (value === void 0 || inv.odd.amount) doubt("amount", inv.odd.amount ?? "It doesn't say how much.");
  }
  if (!cur && value !== void 0) doubt("currency", inv.odd.currency ?? "It doesn't say in which currency.");
  if (!customer) doubt("customer", inv.odd.customer ?? "It doesn't say who it is for.");
  if (inv.partLine && !inv.payments.length && fix.value === void 0) doubt("part", `It says \u201C${inv.partLine.quote}\u201D. ${after(value, inv.partLine.value, cur, inv.partLine.cur || inv.amount?.cur, inv.amount?.cur)}`);
  else if (inv.odd.part && !seen) doubt("part", inv.odd.part);
  if (inv.instead && !seen) doubt("copy", `This file held ${inv.instead} before, which is kept. If this is the same one, leave one of the two out.`);
  if (inv.scan && !seen) doubts.unshift({ field: "picture", text: "This is a scan. A computer read the words off it, so a digit may be wrong. Hold it against the page." });
  if (inv.source === "picture" && !seen) doubts.unshift({ field: "picture", text: "Your agent read this off a picture, so nothing could be checked. Hold it against the picture." });
  const paidSoFar = inv.payments.reduce((n, p) => n + p.value, 0), left = value === void 0 ? void 0 : Math.max(0, value - paidSoFar);
  const late = due ? daysBetween(due, today) : 0;
  const base = { inv, customer: customer || "No name found", number, cur, late, doubts, copies: [], credits: [], ...value === void 0 ? {} : { value }, ...left === void 0 ? {} : { left }, ...issued ? { issued } : {}, ...due ? { due } : {}, ...how ? { how } : {} };
  const from = inv.from?.text ?? "", sender = plainName(from), known = !set.me || set.me.includes(sender) || inv.mine || inv.source === "hand";
  const near = !known && !set.others?.includes(sender) && (!sender || set.me.some((m) => m && akin(m, sender)));
  const aside = inv.out ? "You left it out" : inv.kind !== "invoice" && !inv.mine ? KINDS[inv.kind] : known || near ? "" : sender ? `From ${from}, not from you` : "It doesn't say who it is from";
  if (near && !aside && !seen) doubt("from", sender ? `It is from ${from}. Check that this is you.` : "It doesn't say who it is from. Check that it is one of yours.");
  if (aside) return { ...base, state: "aside", why: aside, doubts: [] };
  const paid = inv.paid ? `You marked it paid on ${showDay(inv.paid)}` : inv.paid === false ? "" : value !== void 0 && paidSoFar >= value && inv.payments.length ? `Paid in ${inv.payments.length === 1 ? "one payment" : `${inv.payments.length} payments`}, the last on ${showDay(inv.payments.at(-1).on)}` : inPaidFolder(inv.path) ? "Its file is in your folder of paid ones" : inv.paidLine && inv.source === "text" ? `It says \u201C${inv.paidLine.quote}\u201D` : "";
  if (paid) return { ...base, state: "paid", why: paid, doubts: [] };
  return { ...base, state: doubts.length ? "check" : late > 0 ? "overdue" : "coming", why: "" };
}
function sums(of, state) {
  const by = /* @__PURE__ */ new Map();
  for (const r of of) {
    if (r.state !== state || r.left === void 0) continue;
    const s = by.get(r.cur) ?? { cur: r.cur, value: 0, count: 0 };
    s.value += r.left;
    s.count++;
    by.set(r.cur, s);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || (a.cur < b.cur ? -1 : 1));
}
var owed = (r) => r.left === void 0 ? "Amount not found" : show(r.left, r.cur);
var KEY = "inv.";
var isInvoice = (v) => typeof v === "object" && v !== null && typeof v.id === "string" && typeof v.path === "string" && Array.isArray(v.payments) && Array.isArray(v.reminded) && typeof v.odd === "object";
async function readInvoices() {
  const keys = (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY));
  return (await Promise.all(keys.map((k) => window.lobby.state.get(k)))).filter(isInvoice);
}
async function readSettings() {
  const v = await window.lobby.state.get("settings");
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
var last = Promise.resolve();
function inTurn(job) {
  const p = last.then(job, job);
  last = p.catch(() => void 0);
  return p;
}
var changeSettings = (change) => inTurn(async () => {
  const next = change(await readSettings());
  await window.lobby.state.set("settings", next);
  return next;
});

// src/tools.ts
function serveTools() {
  document.modelContext.registerTool({
    name: "list_unpaid",
    execute: async ({ customer }) => {
      const today = dayOf(/* @__PURE__ */ new Date()), known = await readInvoices(), set = await readSettings(), all = rows(known, set, today), want = customer?.trim().toLowerCase();
      if (mustAsk(known, set)) return { today, unpaid: [], note: "Not known yet: the folder holds invoices from several senders, and the person still has to open the app and say which of them they are." };
      const of = all.filter((r) => (r.state === "overdue" || r.state === "coming" || r.state === "check") && (!want || r.customer.toLowerCase().includes(want))).sort((a, b) => b.late - a.late);
      const tell = (r) => ({
        customer: r.customer,
        ...r.number ? { number: r.number } : {},
        ...r.left === void 0 ? {} : { still_owed: show(r.left, r.cur, "en-GB"), currency: r.cur || "not known" },
        ...r.due ? { due: r.due, days_late: Math.max(0, r.late) } : {},
        ...r.state === "check" ? { to_check: r.doubts.map((d) => d.text) } : {},
        ...r.inv.reminded.length ? { reminded_on: r.inv.reminded.slice(-5) } : {},
        file: fileOf(r.inv.path) || "entered by hand"
      });
      const told = (n) => ({ today, unpaid: of.slice(0, n).map(tell), ...of.length > n ? { not_shown: of.length - n } : {}, note: "Invoices with to_check are doubtful: do not state their amount or date as certain. Payments are only known when the person marked them." });
      for (let n = Math.min(of.length, 200); ; n = Math.floor(n / 2)) {
        const r = told(n);
        if (n === 0 || new TextEncoder().encode(JSON.stringify(r)).length < 9e4) return r;
      }
    }
  });
}

// src/watch.ts
async function wake(now = /* @__PURE__ */ new Date()) {
  const set = await readSettings(), today = dayOf(now);
  if (mustAsk(await readInvoices(), set)) return;
  if (!set.tell || set.told === today || now.getHours() < 8) return;
  let mine = false;
  await changeSettings((s) => {
    mine = s.told !== today;
    return mine ? { ...s, told: today } : s;
  });
  if (!mine) return;
  const since = set.told ?? "", late = rows(await readInvoices(), set, today).filter((r2) => r2.state === "overdue" && r2.due < today && r2.due >= since);
  if (!late.length) return;
  const [r] = late, one3 = late.length === 1;
  await window.lobby.notify({ title: one3 ? `${r.customer} is late with ${label(r)}`.slice(0, 80) : `${late.length} invoices are now overdue`, body: (one3 ? `${owed(r)} was due on ${showDay(r.due)}.` : late.map((x) => `${x.customer}, ${owed(x)}`).join("; ")).slice(0, 240) });
}
var canTell = () => typeof window.lobby.onWake === "function" && typeof window.lobby.notify === "function";
var listen = (after2) => {
  if (canTell()) window.lobby.onWake(() => {
    void wake().then(after2, () => void 0);
  });
};

// src/widget.ts
serveTools();
listen(() => void refresh());
var $ = (id) => document.getElementById(id);
async function refresh() {
  try {
    const all = await readInvoices(), set = await readSettings(), today = dayOf(/* @__PURE__ */ new Date()), of = rows(all, set, today);
    const late = of.filter((r) => r.state === "overdue"), check = of.filter((r) => r.state === "check").length, coming = of.filter((r) => r.state === "coming").sort((a, b) => b.late - a.late);
    const total = sums(of, "overdue"), ask = mustAsk(all, set);
    const big = !all.length ? ["Who still owes you?"] : ask ? ["Which are yours?"] : total.length ? total.map((s) => show(s.value, s.cur)) : [check ? `${check} to check` : "Nothing overdue"];
    const oldest = Math.max(0, ...late.map((r) => r.late));
    const small = !all.length ? "Pick your invoices folder" : ask ? "One question, then it counts" : total.length ? `overdue ${late.length === 1 ? "for" : `on ${late.length} invoices, for up to`} ${oldest === 1 ? "1 day" : `${oldest.toLocaleString()} days`}` : coming[0]?.due ? `Next due ${showDay(coming[0].due)}` : "";
    $("big").replaceChildren(...big.slice(0, 3).map((t) => {
      const b = document.createElement("b");
      b.textContent = t;
      return b;
    }));
    $("big").dataset["size"] = String(Math.max(...big.map((t) => t.length)) > 11 || big.length > 1 ? "s" : "l");
    $("text").textContent = small + (big.length > 3 ? `, and ${big.length - 3} more currencies` : "");
    $("check").textContent = total.length && check ? `${check} more to check` : "";
    $("open").className = total.length && !ask ? "late" : "";
  } catch (e) {
    $("text").textContent = e instanceof Error ? e.message : "Your invoices could not be read.";
  }
}
$("open").addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
setInterval(() => {
  if (document.visibilityState === "visible") void refresh();
}, 6e4);
void refresh();
