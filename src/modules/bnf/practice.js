import gsap from 'gsap';
import { esc, reducedMotion } from '../../ui/anim.js';
import { drawTopTree } from '../../ui/toptree.js';
import { rulesHTML } from './rules.js';

// Practice: write a leftmost or rightmost derivation one line at a time.
// Type the next line, or click the nonterminal tile and then a rule.
export function createDerivePractice(host, { B, target, order = 'left', onOrder, onDone }) {
  const G = B.G;
  const word = order === 'right' ? 'rightmost' : 'leftmost';
  const segBtn = (o, t) => '<button type="button" data-order="' + o + '" aria-pressed="' + (order === o) + '">' + t + '</button>';
  host.innerHTML = `
    <div class="bd bp">
      <div class="bd-col">
        <section class="panel">
          <div class="lab"><span>Target sentence</span><span class="bp-count"></span></div>
          <div class="row bp-order"><span class="seg" role="group" aria-label="Order">${segBtn('left', 'Leftmost')}${segBtn('right', 'Rightmost')}</span><span class="note">${order === 'right' ? 'Always replace the <b>last</b> nonterminal in the line.' : 'Always replace the <b>first</b> nonterminal in the line.'}</span></div>
          <div class="row bd-target"></div>
          <div class="lab"><span>Your ${word} derivation</span><span>click a dashed tile, then a rule</span></div>
          <ol class="bd-lines bp-lines"></ol>
          <div class="bp-entry">
            <span class="arr">⇒</span>
            <input type="text" class="bp-in" autocomplete="off" spellcheck="false" aria-label="Next line">
          </div>
          <div class="row bp-btns">
            <button class="btn primary" type="button" data-a="check">Check line</button>
            <button class="btn" type="button" data-a="hint">Hint</button>
            <button class="btn" type="button" data-a="show">Show next line</button>
            <button class="btn" type="button" data-a="undo">Undo</button>
          </div>
          <ul class="pr-fb" aria-live="polite"></ul>
          <div class="bp-sum"></div>
        </section>
      </div>
      <div class="bd-col">
        <section class="panel"><div class="lab"><span>Grammar</span><span>click a rule to use it</span></div><ol class="bd-rules bp-rules"></ol></section>
        <section class="panel"><div class="lab"><span>Your parse tree</span></div><div class="bd-treebox"><svg class="ptree"></svg></div></section>
      </div>
    </div>`;
  const $ = s => host.querySelector(s);
  const isNT = s => B.isNT(s);
  const long = s => (String(s).length > 2 ? ' long' : '');
  const mini = (s, j, last) => '<span class="mt' + (isNT(s) ? ' nt' : '') + (last && isNT(s) ? ' pick' : '') + '" data-j="' + j + '">' + esc(s) + '</span>';
  const input = $('.bp-in'), fb = $('.pr-fb');
  const st = { lines: [[G.start]], choices: [], tries: 0, first: 0, shown: 0, hint: 0, done: false, sel: null };

  $('.bd-target').innerHTML = target.map(t => '<span class="tok' + long(t) + '">' + esc(t) + '</span>').join('');
  $('.bp-rules').innerHTML = rulesHTML(G, isNT);

  const say = items => { fb.innerHTML = items.map(x => '<li class="' + (x.c || '') + '">' + x.t + '</li>').join(''); };
  function render() {
    const n = st.lines.length;
    $('.bp-lines').innerHTML = st.lines.map((f, i) => '<li class="' + (i === n - 1 ? 'cur' : '') + '"><span class="arr">' + (i ? '⇒' : '') + '</span>' + f.map((s, j) => mini(s, j, i === n - 1 && !st.done)).join('') + '</li>').join('');
    $('.bp-entry').hidden = st.done;
    $('.bp-count').textContent = (n - 1) + ' step' + (n === 2 ? '' : 's') + ' so far';
    host.querySelectorAll('.bp-btns [data-a="check"], .bp-btns [data-a="hint"], .bp-btns [data-a="show"]').forEach(b => { b.disabled = st.done; });
    host.querySelector('.bp-btns [data-a="undo"]').disabled = n < 2;
    if (!st.done) { input.value = st.lines[n - 1].join(' '); input.className = 'bp-in'; }
    const root = B.treeFromChoices(st.choices);
    drawTopTree($('.ptree'), root, { isNT: n2 => isNT(n2.sym), cls: n2 => (isNT(n2.sym) && !n2.kids ? 'open' : '') });
    markSelection();
  }
  function markSelection() {
    host.querySelectorAll('.bp-lines .mt.sel').forEach(x => x.classList.remove('sel'));
    host.querySelectorAll('.bp-rules .alt').forEach(el => el.classList.remove('cand', 'dim'));
    if (st.sel === null) return;
    const last = host.querySelector('.bp-lines li:last-child');
    const t = last && last.querySelector('.mt[data-j="' + st.sel + '"]');
    if (t) t.classList.add('sel');
    const A = st.lines[st.lines.length - 1][st.sel];
    host.querySelectorAll('.bp-rules .alt').forEach(el => el.classList.add(G.prods[+el.dataset.p].lhs === A ? 'cand' : 'dim'));
  }

  function check(tokens) {
    if (st.done) return;
    if (!tokens) {
      const r = B.tokenize(input.value, true);
      if (r.error) { say([{ t: esc(r.error) }]); input.className = 'bp-in bad'; return; }
      tokens = r.tokens;
    }
    const prev = st.lines[st.lines.length - 1];
    const res = B.checkStep(prev, tokens, target, order);
    if (!res.ok) {
      st.tries++;
      input.value = tokens.join(' ');
      input.className = 'bp-in bad';
      say([{ t: res.msg }]);
      if (!reducedMotion) gsap.fromTo(input, { x: -6 }, { x: 0, duration: 0.4, ease: 'elastic.out(3, 0.3)' });
      return;
    }
    accept(tokens, res.pi, st.tries === 0 ? 'first' : 'retry');
  }
  function accept(tokens, pi, how) {
    if (how === 'first') st.first++;
    if (how === 'shown') st.shown++;
    st.lines.push(tokens);
    st.choices.push(pi);
    st.tries = 0;
    st.hint = 0;
    st.sel = null;
    if (!tokens.some(isNT)) {
      st.done = true;
      say([]);
      const steps = st.lines.length - 1;
      $('.bp-sum').innerHTML = '<div class="summary"><b>Done. That is a ' + word + ' derivation.</b><p>' + steps + ' steps. You got <b>' + st.first + '</b> right on the first try' + (st.shown ? ' and opened ' + st.shown : '') + '.</p>' + (order === 'right' ? '<p class="note">Read your lines from the bottom up: that is the order in which an LR parser reduces. Each line going up undoes one rule.</p>' : '') + '<div class="row"><button class="btn primary" type="button" data-a="again">Try another sentence</button><button class="btn" type="button" data-a="watch">Watch it animated</button></div></div>';
      if (!reducedMotion) gsap.from($('.bp-sum .summary'), { y: 12, opacity: 0, duration: 0.4 });
    } else say([{ c: 'good', t: 'Right. Rule ' + pi + ': <code>' + B.ruleHTML(pi) + '</code>.' }]);
    render();
    const li = host.querySelector('.bp-lines li:last-child');
    if (li && !reducedMotion) gsap.from(li, { x: -16, opacity: 0, duration: 0.35 });
  }
  function hint() {
    const prev = st.lines[st.lines.length - 1];
    const g = B.nextGood(prev, target, order);
    if (!g) return;
    st.hint++;
    st.sel = g.i;
    markSelection();
    const items = [{ c: 'hint', t: 'Replace <b>' + esc(prev[g.i]) + '</b>. It is the ' + word + ' nonterminal (position ' + (g.i + 1) + ').' }];
    if (st.hint > 1) items.push({ c: 'hint', t: 'Rule ' + g.pi + ' works: <code>' + B.ruleHTML(g.pi) + '</code>.' });
    else items.push({ c: 'hint', t: 'Look at the target near that position and pick the rule whose right side can make it. Press Hint again to see the rule.' });
    say(items);
  }

  host.firstElementChild.addEventListener('click', e => {
    const ob = e.target.closest('[data-order]');
    if (ob) { if (ob.dataset.order !== order && onOrder) onOrder(ob.dataset.order); return; }
    const b = e.target.closest('[data-a]');
    if (b) {
      const a = b.dataset.a;
      if (a === 'check') check();
      else if (a === 'hint') hint();
      else if (a === 'show') { const g = B.nextGood(st.lines[st.lines.length - 1], target, order); if (g) accept(g.f, g.pi, 'shown'); }
      else if (a === 'undo') { if (st.lines.length > 1) { st.lines.pop(); st.choices.pop(); st.done = false; st.sel = null; $('.bp-sum').innerHTML = ''; say([]); render(); } }
      else if (a === 'again' || a === 'watch') onDone(a);
      return;
    }
    const t = e.target.closest('.bp-lines .mt.pick');
    if (t) { st.sel = +t.dataset.j; markSelection(); return; }
    const li = e.target.closest('.bp-rules .alt');
    if (li && !st.done) {
      const prev = st.lines[st.lines.length - 1];
      const pi = +li.dataset.p;
      let j = st.sel;
      if (j === null) j = order === 'right' ? prev.lastIndexOf(G.prods[pi].lhs) : prev.indexOf(G.prods[pi].lhs);
      if (j < 0 || prev[j] !== G.prods[pi].lhs) { say([{ t: 'Rule ' + pi + ' replaces <b>' + esc(G.prods[pi].lhs) + '</b>, but that symbol is not in the last line.' }]); return; }
      check(B.replaceAt(prev, j, pi));
    }
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); check(); } });
  render();
  return { destroy() { host.innerHTML = ''; } };
}
