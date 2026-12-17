// The microapp's mark, three people around a clock hand, drawn as SVG so it takes the text colour. Same shapes as icon.svg.

const NS = 'http://www.w3.org/2000/svg';

export function mark(size: number): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  for (const [tag, attrs] of [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M12 7v5l3 2' }],
    ['circle', { cx: 12, cy: 3, r: 1.25 }],
    ['circle', { cx: 4.2, cy: 16.5, r: 1.25 }],
    ['circle', { cx: 19.8, cy: 16.5, r: 1.25 }],
  ] as const) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    svg.append(e);
  }
  return svg;
}
