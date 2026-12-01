import gsap from 'gsap';
import './blocks.css';
import { wait, tween, svgEl, cssVar, esc, reducedMotion } from '../../../ui/anim.js';
import { drawTree, growNode, dropLeaf } from '../../../ui/tree.js';
import { cellLabel } from '../../../core/lr.js';
import { showSymbol } from '../../../core/grammar.js';

// Blocks view: tiles for the input and the stack, the LR table, and the grammar.
// Lookups are drawn as lines on an SVG layer over the whole board.
export async function createView(host, ctx) {
  const { G, T, sim, texts, say } = ctx;
  host.innerHTML = `
    <div class="bk">
      <svg class="bk-fx" aria-hidden="true"></svg>
      <div class="bk-col">
        <section class="panel"><div class="lab"><span>Input</span><span>next token is marked</span></div><div class="row bk-in"></div></section>
        <section class="panel"><div class="lab"><span>Stack</span><span>bottom → top</span></div><div class="row bk-st"></div></section>
        <section class="panel"><div class="lab"><span>Parse tree</span><span>grows from the leaves up</span></div><div class="bk-treebox"><svg class="ptree"></svg></div></section>
      </div>
      <div class="bk-col">
        <section class="panel"><div class="lab"><span>LR table</span></div><div class="tscroll"><table class="lrt bk-tbl"></table></div></section>
        <section class="panel"><div class="lab"><span>Grammar</span></div><ol class="bk-rules"></ol></section>
      </div>
    </div>`;
  const board = host.querySelector('.bk');
  const fx = host.querySelector('.bk-fx');
  const inEl = host.querySelector('.bk-in');
  const stEl = host.querySelector('.bk-st');
  const tbl = host.querySelector('.bk-tbl');
  const rules = host.querySelector('.bk-rules');
  const tree = host.querySelector('.ptree');
  const C = name => cssVar(name);
  const sym = s => esc(showSymbol(G, s));
  const cols = T.termCols.concat(T.ntCols);
  let k = 0;
  let cur = {};
  let seed = 1;

  // ---------- static drawing ----------
  function snapAt(i) { return i < sim.steps.length ? sim.steps[i].before : sim.final; }
  function tileHTML(e, i, hide) {
    if (i === 0) return '<span class="tile base" data-i="0"><span class="st">' + e.state + '</span></span>';
    const long = String(e.sym).length > 2 ? ' long' : '';
    return '<span class="tile' + long + '" data-i="' + i + '"' + (hide ? ' style="visibility:hidden"' : '') + '>' + sym(e.sym) + '<span class="st">' + e.state + '</span></span>';
  }
  function drawStack(stack, hideLast) { stEl.innerHTML = stack.map((e, i) => tileHTML(e, i, hideLast && i === stack.length - 1)).join(''); }
  function drawInput(pos, done) {
    inEl.innerHTML = sim.input.map((t, i) => '<span class="tok' + (t === '$' ? ' end' : '') + (String(t).length > 2 ? ' long' : '') + (i < pos ? ' used' : '') + (i === pos && !done ? ' cur' : '') + '" data-i="' + i + '">' + esc(t) + '</span>').join('');
  }
  function drawTable() {
    let h = '<thead><tr><th></th><th class="grp" colspan="' + T.termCols.length + '">Action</th><th class="grp" colspan="' + T.ntCols.length + '">Goto</th></tr><tr><th>state</th>' +
      cols.map(c => '<th data-c="' + esc(c) + '">' + sym(c) + '</th>').join('') + '</tr></thead><tbody>';
    T.states.forEach((_, r) => {
      h += '<tr><th data-r="' + r + '">' + r + '</th>';
      for (const c of T.termCols) {
        const cell = T.action[r][c];
        const lab = cellLabel(cell);
        const kind = !cell ? '' : cell.length > 1 ? 'k-c' : cell[0].type === 's' ? 'k-s' : cell[0].type === 'r' ? 'k-r' : 'k-a';
        h += '<td class="' + kind + '" data-r="' + r + '" data-c="' + esc(c) + '">' + esc(lab) + '</td>';
      }
      for (const c of T.ntCols) {
        const g = T.goto[r][c];
        h += '<td class="k-g" data-r="' + r + '" data-c="' + esc(c) + '">' + (g === undefined ? '' : g) + '</td>';
      }
      h += '</tr>';
    });
    tbl.innerHTML = h + '</tbody>';
  }
  function drawRules() {
    rules.innerHTML = G.prods.slice(1).map((p, i) => '<li data-p="' + (i + 1) + '"><b>' + (i + 1) + '</b><span class="lhs">' + sym(p.lhs) + '</span><span class="ar">→</span>' +
      (p.rhs.length ? p.rhs.map((s, j) => '<span class="rs" data-j="' + j + '">' + sym(s) + '</span>').join(' ') : '<span class="rs eps">ε</span>') + '</li>').join('');
  }
  function sizeFx() {
    const w = board.scrollWidth, h = board.scrollHeight;
    fx.setAttribute('width', w); fx.setAttribute('height', h); fx.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    if (!fx.querySelector('defs')) {
      const d = svgEl('defs', {}, fx);
      const mk = svgEl('marker', { id: 'bk-ah', viewBox: '0 0 10 10', refX: 7, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, d);
      svgEl('path', { d: 'M0 0 L10 5 L0 10 z', fill: 'context-stroke' }, mk);
    }
  }
  function clearFx(now) {
    const kids = [...fx.children].filter(c => c.tagName !== 'defs').concat([...board.querySelectorAll('.bk-float')]);
    if (now || reducedMotion) { kids.forEach(x => x.remove()); return; }
    gsap.to(kids, { opacity: 0, duration: 0.3, onComplete: () => kids.forEach(x => x.remove()) });
  }
  function render(i) {
    k = i;
    cur = {};
    const st = snapAt(i);
    drawInput(st.pos, i >= sim.steps.length);
    drawStack(st.stack);
    drawTable();
    drawRules();
    drawTree(tree, sim, i);
    clearFx(true);
    sizeFx();
  }

  // ---------- drawing helpers ----------
  function rel(el) {
    const b = el.getBoundingClientRect(), r = board.getBoundingClientRect();
    return { x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height, cx: b.left - r.left + b.width / 2, cy: b.top - r.top + b.height / 2, r: b.right - r.left, b: b.bottom - r.top };
  }
  function route(a, b) {
    const dx = (b.x - a.x) * 0.5, dy = Math.min(80, Math.abs(b.y - a.y) * 0.3);
    return 'M' + a.x + ' ' + a.y + ' C' + (a.x + dx) + ' ' + (a.y - dy) + ', ' + (b.x - dx) + ' ' + (b.y - dy) + ', ' + b.x + ' ' + b.y;
  }
  async function draw(d, color, opts = {}) {
    const p = svgEl('path', { d, fill: 'none', stroke: color, 'stroke-width': opts.w || 3.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, fx);
    if (opts.arrow) p.setAttribute('marker-end', 'url(#bk-ah)');
    const L = p.getTotalLength();
    p.style.strokeDasharray = L;
    p.style.strokeDashoffset = L;
    await tween(p, { strokeDashoffset: 0, duration: opts.dur || 0.45, ease: 'power2.inOut' });
    return p;
  }
  function beam(fromEl, toEl, side, color) {
    const a = rel(fromEl), b = rel(toEl);
    const A = { x: a.cx, y: side === 'col' ? a.y : a.cy };
    const B = side === 'row' ? { x: b.x - 4, y: b.cy } : { x: b.cx, y: b.y - 4 };
    return draw(route(A, B), color, { arrow: true });
  }
  function ring(el, color) {
    const b = rel(el);
    const r = svgEl('rect', { x: b.x - 6, y: b.y - 6, width: b.w + 12, height: b.h + 12, rx: 11, fill: 'none', stroke: color, 'stroke-width': 3 }, fx);
    if (!reducedMotion) gsap.fromTo(el, { scale: 1 }, { scale: 1.16, duration: 0.18, yoyo: true, repeat: 1, ease: 'power2.out' });
    return new Promise(res => gsap.from(r, { opacity: 0, scale: 1.35, transformOrigin: '50% 50%', duration: 0.35, ease: 'back.out(2)', onComplete: res }));
  }
  async function bands(r, c, cls) {
    const rowEls = [...tbl.querySelectorAll('[data-r="' + r + '"]')];
    const colEls = [...tbl.querySelectorAll('[data-c="' + CSS.escape(c) + '"]')];
    for (let i = 0; i < Math.max(rowEls.length, colEls.length); i++) {
      if (rowEls[i]) rowEls[i].classList.add(cls || 'band');
      if (colEls[i]) colEls[i].classList.add(cls || 'band');
      await wait(0.03);
    }
  }
  function clearBands() { tbl.querySelectorAll('.band, .band2').forEach(e => e.classList.remove('band', 'band2')); }
  function brace(els, label, color) {
    const rs = els.map(rel);
    const x1 = Math.min(...rs.map(r => r.x)) - 6, x2 = Math.max(...rs.map(r => r.r)) + 6, y = Math.max(...rs.map(r => r.b)) + 8, cx = (x1 + x2) / 2;
    const d = 'M' + x1 + ' ' + (y - 6) + ' Q' + x1 + ' ' + (y + 6) + ' ' + (x1 + 12) + ' ' + (y + 6) + ' H' + (cx - 10) + ' Q' + cx + ' ' + (y + 6) + ' ' + cx + ' ' + (y + 16) +
      ' Q' + cx + ' ' + (y + 6) + ' ' + (cx + 10) + ' ' + (y + 6) + ' H' + (x2 - 12) + ' Q' + x2 + ' ' + (y + 6) + ' ' + x2 + ' ' + (y - 6);
    const p = draw(d, color, { dur: 0.5 });
    const t = svgEl('text', { x: cx, y: y + 34, 'text-anchor': 'middle', fill: color, 'font-size': 14, 'font-weight': 700, 'font-family': 'DM Sans, sans-serif', 'letter-spacing': 1 }, fx);
    t.textContent = label;
    if (!reducedMotion) gsap.from(t, { opacity: 0, y: -8, duration: 0.4, delay: 0.3 });
    return p;
  }
  function floatAt(text, r, cls) {
    const f = document.createElement('div');
    f.className = 'bk-float ' + (cls || '');
    f.innerHTML = text;
    board.appendChild(f);
    Object.assign(f.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    if (!cls) f.style.fontSize = Math.max(16, Math.min(26, r.h * 0.62)) + 'px';
    return f;
  }
  function flyTo(el, from, to, opts = {}) {
    const dx = to.cx - from.cx, dy = to.cy - from.cy, lift = opts.lift ?? -60;
    return tween(el, { keyframes: { x: [0, dx * 0.5, dx], y: [0, Math.min(dy, 0) + lift, dy], easeEach: 'sine.inOut' }, duration: opts.dur || 0.7, ease: 'power1.inOut' });
  }
  const colorOf = st => (st.kind === 'shift' ? C('--shift') : st.kind === 'reduce' ? C('--reduce') : st.kind === 'accept' ? C('--ok') : C('--err'));

  // ---------- the parts of one step ----------
  async function look(st) {
    sizeFx();
    const tiles = [...stEl.querySelectorAll('.tile')];
    cur.top = tiles[tiles.length - 1];
    cur.topSt = cur.top.querySelector('.st');
    cur.tok = inEl.querySelector('.tok[data-i="' + st.before.pos + '"]');
    cur.topSt.classList.add('look');
    cur.tok.classList.add('look');
    if (!reducedMotion) await tween([cur.topSt, cur.tok], { scale: 1.3, duration: 0.22, yoyo: true, repeat: 1, ease: 'power2.out', transformOrigin: '50% 50%' });
    await wait(0.4);
  }
  async function find(st) {
    const rowH = tbl.querySelector('tbody th[data-r="' + st.state + '"]');
    const colH = tbl.querySelector('thead th[data-c="' + CSS.escape(st.tok) + '"]');
    await Promise.all([beam(cur.topSt, rowH, 'row', C('--goto')), beam(cur.tok, colH, 'col', C('--shift'))]);
    await bands(st.state, st.tok);
    cur.cell = tbl.querySelector('td[data-r="' + st.state + '"][data-c="' + CSS.escape(st.tok) + '"]');
    const color = colorOf(st);
    await ring(cur.cell, color);
    say(1, texts.findSays(st, color));
    await wait(0.8);
  }
  async function decide(st) {
    if (st.kind === 'shift') { await wait(1); return; }
    if (st.kind === 'reduce') {
      const li = rules.querySelector('li[data-p="' + st.prod + '"]');
      cur.li = li;
      li.classList.add('on');
      await ring(li, C('--reduce'));
      await wait(0.4);
      say(2, texts.matchAsk(st));
      if (st.k === 0) { await wait(1.2); return; }
      const tiles = [...stEl.querySelectorAll('.tile')];
      cur.handle = tiles.slice(tiles.length - st.k);
      cur.floats = [];
      const flights = G.prods[st.prod].rhs.map((s, j) => {
        const src = rel(li.querySelector('.rs[data-j="' + j + '"]'));
        const tgt = rel(cur.handle[j]);
        const f = floatAt(sym(s), { x: src.x - 4, y: src.y - 2, w: src.w + 8, h: src.h + 4, cx: src.cx, cy: src.cy });
        cur.floats.push(f);
        return flyTo(f, src, { cx: tgt.cx, cy: tgt.y - 30 }, { dur: 0.75, lift: -40 });
      });
      await Promise.all(flights);
      for (const h of cur.handle) {
        const t = rel(h);
        draw('M' + t.cx + ' ' + (t.y - 12) + ' V' + (t.y - 2), C('--ok'), { dur: 0.2 });
        if (!reducedMotion) gsap.fromTo(h, { y: 0 }, { y: -6, duration: 0.15, yoyo: true, repeat: 1 });
        await wait(0.18);
      }
      await brace(cur.handle, 'handle', C('--reduce'));
      say(2, texts.matchYes(st));
      await wait(1.1);
      return;
    }
    if (st.kind === 'error' || st.kind === 'conflict') {
      if (!reducedMotion) await tween(cur.cell, { x: 6, duration: 0.06, repeat: 5, yoyo: true });
    }
    await wait(1);
  }
  async function shift(st) {
    const from = rel(cur.tok);
    const after = snapAt(k + 1);
    drawStack(after.stack, true);
    const nt = stEl.lastElementChild, to = rel(nt);
    const clone = floatAt(sym(st.tok), from, 'tile' + (String(st.tok).length > 2 ? ' long' : ''));
    cur.tok.style.opacity = '.2';
    await flyTo(clone, from, to);
    clone.remove();
    nt.style.visibility = 'visible';
    const stSpan = nt.querySelector('.st');
    stSpan.style.opacity = '0';
    if (!reducedMotion) gsap.from(nt, { scale: 0.85, duration: 0.25, ease: 'back.out(3)' });
    const c = rel(cur.cell), s = rel(stSpan);
    const num = floatAt(String(st.to), { x: c.cx - 14, y: c.cy - 14, w: 28, h: 28, cx: c.cx, cy: c.cy }, 'num');
    await flyTo(num, { cx: c.cx, cy: c.cy }, { cx: s.cx, cy: s.cy }, { dur: 0.6, lift: -30 });
    num.remove();
    stSpan.style.opacity = '1';
    if (!reducedMotion) gsap.from(stSpan, { scale: 2, duration: 0.3, ease: 'back.out(3)' });
    drawTree(tree, sim, k + 1);
    dropLeaf(tree, sim.nodes.find(n => n.leaf && n.tok === st.before.pos).id);
    await wait(0.7);
  }
  async function pop(st) {
    clearFx();
    if (st.k > 0) {
      const hr = cur.handle.map(rel);
      cur.mid = { cx: (hr[0].cx + hr[hr.length - 1].cx) / 2, cy: hr[0].cy };
      await tween(cur.handle.concat(cur.floats), { y: -38, opacity: 0, scale: 0.8, duration: 0.5, stagger: 0.06, ease: 'power2.in' });
      cur.floats.forEach(f => f.remove());
      cur.handle.forEach(h => { h.style.visibility = 'hidden'; });
    } else {
      const last = rel(stEl.lastElementChild);
      cur.mid = { cx: last.r + 40, cy: last.cy };
      await wait(0.5);
    }
    clearBands();
    const tiles = [...stEl.querySelectorAll('.tile')];
    cur.ex = tiles[tiles.length - st.k - 1];
    cur.ex.classList.add('glow');
  }
  async function gotoFind(st) {
    const A = G.prods[st.prod].lhs;
    await wait(0.5);
    const rowH = tbl.querySelector('tbody th[data-r="' + st.exposed + '"]');
    const colH = tbl.querySelector('thead th[data-c="' + CSS.escape(A) + '"]');
    await Promise.all([beam(cur.ex.querySelector('.st'), rowH, 'row', C('--goto')), beam(cur.li.querySelector('.lhs'), colH, 'col', C('--goto'))]);
    await bands(st.exposed, A, 'band2');
    cur.gcell = tbl.querySelector('td[data-r="' + st.exposed + '"][data-c="' + CSS.escape(A) + '"]');
    await ring(cur.gcell, C('--goto'));
    await wait(0.5);
  }
  async function push(st) {
    const A = G.prods[st.prod].lhs;
    const after = snapAt(k + 1);
    drawStack(after.stack, true);
    const nt = stEl.lastElementChild, to = rel(nt);
    const m = cur.mid;
    const ghost = floatAt(sym(A), { x: m.cx - 25, y: m.cy - 28, w: 50, h: 56, cx: m.cx, cy: m.cy }, 'tile' + (String(A).length > 2 ? ' long' : ''));
    gsap.set(ghost, { scale: 0.2, opacity: 0 });
    await tween(ghost, { scale: 1, opacity: 1, x: to.cx - m.cx, y: to.cy - m.cy, duration: 0.6, ease: 'back.out(1.8)' });
    ghost.remove();
    nt.style.visibility = 'visible';
    const stSpan = nt.querySelector('.st');
    stSpan.style.opacity = '0';
    const g = rel(cur.gcell), s = rel(stSpan);
    const num = floatAt(String(st.goto), { x: g.cx - 14, y: g.cy - 14, w: 28, h: 28, cx: g.cx, cy: g.cy }, 'num');
    drawTree(tree, sim, k + 1);
    growNode(tree, st.node);
    await flyTo(num, { cx: g.cx, cy: g.cy }, { cx: s.cx, cy: s.cy }, { dur: 0.65, lift: -30 });
    num.remove();
    stSpan.style.opacity = '1';
    if (!reducedMotion) gsap.from(stSpan, { scale: 2, duration: 0.3, ease: 'back.out(3)' });
    await wait(0.9);
  }
  async function finish(st) {
    if (st.kind === 'accept') {
      cur.top.classList.add('win');
      if (!reducedMotion) await tween(cur.top, { scale: 1.15, duration: 0.3, yoyo: true, repeat: 1 });
      const root = tree.querySelector('.tn[data-id="' + sim.nodes[sim.nodes.length - 1].id + '"]');
      if (root) await ring(root, C('--ok'));
    }
    await wait(1);
  }

  const onResize = () => sizeFx();
  window.addEventListener('resize', onResize);
  return {
    render, look, find, decide, shift, pop, gotoFind, push, finish,
    destroy() { window.removeEventListener('resize', onResize); host.innerHTML = ''; },
  };
}
