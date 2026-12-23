// The microapp's mark: a round table with the people around it, drawn as SVG so it takes the text colour. With no
// standup the table stands alone, faint. In a standup it is green and each person is a circle around it, smaller
// as more join. icon.svg is the same drawing, fixed at five people.

const NS = 'http://www.w3.org/2000/svg';
const SEATS_MAX = 16;   // circles drawn; the widget's line says the real number

export function mark(size: number, people = 0, live = false): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 64 64', fill: 'currentColor', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  const dot = (cx: number, cy: number, r: number, attrs: Record<string, string> = {}) => {
    const e = document.createElementNS(NS, 'circle');
    for (const [k, v] of Object.entries({ cx: cx.toFixed(2), cy: cy.toFixed(2), r: r.toFixed(2), ...attrs })) e.setAttribute(k, v);
    svg.append(e);
  };
  dot(32, 32, 11, live ? { class: 'table is-live' } : { class: 'table', 'fill-opacity': '.1' });
  const n = Math.min(Math.max(0, Math.floor(people)), SEATS_MAX);
  // Each circle takes about a third of the room between it and the next, and is never wider than 11 of the 64.
  const r = n > 1 ? Math.min(5.5, 2 * 22 * Math.sin(Math.PI / n) * 0.36) : 5.5;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    dot(32 + 22 * Math.cos(a), 32 + 22 * Math.sin(a), r, { class: 'seat' });
  }
  return svg;
}
