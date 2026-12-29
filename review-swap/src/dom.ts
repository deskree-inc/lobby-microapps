// Small helpers for building the page. Text only ever goes on as text.
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Kid = Node | string | false | null | undefined;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("aria-") || k.startsWith("data-") || k === "role" || k === "for") e.setAttribute(k, String(v));
    else (e as unknown as Record<string, unknown>)[k] = v;
  }
  e.append(...kids.filter((k): k is Node | string => k !== false && k !== null && k !== undefined));
  return e;
}
export const button = (text: string, onclick: (e: MouseEvent) => void, className = "btn", props: Record<string, unknown> = {}) => h("button", { type: "button", className, onclick, ...props }, text);
export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : more}`;
export const when = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
/** Copies text and says so on the button. (The page's origin is opaque, so the clipboard API is not there.) */
export function copier(text: string, label: string, said = "Copied", className = "btn"): HTMLButtonElement {
  let back = 0;
  const b = button(label, () => {
    const t = h("textarea", { value: text, className: "unseen", "aria-hidden": "true" });
    document.body.append(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    b.focus();
    b.textContent = ok ? said : "Couldn't copy";
    clearTimeout(back);
    back = window.setTimeout(() => { b.textContent = label; }, 1600);
  }, className);
  return b;
}
/** Tells a screen reader what changed. */
export const announce = (text: string) => { $("said").textContent = text; };
