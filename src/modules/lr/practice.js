import gsap from 'gsap';
import './practice.css';
import { esc, reducedMotion } from '../../ui/anim.js';
import { drawTree } from '../../ui/tree.js';
import { cellLabel, stepLabel } from '../../core/lr.js';
import { ruleText, showSymbol } from '../../core/grammar.js';
import { checkRow, rowHints } from '../../core/lr-practice.js';

// Practice: fill in the trace table (stack | input | action) one row at a time, like the exam.
export function createPractice(host, { G, T, sim, newString, watch }) {
  const sym = s => showSymbol(G, s);
  host.innerHTML = `
    <div class="pr">
      <section class="panel pr-main">
        <div class="lab"><span>Your trace</span><span class="pr-done"></span></div>
        <p class="pr-help">Fill in one row at a time. Row 1 is given. Write the stack like <code>0 a2 b3</code>, the input like <code>b a $</code>, and the action like <code>S3</code>, <code>R2</code>, <code>accept</code> or <code>error</code>. Press Enter to check.</p>
        <div class="tscroll"><table class="pr-tbl"><thead><tr><th>#</th><th>Stack</th><th>Input</th><th>Action</th></tr></thead><tbody></tbody></table></div>
        <div class="row pr-btns">
          <button class="btn primary" type="button" data-a="check">Check row</button>
          <button class="btn" type="button" data-a="hint">Hint</button>
          <button class="btn" type="button" data-a="show">Show this row</button>
          <button class="btn" type="button" data-a="new">New string</button>
        </div>
        <ul class="pr-fb" aria-live="polite"></ul>
        <div class="pr-sum"></div>
      </section>
      <div class="pr-side">
        <section class="panel"><div class="lab"><span>LR table</span><span>row = state, column = symbol</span></div><div class="tscroll"><table class="lrt small pr-lrt"></table></div></section>
        <section class="panel"><div class="lab"><span>Grammar</span></div><ol class="pr-rules"></ol></section>
        <section class="panel pr-treep" hidden><div class="lab"><span>Parse tree</span></div><div class="pr-treebox"><svg class="ptree"></svg></div></section>
      </div>
    </div>`;
  const $ = s => host.querySelector(s);
  const body = $('.pr-tbl tbody'), fb = $('.pr-fb');
  const st = { r: 0, rows: [{ tries: 0, status: 'open' }], first: 0, shown: 0, done: false };

  // ---------- static parts ----------
  const cols = T.termCols.concat(T.ntCols);
  let h = '<thead><tr><th></th><th class="grp" colspan="' + T.termCols.length + '">Action</th><th class="grp" colspan="' + T.ntCols.length + '">Goto</th></tr><tr><th>state</th>' + cols.map(c => '<th data-c="' + esc(c) + '">' + esc(sym(c)) + '</th>').join('') + '</tr></thead><tbody>';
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
  $('.pr-lrt').innerHTML = h + '</tbody>';
  $('.pr-rules').innerHTML = G.prods.slice(1).map((p, i) => '<li><b>' + (i + 1) + '</b>' + esc(ruleText(G, i + 1)) + '</li>').join('');

  // ---------- the table of rows ----------
  const stackHTML = stack => stack.map((e, i) => (i ? '<span class="pk">' + esc(sym(e.sym)) + '</span>' : '') + '<sub>' + e.state + '</sub>').join('');
  const kindClass = s => (s.kind === 'shift' ? 'k-s' : s.kind === 'reduce' ? 'k-r' : s.kind === 'accept' ? 'k-a' : 'k-e');
  function render() {
    const conflict = T.conflicts.length > 0;
    if (conflict) {
      body.innerHTML = '<tr><td colspan="4"><div class="alert bad">This grammar has a conflict, so there is no single correct trace. Pick another grammar to practice.</div></td></tr>';
      $('.pr-btns').hidden = true;
      return;
    }
    body.innerHTML = st.rows.map((row, i) => {
      const s = sim.steps[i], open = row.status === 'open';
      const tag = open ? '' : row.status === 'shown' ? '<span class="tag shown">shown</span>' : row.tries === 0 ? '<span class="tag first">first try</span>' : '<span class="tag retry">' + (row.tries + 1) + ' tries</span>';
      const given = i === 0 || !open;
      const cStack = given ? '<span class="lock">' + stackHTML(s.before.stack) + '</span>' : '<input type="text" data-f="stack" autocomplete="off" spellcheck="false" placeholder="0 a2 …" value="' + esc(row.vs || '') + '">';
      const cIn = given ? '<span class="lock in">' + esc(sim.input.slice(s.before.pos).join(' ')) + '</span>' : '<input type="text" data-f="input" autocomplete="off" spellcheck="false" placeholder="b a $" value="' + esc(row.vi || '') + '">';
      const cAct = !open ? '<span class="lock act ' + kindClass(s) + '">' + esc(stepLabel(s)) + '</span>' + tag : '<input type="text" data-f="action" autocomplete="off" spellcheck="false" placeholder="S2 / R1 / accept / error" value="' + esc(row.va || '') + '">';
      return '<tr class="' + (open ? 'open' : 'done') + '" data-i="' + i + '"><td class="n">' + (i + 1) + '</td><td>' + cStack + '</td><td>' + cIn + '</td><td>' + cAct + '</td></tr>';
    }).join('');
    $('.pr-done').textContent = (st.rows.length - (st.done ? 0 : 1)) + ' of ' + sim.steps.length + ' rows done';
    host.querySelectorAll('.pr-btns [data-a="check"], .pr-btns [data-a="hint"], .pr-btns [data-a="show"]').forEach(b => { b.disabled = st.done; });
    const f = body.querySelector('tr.open input');
    if (f) f.focus({ preventScroll: true });
  }
  const say = items => { fb.innerHTML = items.map(x => '<li class="' + (x.c || '') + '">' + x.t + '</li>').join(''); };
  function clearBands() { host.querySelectorAll('.pr-lrt .band, .pr-lrt .hit').forEach(x => x.classList.remove('band', 'hit')); }
  function bands(r, c) {
    clearBands();
    host.querySelectorAll('.pr-lrt [data-r="' + r + '"]').forEach(x => x.classList.add('band'));
    host.querySelectorAll('.pr-lrt [data-c="' + CSS.escape(c) + '"]').forEach(x => x.classList.add('band'));
    const td = host.querySelector('.pr-lrt td[data-r="' + r + '"][data-c="' + CSS.escape(c) + '"]');
    if (td) { td.classList.add('hit'); if (!reducedMotion) gsap.fromTo(td, { scale: 1 }, { scale: 1.25, duration: 0.18, yoyo: true, repeat: 1 }); }
  }

  function check() {
    if (st.done) return;
    const i = st.r, row = st.rows[i];
    const tr = body.querySelector('tr[data-i="' + i + '"]');
    const val = f => { const e = tr.querySelector('[data-f="' + f + '"]'); return e ? e.value : ''; };
    row.vs = val('stack'); row.vi = val('input'); row.va = val('action');
    const res = checkRow(G, T, sim, i, { stack: row.vs, input: row.vi, action: row.va });
    ['stack', 'input', 'action'].forEach(f => { const e = tr.querySelector('[data-f="' + f + '"]'); if (e) e.className = res[f] ? 'ok' : 'bad'; });
    if (res.ok) { finishRow('ok'); return; }
    row.tries++;
    say(res.msgs.map(t => ({ t })));
    if (!reducedMotion) gsap.fromTo(tr.querySelectorAll('input.bad'), { x: -5 }, { x: 0, duration: 0.4, ease: 'elastic.out(3, 0.3)' });
  }
  function finishRow(how) {
    const row = st.rows[st.r];
    row.status = how;
    if (how === 'ok' && row.tries === 0) st.first++;
    if (how === 'shown') st.shown++;
    clearBands();
    say(how === 'ok' ? [{ c: 'good', t: 'Row ' + (st.r + 1) + ' is right.' }] : []);
    if (st.r === sim.steps.length - 1) {
      st.done = true;
      render();
      const n = sim.steps.length;
      $('.pr-sum').innerHTML = '<div class="summary"><b>' + (sim.result === 'accept' ? 'Accepted.' : 'Error, so the string is rejected.') + '</b><p>You got <b>' + st.first + ' of ' + n + '</b> rows right on the first try' + (st.shown ? ', and opened ' + st.shown + ' row' + (st.shown > 1 ? 's' : '') : '') + '.</p><div class="row"><button class="btn primary" type="button" data-a="new2">Try a new string</button><button class="btn" type="button" data-a="watch">Watch this one animated</button></div></div>';
      if (sim.result === 'accept') {
        $('.pr-treep').hidden = false;
        drawTree($('.pr-treep .ptree'), sim, n, { gx: 50, gy: 48, box: 32 });
      }
      if (!reducedMotion) gsap.from($('.pr-sum .summary'), { y: 12, opacity: 0, duration: 0.4 });
      return;
    }
    st.r++;
    st.rows.push({ tries: 0, status: 'open' });
    render();
    const tr = body.querySelector('tr[data-i="' + (st.r - 1) + '"]');
    if (tr && !reducedMotion) gsap.fromTo(tr, { backgroundColor: 'rgba(46,155,71,.18)' }, { backgroundColor: 'rgba(46,155,71,0)', duration: 1.2 });
  }
  function hint() {
    const s = sim.steps[st.r];
    say(rowHints(G, sim, st.r).map(t => ({ c: 'hint', t })));
    bands(s.state, s.tok);
  }

  host.firstElementChild.addEventListener('click', e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'check') check();
    else if (a === 'hint') hint();
    else if (a === 'show') finishRow('shown');
    else if (a === 'new' || a === 'new2') newString();
    else if (a === 'watch') watch();
  });
  body.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); check(); } });
  render();
  return { destroy() { host.innerHTML = ''; } };
}
