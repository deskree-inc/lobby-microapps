// Small helpers for building the page out of elements, and the form controls its settings pages share. Text always
// goes on as text, never as markup.
import { rock } from "./rock.js";

const SVG = "http://www.w3.org/2000/svg";

export const $ = (selector, within = document) => within.querySelector(selector);
export const $$ = (selector, within = document) => [...within.querySelectorAll(selector)];

// An element with its attributes and children. `text` is its text, `on` its listeners; true sets a bare attribute,
// and false, null and undefined leave one out.
export function fill(node, attrs = {}, kids = []) {
  for (const [name, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (name === "text") node.textContent = value;
    else if (name === "on") for (const [type, heard] of Object.entries(value)) node.addEventListener(type, heard);
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...kids.flat(Infinity).filter((kid) => kid != null && kid !== false));
  return node;
}
export const el = (tag, attrs, ...kids) => fill(document.createElement(tag), attrs, kids);
export const svg = (tag, attrs, ...kids) => fill(document.createElementNS(SVG, tag), attrs, kids);
export const icon = (name, cls = "ic") => svg("svg", { class: cls, "aria-hidden": "true" }, svg("use", { href: `#i-${name}` }));

// A click, and Enter or Space, on something that is not a button. A key pressed on a button inside it is that button's.
export const press = (heard) => ({ click: heard, keydown: (e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); heard(e); } } });

// An Oby: its own rock when given its spec (rock.js), else the page's plain rock in a colour.
export function rockIn(color, cls = "") {
  if (typeof color === "object") return rock(color, { cls });
  const node = svg("svg", { class: `oby ${cls}`.trim(), "aria-hidden": "true" }, svg("use", { href: "#oby" }));
  node.style.setProperty("--c", color);
  return node;
}

// ── Settings rows and controls ──────────────────────────────────────────────────────────────────────────────────
// A control is drawn from its value and calls `change` with a new one. `key` names it, so that the page, drawn again
// after a change, can put the focus back where it was.

// A group: its heading, the line under it, then its rows in one list.
export const group = (title, sub, ...rows) =>
  el("section", { class: "o-group" }, title && el("div", { class: "c-sh normal", text: title }), sub && el("p", { class: "o-sub", text: sub }), el("div", { class: "x-setlist" }, rows));

// A row: its label and the line under it, then what trails it. A row that is `under` puts its control below the label.
export const line = (label, sub, ...trail) =>
  el("div", { class: "x-set" }, el("div", { class: "grow" }, el("div", { class: "l" }, label), sub && el("div", { class: "d" }, sub)), trail);
export const under = (label, sub, control) =>
  el("div", { class: "x-set o-under" }, el("div", { class: "grow" }, el("div", { class: "l" }, label), sub && el("div", { class: "d" }, sub)), control);

export const tag = (text) => el("span", { class: "c-tag", text });
export const button = (text, heard, cls = "") => el("button", { type: "button", class: `c-btn ${cls}`.trim(), text, on: heard && { click: heard } });

export const toggle = (key, on, change, label) =>
  el("button", { type: "button", class: `c-switch${on ? " on" : ""}`, role: "switch", "aria-checked": String(on), "aria-label": label, "data-key": key, on: { click: () => change(!on) } });

// Options are [value, words] pairs, or plain words that are their own value.
const pairs = (options) => options.map((o) => (Array.isArray(o) ? o : [o, o]));

export const choice = (key, options, value, change, label) =>
  el("div", { class: "c-seg", role: "radiogroup", "aria-label": label },
    pairs(options).map(([v, words]) => el("span", { class: v === value ? "on" : null, role: "radio", "aria-checked": String(v === value), tabindex: "0", "data-key": `${key}:${v}`, text: words, on: press(() => change(v)) })));

export const pick = (key, options, value, change, label) =>
  el("select", { class: "c-select", "aria-label": label, "data-key": key, on: { change: (e) => change(e.target.value) } },
    pairs(options).map(([v, words]) => el("option", { value: v, selected: String(v) === String(value), text: words })));

export const field = (key, value, change, { label, ph, type = "text", cls = "" } = {}) =>
  el("input", { class: `c-input ${cls}`.trim(), type, value, placeholder: ph, "aria-label": label, "data-key": key, on: { change: (e) => change(type === "number" ? Number(e.target.value) : e.target.value) } });

export const area = (key, value, change, { label, ph } = {}) => {
  const node = el("textarea", { class: "c-textarea", placeholder: ph, "aria-label": label, "data-key": key, on: { change: (e) => change(e.target.value) } });
  node.value = value;
  return node;
};

// Words and names in a list: each with a way to take it out, then a field that adds one on Enter.
export const chips = (key, list, change, { label, ph }) =>
  el("div", { class: "x-chips o-chips" },
    list.map((item) => el("span", { class: "x-chip" }, item,
      el("button", { type: "button", class: "o-x", "aria-label": `Remove ${item}`, text: "×", on: { click: () => change(list.filter((i) => i !== item)) } }))),
    el("input", { class: "c-input o-chip-in", placeholder: ph, "aria-label": label, "data-key": key, on: { keydown: (e) => {
      const word = e.target.value.trim();
      if (e.key === "Enter" && word && !list.includes(word)) change([...list, word]);
    } } }));

// Some of a known set, each pressed in or out.
export const some = (key, options, list, change) =>
  el("div", { class: "x-chips" },
    pairs(options).map(([v, words]) => el("button", { type: "button", class: `x-chip${list.includes(v) ? " on" : ""}`, "aria-pressed": String(list.includes(v)), "data-key": `${key}:${v}`, text: words,
      on: { click: () => change(list.includes(v) ? list.filter((i) => i !== v) : [...list, v]) } })));

// A command to run in Terminal, with a button that copies it.
export const command = (text) =>
  el("div", { class: "o-command" }, el("code", { text }), button("Copy", () => navigator.clipboard?.writeText(text).catch(() => undefined), "ghost"));
