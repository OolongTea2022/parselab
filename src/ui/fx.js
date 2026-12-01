import gsap from 'gsap';
import { svgEl, tween, reducedMotion } from './anim.js';

// Drawing on top of a board: beams between elements, rings, and tiles that fly.
// The board must be position: relative. An svg layer is added on top of it.
export function createFx(board, id) {
  const svg = svgEl('svg', { class: 'fx-layer', 'aria-hidden': 'true' });
  board.appendChild(svg);
  const mid = 'ah-' + id;
  function size() {
    const w = board.scrollWidth, h = board.scrollHeight;
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    if (!svg.querySelector('defs')) {
      const d = svgEl('defs', {}, svg);
      const mk = svgEl('marker', { id: mid, viewBox: '0 0 10 10', refX: 7, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, d);
      svgEl('path', { d: 'M0 0 L10 5 L0 10 z', fill: 'context-stroke' }, mk);
    }
  }
  function clear() {
    [...svg.children].filter(c => c.tagName !== 'defs').forEach(c => c.remove());
    board.querySelectorAll('.fx-float').forEach(f => f.remove());
  }
  function rel(el) {
    const b = el.getBoundingClientRect(), r = board.getBoundingClientRect();
    return { x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height, cx: b.left - r.left + b.width / 2, cy: b.top - r.top + b.height / 2, r: b.right - r.left, b: b.bottom - r.top };
  }
  function curve(a, b) {
    const dx = (b.x - a.x) * 0.5, dy = Math.min(80, Math.abs(b.y - a.y) * 0.3 + 20);
    return 'M' + a.x + ' ' + a.y + ' C' + (a.x + dx) + ' ' + (a.y - dy) + ', ' + (b.x - dx) + ' ' + (b.y - dy) + ', ' + b.x + ' ' + b.y;
  }
  async function draw(d, color, opt = {}) {
    size();
    const p = svgEl('path', { d, fill: 'none', stroke: color, 'stroke-width': opt.w || 3.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
    if (opt.arrow) p.setAttribute('marker-end', 'url(#' + mid + ')');
    if (opt.dash) p.setAttribute('stroke-dasharray', opt.dash);
    if (opt.cls) p.setAttribute('class', opt.cls);
    if (reducedMotion || opt.dash || opt.instant) return p;
    const L = p.getTotalLength();
    p.style.strokeDasharray = L;
    p.style.strokeDashoffset = L;
    await tween(p, { strokeDashoffset: 0, duration: opt.dur || 0.45, ease: 'power2.inOut' });
    return p;
  }
  // An arrow from one element to another. side: 'left' ends at the left edge of `to`, 'top' at its top.
  function beam(from, to, color, side = 'left') {
    const a = rel(from), b = rel(to);
    const back = side !== 'top' && b.cx < a.cx; // the target is to the left: leave from the left side
    const A = side === 'top' ? { x: a.cx, y: a.b + 2 } : back ? { x: a.x - 2, y: a.cy } : { x: a.r + 2, y: a.cy };
    const B = side === 'top' ? { x: b.cx, y: b.y - 4 } : back ? { x: b.r + 4, y: b.cy } : { x: b.x - 4, y: b.cy };
    return draw(curve(A, B), color, { arrow: true });
  }
  function ring(el, color, pad = 6) {
    size();
    const b = rel(el);
    const r = svgEl('rect', { x: b.x - pad, y: b.y - pad, width: b.w + pad * 2, height: b.h + pad * 2, rx: 11, fill: 'none', stroke: color, 'stroke-width': 3 }, svg);
    if (reducedMotion) return Promise.resolve(r);
    gsap.fromTo(el, { scale: 1 }, { scale: 1.12, duration: 0.18, yoyo: true, repeat: 1, ease: 'power2.out' });
    return new Promise(res => gsap.from(r, { opacity: 0, scale: 1.35, transformOrigin: '50% 50%', duration: 0.35, ease: 'back.out(2)', onComplete: () => res(r) }));
  }
  // A copy of an element, placed on the board, that can fly somewhere else.
  function ghost(el) {
    const r = rel(el);
    const f = el.cloneNode(true);
    f.classList.add('fx-float');
    Object.assign(f.style, { position: 'absolute', left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', margin: 0, zIndex: 30, pointerEvents: 'none' });
    board.appendChild(f);
    return f;
  }
  function fly(el, toEl, opt = {}) {
    const a = rel(el), b = rel(toEl);
    const dx = b.cx - a.cx, dy = b.cy - a.cy, lift = opt.lift ?? -50;
    if (reducedMotion) return Promise.resolve();
    return tween(el, { keyframes: { x: [0, dx * 0.5, dx], y: [0, Math.min(dy, 0) + lift, dy], easeEach: 'sine.inOut' }, scale: opt.scale || 1, duration: opt.dur || 0.7, ease: 'power1.inOut' });
  }
  // A small label that pops up at a point on the board.
  function tag(html, x, y, cls = '') {
    const f = document.createElement('div');
    f.className = 'fx-float fx-tag ' + cls;
    f.innerHTML = html;
    f.style.left = x + 'px';
    f.style.top = y + 'px';
    board.appendChild(f);
    if (!reducedMotion) gsap.from(f, { opacity: 0, y: -8, duration: 0.3 });
    return f;
  }
  return { svg, size, clear, rel, curve, draw, beam, ring, ghost, fly, tag };
}
