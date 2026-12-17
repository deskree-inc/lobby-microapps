// The microapp's mark, two cards fanned apart, drawn as SVG so it takes the text colour. Same shapes as icon.svg.

const NS = 'http://www.w3.org/2000/svg';

export function mark(size: number): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  for (const [tag, attrs] of [
    ['rect', { x: 2.5, y: 6.5, width: 8.5, height: 12, rx: 1.5, transform: 'rotate(-12 6.75 12.5)' }],
    ['rect', { x: 13, y: 5.5, width: 8.5, height: 12, rx: 1.5, transform: 'rotate(12 17.25 11.5)' }],
    ['circle', { cx: 6.75, cy: 12.5, r: 1.25 }],
    ['circle', { cx: 17.25, cy: 11.5, r: 1.25 }],
  ] as const) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    svg.append(e);
  }
  return svg;
}
