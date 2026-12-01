import gsap from 'gsap';
import { svgEl, reducedMotion } from './anim.js';

// Draw the parse tree as it looks after k steps. Tokens not read yet are faded.
export function drawTree(svg, sim, k, opts = {}) {
  svg.innerHTML = '';
  const gx = opts.gx || 58, gy = opts.gy || 56, box = opts.box || 36;
  const maxLevel = Math.max(0, ...sim.nodes.map(n => n.level));
  const W = Math.max(sim.leafCount, 1) * gx + 16;
  const H = (maxLevel + 1) * gy + 18;
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  const X = n => 8 + gx / 2 + n.x * gx;
  const Y = n => H - 9 - box / 2 - n.level * gy;
  const visible = n => (n.leaf && !n.eps) || n.at < k;
  const edges = svgEl('g', {}, svg);
  const nodes = svgEl('g', {}, svg);
  for (const n of sim.nodes) {
    if (!visible(n) || n.leaf) continue;
    for (const c of n.kids) {
      const kid = sim.nodes[c];
      svgEl('line', { class: 'te', x1: X(n), y1: Y(n) + box / 2 - 2, x2: X(kid), y2: Y(kid) - box / 2 + 2, 'data-p': n.id }, edges);
    }
  }
  for (const n of sim.nodes) {
    if (!visible(n)) continue;
    const ghost = n.leaf && !n.eps && !(n.at < k);
    const g = svgEl('g', { class: 'tn' + (n.leaf ? '' : ' nt') + (ghost ? ' ghost' : '') + (n.eps ? ' eps' : ''), 'data-id': n.id, transform: 'translate(' + X(n) + ' ' + Y(n) + ')' }, nodes);
    const w = Math.max(box, String(n.sym).length * 10 + 16);
    svgEl('rect', { x: -w / 2, y: -box / 2, width: w, height: box, rx: 8 }, g);
    svgEl('text', {}, g).textContent = n.sym;
  }
  return svg;
}

export function growNode(svg, id) {
  if (reducedMotion) return;
  const g = svg.querySelector('.tn[data-id="' + id + '"]');
  if (g) gsap.from(g, { scale: 0.2, opacity: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2)' });
  svg.querySelectorAll('[data-p="' + id + '"]').forEach(l => {
    const L = l.getTotalLength();
    l.style.strokeDasharray = L;
    l.style.strokeDashoffset = L;
    gsap.to(l, { strokeDashoffset: 0, duration: 0.45, delay: 0.2 });
  });
}

export function dropLeaf(svg, id) {
  if (reducedMotion) return;
  const g = svg.querySelector('.tn[data-id="' + id + '"]');
  if (g) gsap.from(g, { y: -16, opacity: 0.25, duration: 0.45, ease: 'bounce.out' });
}
