import gsap from 'gsap';
import { svgEl, reducedMotion } from './anim.js';

// Draw a tree that grows from the top (derivations, recursive descent).
//   root          { id, sym, kids }
//   opt.kidsOf(n) the children to show, or null/[] for none
//   opt.isNT(n)   true for nonterminal nodes
//   opt.cls(n)    extra class names for a node (for example 'open', 'next', 'live', 'diff')
// Returns a map id -> { x, y, w } in svg units.
export function drawTopTree(svg, root, opt = {}) {
  svg.innerHTML = '';
  const pos = new Map();
  if (!root) { svg.setAttribute('width', 0); svg.setAttribute('height', 0); return pos; }
  const kidsOf = opt.kidsOf || (n => n.kids);
  const isNT = opt.isNT || (n => !!(n.kids && n.kids.length));
  const box = opt.box || 32, dy = opt.dy || 58, gap = opt.gap || 12, pad = 14;
  const width = n => Math.max(box + 4, String(n.sym).length * 9.4 + 20);
  // Each subtree is as wide as its own box or its children side by side, whichever is wider.
  let maxD = 0;
  const all = [];
  const measure = (n, d) => {
    n._d = d;
    all.push(n);
    maxD = Math.max(maxD, d);
    const k = kidsOf(n);
    const own = width(n);
    if (!k || !k.length) { n._w = own; return own; }
    n._kw = k.reduce((a, c) => a + measure(c, d + 1), 0) + gap * (k.length - 1);
    n._w = Math.max(own, n._kw);
    return n._w;
  };
  const place = (n, left) => {
    const k = kidsOf(n);
    if (!k || !k.length) { n._x = left + n._w / 2; return; }
    let x = left + (n._w - n._kw) / 2;
    k.forEach(c => { place(c, x); x += c._w + gap; });
    n._x = (k[0]._x + k[k.length - 1]._x) / 2;
  };
  measure(root, 0);
  place(root, 0);
  // A wide parent over uneven children can still stick out a little, so shift everything to fit.
  const minX = Math.min(...all.map(n => n._x - width(n) / 2)), maxX = Math.max(...all.map(n => n._x + width(n) / 2));
  all.forEach(n => { n._x -= minX; });
  const W = Math.max(60, maxX - minX) + pad * 2, H = maxD * dy + box + pad * 2;
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  const edges = svgEl('g', {}, svg), nodes = svgEl('g', {}, svg);
  const draw = n => {
    const cx = n._x + pad, cy = pad + box / 2 + n._d * dy, w = width(n);
    pos.set(n.id, { x: cx, y: cy, w });
    const k = kidsOf(n);
    if (k && k.length) k.forEach(c => {
      svgEl('line', { class: 'te' + (opt.edgeCls ? ' ' + opt.edgeCls(n, c) : ''), 'data-p': n.id, 'data-c': c.id, x1: cx, y1: cy + box / 2 - 1, x2: c._x + pad, y2: pad + c._d * dy + 1 }, edges);
      draw(c);
    });
    const extra = opt.cls ? opt.cls(n) : '';
    const g = svgEl('g', { class: 'tn' + (isNT(n) ? ' nt' : '') + (n.eps ? ' eps' : '') + (extra ? ' ' + extra : ''), 'data-id': n.id, transform: 'translate(' + cx + ' ' + cy + ')' }, nodes);
    svgEl('rect', { x: -w / 2, y: -box / 2, width: w, height: box, rx: 8 }, g);
    svgEl('text', {}, g).textContent = n.sym;
  };
  draw(root);
  return pos;
}

// Animate new children growing out of their parent.
export function growKids(svg, parentId, kidIds) {
  if (reducedMotion) return;
  const p = svg.querySelector('.tn[data-id="' + parentId + '"]');
  if (!p) return;
  const [px, py] = p.getAttribute('transform').match(/[-\d.]+/g).map(Number);
  kidIds.forEach((id, i) => {
    const g = svg.querySelector('.tn[data-id="' + id + '"]');
    if (!g) return;
    const [x, y] = g.getAttribute('transform').match(/[-\d.]+/g).map(Number);
    const o = { x: px, y: py, s: 0.3 };
    g.style.opacity = 0;
    gsap.to(o, { x, y, s: 1, duration: 0.5, delay: i * 0.06, ease: 'back.out(1.6)', onStart: () => { g.style.opacity = 1; }, onUpdate: () => g.setAttribute('transform', 'translate(' + o.x + ' ' + o.y + ') scale(' + o.s + ')') });
  });
  svg.querySelectorAll('.te[data-p="' + parentId + '"]').forEach(l => {
    const len = Math.hypot(l.x2.baseVal.value - l.x1.baseVal.value, l.y2.baseVal.value - l.y1.baseVal.value);
    gsap.fromTo(l, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.45, ease: 'power2.out', clearProps: 'strokeDasharray,strokeDashoffset' });
  });
}
