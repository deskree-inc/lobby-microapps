// Small helpers for building the page. Text only ever goes on as text.
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Kid = Node | string | false | null | undefined;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("aria-") || k.startsWith("data-") || k === "role" || k === "for") e.setAttribute(k, String(v));
    else if (k.startsWith("--")) e.style.setProperty(k, String(v));
    else (e as unknown as Record<string, unknown>)[k] = v;
  }
  e.append(...kids.filter((k): k is Node | string => k !== false && k !== null && k !== undefined));
  return e;
}
export const button = (text: string, onclick: () => void, className = "btn", props: Record<string, unknown> = {}) => h("button", { type: "button", className, onclick, ...props }, text);
export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : more}`;
/** A file's name without its folders, keeping the page after it. */
export const short = (from: string) => from.slice(from.lastIndexOf("/") + 1);
/** Tells a screen reader what changed. */
export const announce = (text: string) => { $("said").textContent = text; };

/** The line of the notes an answer rests on, with the marker drawn over it. */
export function passage(around: readonly [string, string], quote: string, from: string): HTMLElement {
  return h("figure", { className: "passage" }, h("blockquote", {}, around[0], h("mark", {}, quote), around[1]), h("figcaption", {}, short(from)));
}
