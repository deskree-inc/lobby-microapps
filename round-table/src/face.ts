// The five faces, drawn as SVG and moved by one number: the mood, from -1 (against, brows down) to 1 (for, smiling).
// Each face is built once and only its brows, eyes and mouth change after that.
import { clamp, FaceName } from "./table";

const NS = "http://www.w3.org/2000/svg";
interface Look { skin: string; dark: string; hair: string; brow?: string; lip?: string; cut: "bob" | "short" | "bun" | "curly" | "bald"; top: string; beard?: true; glasses?: true }
const LOOKS: Record<FaceName, Look> = {
  dana: { skin: "#c98d63", dark: "#a86f49", hair: "#2a1a16", cut: "bob", top: "#1f4fd8" },
  omar: { skin: "#e6b48c", dark: "#c98f66", hair: "#3a2a20", cut: "short", top: "#17643f", beard: true, lip: "#f3d9cf" },
  ines: { skin: "#8d5a3b", dark: "#6f4429", hair: "#17110f", cut: "bun", top: "#b8234a" },
  kai: { skin: "#f0c7a2", dark: "#d9a57b", hair: "#a4501f", cut: "curly", top: "#5a3fc0" },
  ivo: { skin: "#f1cdb0", dark: "#d9ab88", hair: "#8d8d92", brow: "#6e6e74", cut: "bald", top: "#2b2b30", glasses: true },
};
const BACK: Partial<Record<Look["cut"], string>> = {
  bob: "M46 92C42 34 74 22 100 22s58 12 54 70c-1 26 2 40 6 56-20 8-100 8-120 0 4-16 7-30 6-56z",
  bun: "M81 20a19 19 0 1 0 38 0a19 19 0 1 0-38 0z",
  curly: "M44 84c-8-10-5-24 4-30-3-13 8-24 20-22 5-11 21-15 31-7 10-8 26-4 31 7 12-2 23 9 20 22 9 6 12 20 4 30z",
};
const FRONT: Record<Look["cut"], string> = {
  bob: "M48 90C46 46 70 32 100 32s53 14 53 62c-14-14-20-24-26-34-16 14-46 20-79 30z",
  bun: "M52 84C50 44 74 32 100 32s50 12 48 52c-8-20-26-30-48-30S60 64 52 84z",
  short: "M50 86C44 40 72 24 104 26c34 0 50 22 46 60-6-8-8-18-10-26-24 4-54 2-74-6-8 8-12 18-16 32z",
  curly: "M50 88C44 50 66 32 100 32s56 18 50 56c-5-5-7-12-8-19-9 3-15 0-19-7-7 7-17 7-23 0-6 7-16 7-23 0-4 7-10 10-19 7-1 7-3 14-8 19z",
  bald: "M50 96c-4-12-3-24 2-32 2 10 3 20 2 32zM150 96c4-12 3-24-2-32-2 10-3 20-2 32z",
};

export interface Face { svg: SVGSVGElement; mood(m: number): void }

export function face(name: FaceName): Face {
  const p = LOOKS[name], svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 200 200");
  svg.setAttribute("aria-hidden", "true");
  const add = (tag: string, attrs: Record<string, string | number>, to: Element = svg) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    to.append(e);
    return e;
  };
  if (BACK[p.cut]) add("path", { d: BACK[p.cut]!, fill: p.hair });
  add("path", { d: "M10 200c4-34 40-40 90-40s86 6 90 40z", fill: p.top });
  add("path", { d: "M82 138h36v28c-8 12-28 12-36 0z", fill: p.dark });
  for (const cx of [51, 149]) add("circle", { cx, cy: 102, r: 9, fill: p.dark });
  add("path", { d: "M52 86c0-34 20-52 48-52s48 18 48 52c0 44-20 74-48 74S52 130 52 86z", fill: p.skin });
  if (p.beard) add("path", { d: "M53 104c4 40 22 58 47 58s43-18 47-58c-6 16-14 22-24 22-8-4-38-4-46 0-10 0-18-6-24-22z", fill: p.hair });
  add("path", { d: FRONT[p.cut], fill: p.hair });
  const eyes = add("g", { class: "eyes" });
  const whites = [79, 121].map((cx) => add("ellipse", { cx, cy: 103, rx: 9, ry: 7, fill: "#fff" }, eyes));
  const pupils = add("g", { class: "pupils", fill: "#17120f" }, eyes);
  for (const cx of [80, 120]) add("circle", { cx, cy: 104, r: 4.6 }, pupils);
  const brows = add("path", { fill: "none", "stroke-linecap": "round", stroke: p.brow ?? p.hair, "stroke-width": 5 });
  if (p.glasses) {
    const g = add("g", { fill: "none", stroke: "#17120f", "stroke-width": 3 });
    for (const cx of [79, 121]) add("circle", { cx, cy: 104, r: 15 }, g);
    add("path", { d: "M94 102q6-4 12 0" }, g);
  }
  add("path", { d: "M100 106q-6 14 2 16", fill: "none", stroke: p.dark, "stroke-width": 4, "stroke-linecap": "round" });
  const lips = p.lip ?? "#5b2320";
  const line = add("path", { fill: "none", stroke: lips, "stroke-width": 5, "stroke-linecap": "round" });
  const smile = add("path", { fill: "#fff", stroke: "#5b2320", "stroke-width": 3, "stroke-linejoin": "round" });

  const mood = (v: number) => {
    const m = clamp(v, -1, 1), by = 88, inner = by - m * 4, outer = by + m * 3, my = 143 - m * 3;
    for (const w of whites) w.setAttribute("ry", String(7 * clamp(1 + m * 0.15, 0.75, 1.15)));
    brows.setAttribute("d", `M66 ${outer}Q78 ${by - 6} 91 ${inner}M134 ${outer}Q122 ${by - 6} 109 ${inner}`);
    const open = m > 0.45;
    line.setAttribute("d", open ? "M0 0" : `M83 ${my}Q100 ${my + m * 17} 117 ${my}`);
    line.setAttribute("opacity", open ? "0" : "1");
    smile.setAttribute("d", open ? `M80 ${my - 3}Q100 ${my + 4} 120 ${my - 3}Q100 ${my + 22 * m} 80 ${my - 3}z` : "M0 0");
    smile.setAttribute("opacity", open ? "1" : "0");
  };
  mood(0);
  return { svg, mood };
}
