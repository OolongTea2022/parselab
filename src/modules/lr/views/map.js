import gsap from 'gsap';
import dagre from 'dagre';
import './map.css';
import { wait, tween, svgEl, cssVar, esc, reducedMotion } from '../../../ui/anim.js';
import { drawTree, growNode, dropLeaf } from '../../../ui/tree.js';
import { cellLabel } from '../../../core/lr.js';
import { ruleText, showSymbol } from '../../../core/grammar.js';

// Map view: the LR automaton drawn as a map. A marker shows the current state.
// Shift = walk one road. Reduce = walk back along the handle, then take the GOTO road.
export async function createView(host, ctx) {
  const { G, T, sim, texts, say } = ctx;
  host.innerHTML = `
    <div class="mp">
      <section class="panel mp-main">
        <div class="lab"><span>Input</span><span>next token is marked</span></div>
        <div class="mp-tape"></div>
        <div class="mp-mapwrap">
          <svg class="mp-map" role="img" aria-label="Map of parser states"></svg>
          <div class="mp-zoom" hidden><button type="button" data-z="follow" aria-pressed="true">Follow</button><button type="button" data-z="all" aria-pressed="false">Whole map</button></div>
        </div>
        <div class="lab"><span>Your path</span><span>this is the stack</span></div>
        <div class="mp-path"></div>
        <div class="mp-as"></div>
      </section>
      <div class="mp-side">
        <section class="panel"><div class="lab"><span>LR table</span><span>one row per state</span></div><div class="tscroll"><table class="lrt small mp-tbl"></table></div></section>
        <section class="panel"><div class="lab"><span>Parse tree</span></div><div class="mp-treebox"><svg class="ptree"></svg></div></section>
      </div>
    </div>`;
  const $ = s => host.querySelector(s);
  const svg = $('.mp-map'), tape = $('.mp-tape'), pathEl = $('.mp-path'), asEl = $('.mp-as'), tbl = $('.mp-tbl'), tree = $('.ptree');
  const sym = s => showSymbol(G, s);
  const C = n => cssVar(n);
  let k = 0, cur = {};

  // ---------- layout with dagre ----------
  await document.fonts.ready;
  const measure = (() => { const c = document.createElement('canvas').getContext('2d'); c.font = '600 16px Fraunces'; return t => c.measureText(t).width; })();
  const items = T.states.map(st => st.items.map(([p, d]) => ({ p, d, text: ruleText(G, p, d), done: d === G.prods[p].rhs.length, kernel: st.kernel.some(([q, e]) => q === p && e === d) })));
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 34, ranksep: 74, edgesep: 22, marginx: 40, marginy: 50 });
  graph.setDefaultEdgeLabel(() => ({}));
  T.states.forEach((st, i) => {
    const width = Math.max(150, ...items[i].map(it => measure(it.text) + 34));
    graph.setNode(String(i), { width, height: 46 + items[i].length * 24 });
  });
  T.states.forEach((st, i) => st.order.forEach(X => graph.setEdge(String(i), String(st.trans[X]), { width: 30, height: 30, labelpos: 'c', sym: X })));
  dagre.layout(graph);
  const full = { w: graph.graph().width, h: graph.graph().height };
  const N = i => graph.node(String(i));

  function smooth(pts) {
    if (pts.length < 3) return 'M' + pts.map(p => p.x + ' ' + p.y).join(' L');
    let d = 'M' + pts[0].x + ' ' + pts[0].y;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += ' C' + (p1.x + (p2.x - p0.x) / 6) + ' ' + (p1.y + (p2.y - p0.y) / 6) + ', ' + (p2.x - (p3.x - p1.x) / 6) + ' ' + (p2.y - (p3.y - p1.y) / 6) + ', ' + p2.x + ' ' + p2.y;
    }
    return d;
  }
  function selfLoop(i) {
    const n = N(i), x = n.x, y0 = n.y - n.height / 2 - 2;
    return { d: 'M' + (x - 34) + ' ' + y0 + ' C' + (x - 62) + ' ' + (y0 - 80) + ', ' + (x + 62) + ' ' + (y0 - 80) + ', ' + (x + 34) + ' ' + y0, lx: x, ly: y0 - 60 };
  }

  // ---------- draw the map once ----------
  const defs = svgEl('defs', {}, svg);
  const f = svgEl('filter', { id: 'mp-sh', x: '-20%', y: '-20%', width: '140%', height: '140%' }, defs);
  svgEl('feDropShadow', { dx: 0, dy: 3, stdDeviation: 4, 'flood-color': '#3B4A40', 'flood-opacity': 0.16 }, f);
  const mk = svgEl('marker', { id: 'mp-ah', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }, defs);
  svgEl('path', { d: 'M0 0 L10 5 L0 10 z', fill: '#9AA79F' }, mk);
  const edgesG = svgEl('g', {}, svg), nodesG = svgEl('g', {}, svg), fxG = svgEl('g', {}, svg);
  const edges = [];
  T.states.forEach((st, i) => st.order.forEach(X => {
    const j = st.trans[X];
    const nt = T.isNT(X);
    let d, lx, ly;
    if (i === j) ({ d, lx, ly } = selfLoop(i));
    else { const e = graph.edge(String(i), String(j)); d = smooth(e.points); lx = e.x; ly = e.y; }
    const gEl = svgEl('g', { class: 'edge ' + (nt ? 'nt' : 't') }, edgesG);
    const tr = svgEl('path', { class: 'tr', d }, gEl);
    const ln = svgEl('path', { class: 'ln', d, 'marker-end': 'url(#mp-ah)' }, gEl);
    const lb = svgEl('g', { class: 'lb', transform: 'translate(' + lx + ' ' + ly + ')' }, gEl);
    svgEl('circle', { r: 14 + Math.max(0, String(sym(X)).length - 1) * 4 }, lb);
    svgEl('text', {}, lb).textContent = sym(X);
    const cnt = svgEl('text', { class: 'cnt', x: lx + 18, y: ly - 12 }, gEl);
    edges.push({ from: i, to: j, X, g: gEl, ln, cnt, L: ln.getTotalLength() });
  }));
  const edgeOf = (from, X) => edges.find(e => e.from === from && e.X === X);
  const nodes = T.states.map((st, i) => {
    const n = N(i);
    const outer = svgEl('g', { class: 'node', transform: 'translate(' + (n.x - n.width / 2) + ' ' + (n.y - n.height / 2) + ')', filter: 'url(#mp-sh)' }, nodesG);
    const body = svgEl('g', {}, outer);
    svgEl('rect', { class: 'card', width: n.width, height: n.height, rx: 14 }, body);
    const acc = items[i].some(it => it.done && it.p === 0);
    const red = items[i].some(it => it.done && it.p !== 0);
    if (acc) svgEl('rect', { class: 'ring', x: 4, y: 4, width: n.width - 8, height: n.height - 8, rx: 11 }, body);
    svgEl('text', { class: 'hd', x: 14, y: 26 }, body).textContent = 'state ' + i;
    if (acc || red) {
      const t = svgEl('text', { class: 'tag', x: n.width - 14, y: 25, 'text-anchor': 'end', fill: acc ? C('--ok') : C('--reduce') }, body);
      t.textContent = acc && red ? 'ACCEPT · REDUCE' : acc ? 'ACCEPT' : 'REDUCE';
    }
    const its = items[i].map((it, r) => { const t = svgEl('text', { class: 'it' + (it.kernel ? ' kern' : ''), x: 14, y: 52 + r * 24 }, body); t.textContent = it.text; return t; });
    return { outer, body, its, n };
  });
  const puck = svgEl('g', {}, svg), puckIn = svgEl('g', {}, puck);
  svgEl('circle', { r: 17, fill: C('--goto'), opacity: 0.18 }, puckIn);
  svgEl('circle', { r: 11, fill: C('--goto'), stroke: '#fff', 'stroke-width': 3 }, puckIn);
  let px = 0, py = 0;
  function movePuck(x, y) { px = x; py = y; puck.setAttribute('transform', 'translate(' + x + ' ' + y + ')'); follow(); }
  // The marker sits on the left edge of a card, where the roads come in.
  const spot = i => { const n = N(i); return [n.x - n.width / 2 - 2, n.y]; };

  // ---------- camera ----------
  const big = full.w > 1050 || full.h > 620;
  let zoom = big ? 'follow' : 'all';
  const cam = { x: 0, y: 0, w: full.w, h: full.h };
  const wrapEl = $('.mp-mapwrap');
  function viewW() { return Math.min(full.w, 900); }
  function setBox() { svg.setAttribute('viewBox', cam.x + ' ' + cam.y + ' ' + cam.w + ' ' + cam.h); }
  function aspect() { const r = wrapEl.getBoundingClientRect(); return r.height / Math.max(1, r.width); }
  function frameAll(animate) {
    const a = aspect(), w = Math.max(full.w, full.h / a), h = w * a;
    const target = { x: (full.w - w) / 2, y: (full.h - h) / 2, w, h };
    if (animate && !reducedMotion) gsap.to(cam, { ...target, duration: 0.6, onUpdate: setBox }); else { Object.assign(cam, target); setBox(); }
  }
  function frameAt(x, y, animate) {
    const w = viewW(), h = w * aspect();
    const target = { x: Math.max(-40, Math.min(full.w - w + 40, x - w / 2)), y: Math.max(-40, Math.min(full.h - h + 40, y - h / 2)), w, h };
    if (animate && !reducedMotion) gsap.to(cam, { ...target, duration: 0.6, onUpdate: setBox }); else { Object.assign(cam, target); setBox(); }
  }
  // Frame a few states at once (the start and the end of a road), at least as big as the follow view.
  let hold = false;
  function frameNodes(ids) {
    if (zoom !== 'follow') return;
    hold = true;
    const ns = ids.map(N);
    const x1 = Math.min(...ns.map(n => n.x - n.width / 2)) - 60, x2 = Math.max(...ns.map(n => n.x + n.width / 2)) + 60;
    const y1 = Math.min(...ns.map(n => n.y - n.height / 2)) - 90, y2 = Math.max(...ns.map(n => n.y + n.height / 2)) + 60;
    const a = aspect(), w = Math.max(x2 - x1, (y2 - y1) / a, viewW()), h = w * a;
    const target = { x: (x1 + x2) / 2 - w / 2, y: (y1 + y2) / 2 - h / 2, w, h };
    gsap.killTweensOf(cam);
    if (reducedMotion) { Object.assign(cam, target); setBox(); return; }
    gsap.to(cam, { ...target, duration: 0.5, ease: 'power2.inOut', onUpdate: setBox });
  }
  function release() {
    if (!hold) return;
    hold = false;
    if (zoom === 'follow') frameAt(px, py, true);
  }
  function follow() {
    if (zoom !== 'follow' || hold) return;
    const w = cam.w, h = cam.h;
    const tx = Math.max(-40, Math.min(full.w - w + 40, px - w / 2)), ty = Math.max(-40, Math.min(full.h - h + 40, py - h / 2));
    cam.x += (tx - cam.x) * 0.08;
    cam.y += (ty - cam.y) * 0.08;
    setBox();
  }
  if (big) $('.mp-zoom').hidden = false;
  host.querySelectorAll('.mp-zoom button').forEach(b => b.addEventListener('click', () => {
    zoom = b.dataset.z;
    host.querySelectorAll('.mp-zoom button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    hold = false;
    if (zoom === 'all') frameAll(true); else frameAt(px, py, true);
  }));

  // ---------- static parts ----------
  const snapAt = i => (i < sim.steps.length ? sim.steps[i].before : sim.final);
  function trailOf(stack) { const out = []; for (let i = 1; i < stack.length; i++) out.push(edgeOf(stack[i - 1].state, stack[i].sym)); return out; }
  function paintTrail(stack) {
    const tr = trailOf(stack);
    edges.forEach(e => { const n = tr.filter(x => x === e).length; e.g.classList.toggle('on', n > 0); e.cnt.textContent = n > 1 ? '×' + n : ''; e.g.classList.remove('glow'); });
  }
  function drawPath(stack) {
    pathEl.innerHTML = stack.map((e, i) => (i ? '<span class="ed' + (T.isNT(e.sym) ? ' nt' : '') + '" data-i="' + i + '"><i>—</i><b>' + esc(sym(e.sym)) + '</b><i>→</i></span>' : '') + '<span class="st" data-i="' + i + '">' + e.state + '</span>').join('');
    asEl.innerHTML = 'The path is the stack: <code>' + esc(stack.map((e, i) => (i ? sym(e.sym) + e.state : String(e.state))).join(' ')) + '</code>';
  }
  function drawTape(pos, done) {
    tape.innerHTML = sim.input.map((t, i) => '<span class="tok' + (t === '$' ? ' end' : '') + (String(t).length > 2 ? ' long' : '') + (i < pos ? ' used' : '') + (i === pos && !done ? ' cur' : '') + '" data-i="' + i + '">' + esc(t) + '</span>').join('');
  }
  function drawTable() {
    const cols = T.termCols.concat(T.ntCols);
    let h = '<thead><tr><th></th>' + cols.map(c => '<th data-c="' + esc(c) + '">' + esc(sym(c)) + '</th>').join('') + '</tr></thead><tbody>';
    T.states.forEach((_, r) => {
      h += '<tr><th data-r="' + r + '">' + r + '</th>';
      for (const c of T.termCols) {
        const cell = T.action[r][c];
        const kind = !cell ? '' : cell.length > 1 ? 'k-c' : cell[0].type === 's' ? 'k-s' : cell[0].type === 'r' ? 'k-r' : 'k-a';
        h += '<td class="' + kind + '" data-r="' + r + '" data-c="' + esc(c) + '">' + esc(cellLabel(cell).replace('accept', 'acc')) + '</td>';
      }
      for (const c of T.ntCols) { const g = T.goto[r][c]; h += '<td class="k-g" data-r="' + r + '" data-c="' + esc(c) + '">' + (g === undefined ? '' : g) + '</td>'; }
      h += '</tr>';
    });
    tbl.innerHTML = h + '</tbody>';
  }
  function setCur(s) { nodes.forEach((n, i) => n.outer.classList.toggle('cur', i === s)); }
  function clearItems() { nodes.forEach(n => n.its.forEach(t => t.classList.remove('hl-s', 'hl-r', 'hl-a'))); }
  function render(i) {
    k = i;
    cur = {};
    fxG.innerHTML = '';
    clearItems();
    const st = snapAt(i);
    drawTape(st.pos, i >= sim.steps.length);
    drawPath(st.stack);
    paintTrail(st.stack);
    drawTable();
    drawTree(tree, sim, i, { gx: 50, gy: 48, box: 32 });
    const top = st.stack[st.stack.length - 1].state;
    setCur(top);
    const [x, y] = spot(top);
    px = x; py = y;
    hold = false;
    puck.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
    if (zoom === 'all') frameAll(false); else frameAt(x, y, false);
  }

  // ---------- motion helpers ----------
  function along(path, reverse, dur) {
    const L = path.getTotalLength(), o = { t: 0 };
    return tween(o, { t: 1, duration: dur, ease: 'power1.inOut', onUpdate: () => { const p = path.getPointAtLength((reverse ? 1 - o.t : o.t) * L); movePuck(p.x, p.y); } });
  }
  function glide(x, y, dur = 0.25) { const o = { x: px, y: py }; return tween(o, { x, y, duration: dur, ease: 'power2.out', onUpdate: () => movePuck(o.x, o.y) }); }
  function bands(r, c, cls) { tbl.querySelectorAll('[data-r="' + r + '"]').forEach(e => e.classList.add(cls)); tbl.querySelectorAll('[data-c="' + CSS.escape(c) + '"]').forEach(e => e.classList.add(cls)); }
  function hit(r, c) {
    const td = tbl.querySelector('td[data-r="' + r + '"][data-c="' + CSS.escape(c) + '"]');
    td.classList.add('hit');
    if (!reducedMotion) gsap.fromTo(td, { scale: 1 }, { scale: 1.25, duration: 0.18, yoyo: true, repeat: 1 });
  }
  function bubble(i, text, color) {
    const n = N(i);
    const below = n.y + n.height / 2 + 28 < full.h - 10;
    const g = svgEl('g', { transform: 'translate(' + n.x + ' ' + (below ? n.y + n.height / 2 + 26 : n.y - n.height / 2 - 18) + ')' }, fxG);
    const t = svgEl('text', { 'text-anchor': 'middle', 'font-family': 'DM Sans, sans-serif', 'font-weight': 700, 'font-size': 15, fill: color }, g);
    t.textContent = text;
    const bb = t.getBBox();
    const r = svgEl('rect', { x: bb.x - 10, y: bb.y - 6, width: bb.width + 20, height: bb.height + 12, rx: 10, fill: '#FFFDF7', stroke: color, 'stroke-width': 1.5 }, g);
    g.insertBefore(r, t);
    if (!reducedMotion) gsap.from(g, { opacity: 0, y: -10, duration: 0.35 });
  }
  const followSet = A => '{ ' + T.termCols.filter(t => T.follow[A].has(t)).join(', ') + ' }';

  // ---------- the parts of one step ----------
  async function look(st) {
    cur.tok = tape.querySelector('.tok[data-i="' + st.before.pos + '"]');
    if (zoom === 'follow') frameAt(px, py, true);
    if (!reducedMotion) await Promise.all([tween(puckIn, { scale: 1.5, transformOrigin: '50% 50%', duration: 0.22, yoyo: true, repeat: 1 }), tween(cur.tok, { scale: 1.25, duration: 0.22, yoyo: true, repeat: 1 })]);
    await wait(0.35);
  }
  async function find(st) {
    const node = nodes[st.state];
    const its = items[st.state];
    if (st.kind === 'shift' || st.kind === 'conflict') {
      its.forEach((it, i) => { if (G.prods[it.p].rhs[it.d] === st.tok) node.its[i].classList.add('hl-s'); });
      const e = edgeOf(st.state, st.tok);
      if (e) e.g.classList.add('glow');
    }
    if (st.kind === 'reduce' || st.kind === 'conflict') {
      its.forEach((it, i) => { if (it.done && it.p !== 0 && T.follow[G.prods[it.p].lhs].has(st.tok)) node.its[i].classList.add('hl-r'); });
      const A = st.kind === 'reduce' ? G.prods[st.prod].lhs : G.prods[(st.cell.find(a => a.type === 'r') || { prod: 1 }).prod].lhs;
      bubble(st.state, st.tok + ' is in FOLLOW(' + sym(A) + ') = ' + followSet(A), C('--reduce'));
    }
    if (st.kind === 'accept') its.forEach((it, i) => { if (it.done && it.p === 0) node.its[i].classList.add('hl-a'); });
    if (st.kind === 'error') bubble(st.state, 'no ' + st.tok + '-road, no finished item for ' + st.tok, C('--err'));
    const why = {
      shift: 'State ' + st.state + ' has a <b class="s">' + esc(st.tok) + '</b>-road, because an item waits for ' + esc(st.tok) + ' right after the dot.',
      reduce: 'State ' + st.state + ' has a <b class="r">finished</b> item (the dot is at the end), and <b>' + esc(st.tok) + '</b> can follow its left side.',
      accept: 'State ' + st.state + ' has the item <b class="ok">' + esc(sym(G.aug)) + ' → ' + esc(G.start) + ' ·</b> and the input is finished.',
      error: 'State ' + st.state + ' has no <b>' + esc(st.tok) + '</b>-road and no finished item that allows ' + esc(st.tok) + '.',
      conflict: 'State ' + st.state + ' has a <b class="s">' + esc(st.tok) + '</b>-road <i>and</i> a finished item that allows ' + esc(st.tok) + '. Two moves fit.',
    }[st.kind];
    say(1, why);
    bands(st.state, st.tok, 'band');
    hit(st.state, st.tok);
    await wait(1.3);
  }
  async function decide(st) {
    if (st.kind === 'reduce') {
      if (st.k === 0) { say(2, texts.matchAsk(st)); await wait(1.2); return; }
      [...pathEl.querySelectorAll('.ed')].slice(-st.k).forEach(s => s.classList.add('handle'));
      await wait(0.6);
      say(2, texts.matchYes(st));
      await wait(1.4);
      return;
    }
    if ((st.kind === 'error' || st.kind === 'conflict') && !reducedMotion) await tween(nodes[st.state].body, { x: 6, duration: 0.06, repeat: 5, yoyo: true });
    await wait(1);
  }
  async function shift(st) {
    const e = edgeOf(st.state, st.tok);
    frameNodes([st.state, st.to]);
    const p0 = e.ln.getPointAtLength(0);
    await glide(p0.x, p0.y);
    cur.tok.classList.add('used');
    await along(e.ln, false, 0.9);
    const after = snapAt(k + 1);
    drawPath(after.stack);
    paintTrail(after.stack);
    setCur(st.to);
    if (!reducedMotion) { gsap.from(pathEl.lastElementChild.previousElementSibling, { x: -30, opacity: 0, duration: 0.4 }); gsap.from(pathEl.lastElementChild, { scale: 0.3, opacity: 0, duration: 0.4, delay: 0.15, ease: 'back.out(3)' }); }
    await glide(...spot(st.to), 0.3);
    release();
    drawTree(tree, sim, k + 1, { gx: 50, gy: 48, box: 32 });
    dropLeaf(tree, sim.nodes.find(n => n.leaf && n.tok === st.before.pos).id);
    await wait(0.6);
  }
  async function pop(st) {
    fxG.innerHTML = '';
    const stack = st.before.stack.map(x => ({ ...x }));
    if (st.k > 0) frameNodes(stack.slice(stack.length - st.k - 1).map(x => x.state));
    for (let i = 0; i < st.k; i++) {
      const last = stack[stack.length - 1], prev = stack[stack.length - 2];
      const e = edgeOf(prev.state, last.sym);
      const pEnd = e.ln.getPointAtLength(e.L);
      await glide(pEnd.x, pEnd.y, 0.2);
      const seg = pathEl.querySelector('.ed[data-i="' + (stack.length - 1) + '"]'), stc = pathEl.querySelector('.st[data-i="' + (stack.length - 1) + '"]');
      if (!reducedMotion) gsap.to([seg, stc], { y: -16, opacity: 0, duration: 0.35 });
      await along(e.ln, true, 0.6);
      stack.pop();
      paintTrail(stack);
      setCur(prev.state);
      await glide(...spot(prev.state), 0.2);
    }
    drawPath(stack);
    if (st.k === 0) await wait(0.5);
    tbl.querySelectorAll('.band, .hit').forEach(x => x.classList.remove('band', 'hit'));
  }
  async function gotoFind(st) {
    const A = G.prods[st.prod].lhs;
    bands(st.exposed, A, 'band2');
    hit(st.exposed, A);
    edgeOf(st.exposed, A).g.classList.add('glow');
    await wait(0.9);
  }
  async function push(st) {
    const A = G.prods[st.prod].lhs;
    const e = edgeOf(st.exposed, A);
    frameNodes([st.exposed, st.goto]);
    const p0 = e.ln.getPointAtLength(0);
    await glide(p0.x, p0.y);
    await along(e.ln, false, 0.9);
    const after = snapAt(k + 1);
    drawPath(after.stack);
    paintTrail(after.stack);
    setCur(st.goto);
    if (!reducedMotion) { gsap.from(pathEl.lastElementChild.previousElementSibling, { scale: 0.3, opacity: 0, duration: 0.4, ease: 'back.out(3)' }); gsap.from(pathEl.lastElementChild, { scale: 0.3, opacity: 0, duration: 0.4, delay: 0.1, ease: 'back.out(3)' }); }
    await glide(...spot(st.goto), 0.3);
    release();
    drawTree(tree, sim, k + 1, { gx: 50, gy: 48, box: 32 });
    growNode(tree, st.node);
    await wait(0.9);
  }
  async function finish(st) {
    if (st.kind === 'accept' && !reducedMotion) await tween(puckIn, { scale: 1.8, transformOrigin: '50% 50%', duration: 0.3, yoyo: true, repeat: 3 });
    await wait(0.8);
  }

  const onResize = () => { if (hold) return; if (zoom === 'all') frameAll(false); else frameAt(px, py, false); };
  window.addEventListener('resize', onResize);
  return {
    render, look, find, decide, shift, pop, gotoFind, push, finish,
    destroy() { window.removeEventListener('resize', onResize); host.innerHTML = ''; },
  };
}
