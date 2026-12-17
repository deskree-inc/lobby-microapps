// The microapp's mark, a speech bubble holding code brackets, drawn as SVG so it takes the text colour. Same shapes
// as icon.svg.

const NS = 'http://www.w3.org/2000/svg';

export function mark(size: number): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  for (const d of [
    'M4.5 4.5h15a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 3.5v-3.5h-2A1.5 1.5 0 0 1 3 15V6a1.5 1.5 0 0 1 1.5-1.5z',
    'M8.5 9.5 6.5 10.75l2 1.25', 'M15.5 9.5l2 1.25-2 1.25', 'M12.75 8.5l-1.5 4.5',
  ]) {
    const e = document.createElementNS(NS, 'path');
    e.setAttribute('d', d);
    svg.append(e);
  }
  return svg;
}
