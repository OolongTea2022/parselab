import gsap from 'gsap';
import { esc, reducedMotion } from '../../ui/anim.js';
import { rText, tokName, pairwise, leftRecursion } from '../../core/rd.js';
import { lineKind, lexLine, expected, explainLine, hintLine, mismatch, sameLine, parseFirst, checkFirst, firstText } from '../../core/rd-practice.js';

let lastTab = 'trace';

// Practice, like the exam. Part 1: write what the parser prints, one line at a time.
// Part 2: write the FIRST set of each choice, and do the left recursion and pairwise tests.
export function createRDPractice(host, { g, run, onWatch, onNext }) {
  let tab = lastTab;
  const T = { lines: [], tags: [], tries: 0, hint: 0, first: 0, shown: 0, done: false, fb: [] };
  const pw = pairwise(g), chain = leftRecursion(g);
  const F = { ans: {}, res: {}, pf: {}, lr: null, checked: false, shown: false };

  host.innerHTML = `
    <div class="rp">
      <div class="rp-top">
        <span class="seg" role="group" aria-label="Exercise">
          <button type="button" data-tab="trace">1. Write the output</button>
          <button type="button" data-tab="first">2. FIRST sets and the tests</button>
        </span>
        <span class="note rp-what"></span>
      </div>
      <div class="rp-body"></div>
    </div>`;
  const root = host.firstElementChild, bodyEl = root.querySelector('.rp-body');
  const say = (items, el = root.querySelector('.rp-fb')) => { if (el) el.innerHTML = items.map(x => '<li class="' + (x.c || '') + '">' + x.t + '</li>').join(''); };
  const lineCls = t => (t.startsWith('Enter') ? 'en' : t.startsWith('Exit') ? 'ex' : t.startsWith('Next') ? 'nx' : 'er');
  const tagHTML = t => (t === 'first' ? '<span class="tag first">first try</span>' : t === 'shown' ? '<span class="tag shown">shown</span>' : '<span class="tag retry">after a retry</span>');

  // ---------- part 1: the output ----------
  const stackOf = () => {
    const st = [];
    T.lines.forEach(l => { const k = lineKind(g, l); if (k && k.kind === 'enter') st.push(k.A); if (k && k.kind === 'exit') st.pop(); });
    return st;
  };
  const lexCount = () => T.lines.filter(l => l.startsWith('Next')).length;

  function traceHTML() {
    if (run.result === 'loop') {
      return '<section class="panel"><div class="alert bad">With this grammar the parser never stops: ' + esc(run.ev[run.ev.length - 1].fn) + ' calls itself before it reads any token (left recursion). There is no output to write. Try part 2, or open Grammar check to see the fix.</div></section>';
    }
    const picks = ['<button class="btn sm rp-pk nx" type="button" data-pick="lex">Next token</button>']
      .concat(g.nts.map(A => '<button class="btn sm rp-pk en" type="button" data-pick="Enter ' + esc(A) + '">Enter ' + esc(A) + '</button>'))
      .concat(g.nts.map(A => '<button class="btn sm rp-pk ex" type="button" data-pick="Exit ' + esc(A) + '">Exit ' + esc(A) + '</button>'))
      .concat(['<button class="btn sm rp-pk er" type="button" data-pick="Syntax error">Syntax error</button>']);
    return `
      <div class="rp-grid">
        <section class="panel">
          <div class="lab"><span>Input</span><span>nextToken is marked</span></div>
          <div class="rd-toks rp-toks"></div>
          <div class="lab rp-lab"><span>Your output</span><span class="rp-count"></span></div>
          <ol class="rp-out"></ol>
          <div class="rp-entry">
            <p class="pr-help">What does the parser print next? Pick a line, or type it.</p>
            <div class="rp-picks">${picks.join('')}</div>
            <div class="rp-type">
              <input type="text" class="rp-in" autocomplete="off" spellcheck="false" placeholder="or type a line, like  Enter <term>" aria-label="Next output line">
              <button class="btn primary" type="button" data-a="check">Check line</button>
            </div>
          </div>
          <div class="row rp-btns">
            <button class="btn" type="button" data-a="hint">Hint</button>
            <button class="btn" type="button" data-a="show">Show next line</button>
            <button class="btn" type="button" data-a="undo">Undo</button>
          </div>
          <ul class="pr-fb rp-fb" aria-live="polite"></ul>
          <div class="rp-sum"></div>
        </section>
        <div class="rd-col">
          <section class="panel">
            <div class="lab"><span>Your call stack</span><span>built from your Enter and Exit lines</span></div>
            <div class="rp-stack"></div>
          </section>
          <section class="panel">
            <div class="lab"><span>Grammar</span><span>one function per nonterminal</span></div>
            <pre class="rp-g">${esc(g.nts.map(A => A + ' → ' + rText(g.rules[A], true)).join('\n'))}</pre>
            <details class="rp-code"><summary>Show the parser code</summary><pre>${esc(g.code.map(l => l.text).join('\n'))}</pre></details>
          </section>
        </div>
      </div>`;
  }

  function drawTrace(anim) {
    if (run.result === 'loop') return;
    const n = T.lines.length, lc = lexCount();
    // tokens: everything before nextToken is used up
    const pos = lc - 1;
    root.querySelector('.rp-toks').innerHTML = run.toks.map((t, i) => '<span class="rtok' + (i < pos ? ' used' : '') + (i === pos ? ' cur' : '') + '"><b>' + esc(t.lex) + '</b><small>' + esc(tokName(t.t)) + '</small></span>').join('') +
      '<span class="rtok eof' + (pos === run.toks.length ? ' cur' : '') + '"><b>EOF</b><small>end</small></span>';
    root.querySelector('.rp-out').innerHTML = T.lines.map((l, i) => '<li class="' + lineCls(l) + '"><span class="n">' + (i + 1) + '</span><code>' + esc(l) + '</code>' + tagHTML(T.tags[i]) + '</li>').join('') || '<li class="empty">Nothing printed yet.</li>';
    root.querySelector('.rp-count').textContent = n + ' of ' + (run.out.length + (run.result === 'error' ? 1 : 0)) + ' lines';
    const st = stackOf();
    root.querySelector('.rp-stack').innerHTML = st.slice().reverse().map((A, i) => '<div class="rp-frame' + (i === 0 ? ' top' : '') + '"><b>' + esc(A) + '</b><span>' + (i === 0 ? 'running' : 'waits') + '</span></div>').join('') + '<div class="rp-frame main"><b>main()</b><span>' + (st.length ? 'waits' : T.done ? 'done' : 'running') + '</span></div>';
    root.querySelector('.rp-entry').hidden = T.done;
    root.querySelectorAll('.rp-btns [data-a="hint"], .rp-btns [data-a="show"]').forEach(b => { b.disabled = T.done; });
    root.querySelector('.rp-btns [data-a="undo"]').disabled = !n;
    const out = root.querySelector('.rp-out');
    out.scrollTop = out.scrollHeight;
    if (anim && !reducedMotion) {
      const li = out.querySelector('li:last-child');
      if (li) gsap.from(li, { x: -16, opacity: 0, duration: 0.3 });
      const k = lineKind(g, T.lines[n - 1] || '');
      const top = root.querySelector('.rp-frame.top');
      if (k && k.kind === 'enter' && top) gsap.from(top, { y: -24, opacity: 0, duration: 0.4, ease: 'back.out(1.6)' });
      const cur = root.querySelector('.rp-toks .rtok.cur');
      if (k && k.kind === 'lex' && cur) gsap.fromTo(cur, { scale: 1.15 }, { scale: 1, duration: 0.35 });
    }
  }

  function tryLine(text) {
    if (T.done) return;
    const n = T.lines.length;
    const x = expected(g, run, n);
    const s = lineKind(g, text);
    if (sameLine(x, s)) { accept(x, T.tries ? 'retry' : 'first'); return; }
    T.tries++;
    const items = [{ t: mismatch(g, run, n, s, stackOf()) }];
    if (T.tries >= 2) items.push({ c: 'hint', t: '<b>Why:</b> ' + explainLine(g, run, n) });
    say(items);
    const inp = root.querySelector('.rp-in');
    inp.value = text;
    inp.classList.add('bad');
    if (!reducedMotion) gsap.fromTo(root.querySelector('.rp-type'), { x: -6 }, { x: 0, duration: 0.4, ease: 'elastic.out(3, 0.3)' });
  }
  function accept(x, how) {
    const n = T.lines.length;
    const why = explainLine(g, run, n);
    T.lines.push(x.kind === 'error' ? 'Syntax error' : x.line);
    T.tags.push(how);
    if (how === 'first') T.first++;
    if (how === 'shown') T.shown++;
    T.tries = 0;
    T.hint = 0;
    const next = expected(g, run, T.lines.length);
    T.done = x.kind === 'error' || next.kind === 'done';
    say([{ c: 'good', t: (how === 'shown' ? '' : 'Right. ') + why }]);
    const inp = root.querySelector('.rp-in');
    inp.value = '';
    inp.classList.remove('bad');
    drawTrace(true);
    if (T.done) {
      const total = T.lines.length;
      root.querySelector('.rp-sum').innerHTML = '<div class="summary"><b>Done. ' + (x.kind === 'error' ? 'The parser stops with a syntax error, and you found where.' : 'That is the whole output.') + '</b><p>' + total + ' lines. You got <b>' + T.first + '</b> right on the first try' + (T.shown ? ' and opened ' + T.shown : '') + '.</p><div class="row"><button class="btn primary" type="button" data-a="next">Try another input</button><button class="btn" type="button" data-a="watch">Watch it run</button></div></div>';
      if (!reducedMotion) gsap.from(root.querySelector('.rp-sum .summary'), { y: 12, opacity: 0, duration: 0.4 });
    }
  }
  function hint() {
    const n = T.lines.length;
    T.hint++;
    say(T.hint === 1 ? [{ c: 'hint', t: hintLine(g, run, n) + ' Press Hint again for the reason.' }] : [{ c: 'hint', t: '<b>Why:</b> ' + explainLine(g, run, n) }]);
  }

  // ---------- part 2: FIRST sets and the tests ----------
  const key = (A, i) => A + '|' + i;
  function firstHTML() {
    const seg = (q, a, b, val) => '<span class="seg" data-q="' + esc(q) + '">' + [a, b].map(v => '<button type="button" data-v="' + v + '" aria-pressed="' + (val === v) + '">' + v + '</button>').join('') + '</span>';
    let h = '<p class="pr-help rp-help">Answer like on the exam, then press <b>Check my answers</b>. Write a FIRST set as tokens with spaces or commas, like <code>id, int, (</code>. Write <code>ε</code> if the choice can be empty.</p>';
    h += '<section class="panel rc-card"><div class="rc-h"><b>1. Is there left recursion?</b>' + seg('lr', 'Yes', 'No', F.lr) + '</div><p class="note">Can a nonterminal start with itself, directly or through other nonterminals?</p><ul class="pr-fb rp-f" data-fb="lr"></ul></section>';
    h += '<section class="panel rc-card"><div class="rc-h"><b>2. Pairwise disjointness test</b></div>';
    if (!pw.length) h += '<p>No nonterminal here has more than one choice, so there is nothing to test. Try the presets <b>Needs left factoring</b> or <b>Pairwise test: passes</b>.</p>';
    for (const p of pw) {
      h += '<div class="rc-row"><div class="rc-h"><span class="tile nt long">' + esc(p.A) + '</span><span class="rp-q">Does it pass? ' + seg('pw' + p.A, 'Pass', 'Fail', F.pf[p.A]) + '</span></div>';
      h += '<table class="rc-tbl rp-ft"><thead><tr><th>Choice</th><th>FIRST</th></tr></thead><tbody>' + p.info.map((x, i) => {
        const k = key(p.A, i), r = F.res[k];
        return '<tr><td><code>' + esc(rText(x.o, true)) + '</code></td><td><input type="text" class="rp-fi' + (r ? (r.shown ? ' shown' : r.ok ? ' ok' : ' bad') : '') + '" data-k="' + esc(k) + '" value="' + esc(F.ans[k] || '') + '" autocomplete="off" spellcheck="false" aria-label="FIRST of ' + esc(rText(x.o, true)) + '"></td></tr>' +
          (r && !r.ok && !r.shown ? '<tr class="rp-ferr"><td colspan="2"><ul class="pr-fb">' + r.msgs.map(m => '<li>' + m + '</li>').join('') + '</ul></td></tr>' : '');
      }).join('') + '</tbody></table><ul class="pr-fb rp-f" data-fb="pw' + esc(p.A) + '"></ul></div>';
    }
    h += '</section>';
    h += '<div class="row rp-fbtns"><button class="btn primary" type="button" data-a="fcheck">Check my answers</button><button class="btn" type="button" data-a="fshow">Show the answers</button><span class="rp-score"></span></div>';
    return h;
  }
  function checkAll(show) {
    let right = 0, total = 0;
    for (const p of pw) {
      p.info.forEach((x, i) => {
        const k = key(p.A, i);
        total++;
        if (show) { F.ans[k] = firstText(g, x.o); F.res[k] = { ok: true, shown: true, msgs: [] }; return; }
        const a = parseFirst(g, F.ans[k] || '');
        if (!(F.ans[k] || '').trim()) { F.res[k] = { ok: false, msgs: ['Write the FIRST set of this choice.'] }; return; }
        F.res[k] = a.error ? { ok: false, msgs: [a.error] } : checkFirst(g, x.o, a);
        if (F.res[k].ok) right++;
      });
    }
    if (show) { F.lr = chain ? 'Yes' : 'No'; pw.forEach(p => { F.pf[p.A] = p.clash ? 'Fail' : 'Pass'; }); }
    F.checked = true;
    F.shown = show;
    renderFirst();
    // the yes / no answers, with the reason
    const lrWhy = chain
      ? (chain.length === 2 ? esc(chain[0]) + ' can start with itself.' : 'Follow the first symbols: ' + chain.map(esc).join(' → ') + '. It comes back to ' + esc(chain[0]) + '.') + ' A recursive-descent function for it would call itself before reading a token, forever.'
      : 'No nonterminal can reach itself as its first symbol.';
    total++;
    const lrOk = F.lr === (chain ? 'Yes' : 'No');
    if (lrOk && !show) right++;
    say([{ c: lrOk ? 'good' : !F.lr && !show ? 'hint' : '', t: (show ? '' : F.lr ? (lrOk ? 'Right. ' : 'Not quite. ') : 'Pick Yes or No. ') + lrWhy }], root.querySelector('[data-fb="lr"]'));
    for (const p of pw) {
      total++;
      const ans = F.pf[p.A], ok = ans === (p.clash ? 'Fail' : 'Pass');
      if (ok && !show) right++;
      const why = p.clash
        ? 'Choices ' + (p.clash.i + 1) + ' and ' + (p.clash.j + 1) + (p.clash.toks[0].startsWith('(') ? ' can both be empty' : ' both can start with ' + p.clash.toks.map(t => '<code>' + esc(t) + '</code>').join(' ')) + '. Seeing that token, the parser can\'t tell which choice to use, so the test fails.'
        : 'No token is in two of these FIRST sets, so one token of lookahead always picks the choice. The test passes.';
      say([{ c: ok ? 'good' : !ans && !show ? 'hint' : '', t: (show ? '' : ans ? (ok ? 'Right. ' : 'Not quite. ') : 'Pick Pass or Fail. ') + why }], root.querySelector('[data-fb="pw' + CSS.escape(p.A) + '"]'));
    }
    const sc = root.querySelector('.rp-score');
    sc.innerHTML = show ? 'Answers shown.' : 'You got <b>' + right + '</b> of ' + total + '.' + (right === total ? ' All correct!' : '');
    if (!reducedMotion) {
      gsap.from(root.querySelectorAll('.rp-f li, .rp-ferr li'), { y: -6, opacity: 0, duration: 0.25, stagger: 0.03 });
      if (!show) gsap.fromTo(root.querySelectorAll('.rp-fi.bad'), { x: -5 }, { x: 0, duration: 0.4, ease: 'elastic.out(3, 0.3)' });
    }
  }
  function renderFirst() { bodyEl.innerHTML = firstHTML(); }

  // ---------- tabs and events ----------
  function show(t) {
    tab = lastTab = t;
    root.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
    root.querySelector('.rp-what').innerHTML = t === 'trace'
      ? 'Like slide p.28: write every line the parser prints for this input.'
      : 'Like slide p.31: FIRST sets, then the two tests for recursive descent.';
    if (t === 'trace') {
      bodyEl.innerHTML = traceHTML();
      drawTrace(false);
      if (T.done) root.querySelector('.rp-sum').innerHTML = '<div class="summary"><b>Done.</b><p>You finished this output. <button class="linkbtn" type="button" data-a="next">Try another input</button></p></div>';
    } else {
      renderFirst();
      if (F.checked) checkAll(F.shown);
    }
  }

  root.addEventListener('click', e => {
    const tb = e.target.closest('[data-tab]');
    if (tb) { show(tb.dataset.tab); return; }
    const q = e.target.closest('[data-q] button');
    if (q) {
      const name = q.closest('[data-q]').dataset.q;
      if (name === 'lr') F.lr = q.dataset.v; else F.pf[name.slice(2)] = q.dataset.v;
      q.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === q)));
      return;
    }
    const pk = e.target.closest('[data-pick]');
    if (pk) { tryLine(pk.dataset.pick === 'lex' ? lexLine(g, run, lexCount()) : pk.dataset.pick); return; }
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'check') { const v = root.querySelector('.rp-in').value; if (v.trim()) tryLine(v); }
    else if (a === 'hint') hint();
    else if (a === 'show') accept(expected(g, run, T.lines.length), 'shown');
    else if (a === 'undo') {
      if (!T.lines.length) return;
      T.lines.pop();
      const t = T.tags.pop();
      if (t === 'first') T.first--;
      if (t === 'shown') T.shown--;
      T.done = false; T.tries = 0; T.hint = 0;
      root.querySelector('.rp-sum').innerHTML = '';
      say([]);
      drawTrace(false);
    } else if (a === 'next') onNext();
    else if (a === 'watch') onWatch();
    else if (a === 'fcheck') checkAll(false);
    else if (a === 'fshow') checkAll(true);
  });
  root.addEventListener('input', e => {
    const fi = e.target.closest('.rp-fi');
    if (fi) { F.ans[fi.dataset.k] = fi.value; fi.classList.remove('ok', 'bad', 'shown'); }
    if (e.target.closest('.rp-in')) e.target.classList.remove('bad');
  });
  root.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (e.target.closest('.rp-in')) { e.preventDefault(); if (e.target.value.trim()) tryLine(e.target.value); }
    if (e.target.closest('.rp-fi')) { e.preventDefault(); checkAll(false); }
  });
  show(tab);
  return { destroy() { host.innerHTML = ''; } };
}
