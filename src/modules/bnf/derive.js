import gsap from 'gsap';
import { wait, tween, esc, cssVar, reducedMotion } from '../../ui/anim.js';
import { createFx } from '../../ui/fx.js';
import { drawTopTree, growKids } from '../../ui/toptree.js';
import { rulesHTML } from './rules.js';

// A derivation, step by step. One step = Look (find the nonterminal to replace),
// Choose (try each rule against the target sentence), Replace (the rule's right side takes its place).
// Guide lines tie the terminals already made to their place in the target sentence,
// so the student sees why a rule fits or where it breaks.
export function createDerive(host, { B, target, root, steps, order, say, ask, predict }) {
  const G = B.G;
  const right = order === 'right';
  const word = right ? 'rightmost' : 'leftmost';
  host.innerHTML = `
    <div class="bd">
      <div class="bd-col">
        <section class="panel bd-main">
          <div class="lab"><span>Target sentence</span><span>green = made · purple bracket = still to make</span></div>
          <div class="row bd-target"></div>
          <div class="bd-gap" aria-hidden="true"></div>
          <div class="lab"><span>Sentential form</span><span class="bd-left"></span></div>
          <div class="row bd-form"></div>
          <div class="bd-tries"></div>
        </section>
        <section class="panel">
          <div class="lab"><span>Derivation</span><span>${word}, one rule per line</span></div>
          <ol class="bd-lines"></ol>
        </section>
      </div>
      <div class="bd-col">
        <section class="panel"><div class="lab"><span>Grammar</span><span>small numbers = rule numbers</span></div><ol class="bd-rules"></ol></section>
        <section class="panel"><div class="lab"><span>Parse tree</span><span>the dashed nodes = the nonterminals left</span></div><div class="bd-treebox"><svg class="ptree"></svg></div></section>
      </div>
    </div>`;
  const board = host.querySelector('.bd');
  const $ = s => host.querySelector(s);
  const targetEl = $('.bd-target'), formEl = $('.bd-form'), triesEl = $('.bd-tries'), linesEl = $('.bd-lines'), rulesEl = $('.bd-rules'), tree = $('.ptree');
  const fx = createFx(board, 'bd');
  const C = n => cssVar(n);
  const isNT = s => B.isNT(s);
  const long = s => (String(s).length > 2 ? ' long' : '');
  const tile = (s, extra = '') => '<span class="tile' + (isNT(s) ? ' nt' : '') + long(s) + extra + '">' + esc(s) + '</span>';
  const mini = (s, extra = '') => '<span class="mt' + (isNT(s) ? ' nt' : '') + extra + '">' + esc(s) + '</span>';
  let k = 0;

  targetEl.innerHTML = target.map((t, i) => '<span class="tok' + long(t) + '" data-t="' + i + '">' + esc(t) + '</span>').join('');
  rulesEl.innerHTML = rulesHTML(G, isNT);

  const formAt = i => (i < steps.length ? steps[i].before : B.frontier(root));
  const expandedAt = i => new Set(steps.slice(0, i).map(s => s.node.id));
  const minOf = syms => syms.reduce((a, s) => a + (isNT(s) ? B.minLen[s] : 1), 0);

  // ---------- where each symbol of a line lands in the target sentence ----------
  // For the real sentential form we read it off the final tree: every terminal has its token,
  // every nonterminal covers a stretch of tokens (what it still has to make).
  const leafAt = new Map();
  B.frontier(root).forEach((n, i) => leafAt.set(n.id, i));
  const spanOf = n => {
    if (leafAt.has(n.id)) return [leafAt.get(n.id), leafAt.get(n.id) + 1];
    let lo = Infinity, hi = -Infinity;
    (n.kids || []).forEach(c => { const sp = spanOf(c); if (sp && sp[0] < sp[1]) { lo = Math.min(lo, sp[0]); hi = Math.max(hi, sp[1]); } });
    return lo < hi ? [lo, hi] : null;
  };
  function treeAlign(form) {
    const out = [], spans = [];
    form.forEach((n, j) => {
      const sp = spanOf(n);
      if (!sp) return;
      if (isNT(n.sym)) spans.push({ j, from: sp[0], to: sp[1] });
      else out.push({ j, t: sp[0], ok: true });
    });
    return { out, spans };
  }
  // For a line we only try (a rule we test), find one way it could still make the sentence.
  function tryAlign(syms) {
    const r = B.search(syms, target, 1);
    if (r.found.length) {
      // Replay the derivation, remembering which symbol of `syms` each token came from.
      let items = syms.map((s, j) => ({ s, j, orig: true }));
      for (const pi of r.found[0]) {
        const at = items.findIndex(x => isNT(x.s));
        const from = items[at];
        items = items.slice(0, at).concat(G.prods[pi].rhs.map(s => ({ s, j: from.j, orig: false })), items.slice(at + 1));
      }
      const out = [];
      items.forEach((x, p) => { if (x.orig) out.push({ j: x.j, t: p, ok: true }); });
      return { out };
    }
    return explainFail(syms);
  }
  // Why a line can't make the sentence: the first terminal that has no place in it.
  function explainFail(syms) {
    const out = [];
    let i = 0;
    while (i < syms.length && !isNT(syms[i])) {
      const ok = i < target.length && syms[i] === target[i];
      out.push({ j: i, t: i < target.length ? i : -1, ok });
      if (!ok) return { out, bad: i < target.length ? 'mismatch' : 'extra', at: i };
      i++;
    }
    if (i === syms.length) return { out, bad: syms.length < target.length ? 'short' : 'stuck' };
    let j = syms.length - 1, t = target.length - 1;
    while (j > i && !isNT(syms[j])) {
      const ok = t >= i && syms[j] === target[t];
      out.push({ j, t: t >= i ? t : -1, ok });
      if (!ok) return { out, bad: t >= i ? 'mismatch' : 'extra', at: j };
      j--; t--;
    }
    // Terminals between nonterminals: each needs its token somewhere further right.
    let pos = i;
    for (let q = i; q <= j; q++) {
      const x = syms[q];
      if (isNT(x)) { pos += B.minLen[x]; continue; }
      let p = pos;
      while (p <= t && target[p] !== x) p++;
      if (p > t) { out.push({ j: q, t: -1, ok: false, none: true }); return { out, bad: 'none', at: q }; }
      out.push({ j: q, t: p, ok: true });
      pos = p + 1;
    }
    return { out, bad: minOf(syms) > target.length ? 'long' : 'stuck' };
  }
  function failText(syms, info) {
    const x = info.at !== undefined ? syms[info.at] : null;
    if (info.bad === 'none') return 'This line needs a <code>' + esc(x) + '</code> there, but that part of the sentence has no <code>' + esc(x) + '</code>.';
    if (info.bad === 'mismatch') { const m = info.out[info.out.length - 1]; return 'This line puts <code>' + esc(x) + '</code> where the sentence has <code>' + esc(target[m.t]) + '</code>.'; }
    if (info.bad === 'extra') return 'This line has more tokens than the sentence.';
    if (info.bad === 'short') return 'This line has fewer tokens than the sentence.';
    if (info.bad === 'long') return 'This line would make at least ' + minOf(syms) + ' tokens, but the sentence has only ' + target.length + '.';
    return B.whyStuck(syms, target);
  }
  const curve = (a, b) => 'M' + a.x + ' ' + a.y + ' C' + a.x + ' ' + (a.y - 34) + ', ' + b.x + ' ' + (b.y + 34) + ', ' + b.x + ' ' + b.y;
  // Draw the lines for one row of tiles: green to the token it made, red where it breaks,
  // and for nonterminals a dashed purple line to the stretch of the sentence it still has to make.
  async function drawAlign(tiles, info, { animate = false, only = null, guard = p => p } = {}) {
    fx.size();
    const toks = [...targetEl.children];
    for (const m of info.out) {
      if (only && !only.has(m.j)) continue;
      const a = fx.rel(tiles[m.j]);
      if (m.none) { fx.tag('✗ no ' + esc(tiles[m.j].textContent) + ' in the sentence here', a.cx, a.y - 4, 'no'); continue; }
      if (m.t < 0) { fx.tag('✗ extra', a.cx, a.y - 4, 'no'); continue; }
      const b = fx.rel(toks[m.t]);
      const p = fx.draw(curve({ x: a.cx, y: a.y - 2 }, { x: b.cx, y: b.b + 2 }), m.ok ? C('--ok') : C('--err'), { w: m.ok ? 2.5 : 3, instant: !animate, cls: 'al' + (m.ok ? '' : ' bad') });
      if (animate) await guard(p);
      if (!m.ok) fx.tag('✗ needs ' + esc(target[m.t]), b.cx, b.y - 4, 'no');
    }
    for (const sp of info.spans || []) {
      if (only && !only.has(sp.j)) continue;
      const a = fx.rel(tiles[sp.j]), l = fx.rel(toks[sp.from]), r = fx.rel(toks[sp.to - 1]);
      const y = l.b + 7, mid = (l.x + r.r) / 2;
      fx.draw('M' + (l.x + 3) + ' ' + (y - 5) + ' L' + (l.x + 3) + ' ' + y + ' L' + (r.r - 3) + ' ' + y + ' L' + (r.r - 3) + ' ' + (y - 5), C('--goto'), { w: 2, instant: true, cls: 'span' });
      fx.draw(curve({ x: a.cx, y: a.y - 2 }, { x: mid, y: y + 2 }), C('--goto'), { w: 1.8, dash: '5 5', cls: 'span' });
    }
    if (info.bad === 'short' || info.bad === 'long') {
      const b = fx.rel(toks[toks.length - 1]);
      fx.tag(info.bad === 'short' ? '✗ too few tokens' : '✗ too many tokens', b.r + 40, b.y - 4, 'no');
    }
  }
  function markTarget(info) {
    [...targetEl.children].forEach(t => t.classList.remove('hit'));
    info.out.forEach(m => { if (m.ok && m.t >= 0) targetEl.children[m.t].classList.add('hit'); });
  }

  function drawForm(form, nextId) {
    formEl.innerHTML = form.map(n => tile(n.sym, n.id === nextId ? ' next' : '')).join('') || '<span class="note">nothing</span>';
    const left = form.filter(n => isNT(n.sym)).length;
    $('.bd-left').textContent = left ? left + ' nonterminal' + (left > 1 ? 's' : '') + ' left' : 'only terminals: a sentence';
  }
  function drawLines(i) {
    const lines = steps.slice(0, i).map(s => s.before).concat([formAt(i)]);
    linesEl.innerHTML = lines.map((f, j) => '<li class="' + (j === i ? 'cur' : '') + '"><span class="arr">' + (j ? '⇒' : '') + '</span>' + f.map(n => mini(n.sym)).join('') + '</li>').join('');
    linesEl.scrollTop = linesEl.scrollHeight;
  }
  function drawTreeAt(i, nextId) {
    const ex = expandedAt(i);
    drawTopTree(tree, root, {
      kidsOf: n => (n.kids && ex.has(n.id) ? n.kids : null),
      isNT: n => isNT(n.sym),
      cls: n => (isNT(n.sym) && !ex.has(n.id) ? 'open' : '') + (n.id === nextId ? ' next' : ''),
    });
  }
  function clearRules() { rulesEl.querySelectorAll('.alt').forEach(el => { el.className = 'alt'; el.querySelector('.mark').textContent = ''; }); }
  const formSyms = i => formAt(i).map(n => n.sym);

  function restText(i) {
    const n = steps.length;
    if (i === 0) return 'Start with the start symbol <b class="g">' + esc(G.start) + '</b>. Each step replaces the ' + word + ' nonterminal using one rule. Green lines show the tokens already made. A purple bracket shows the part a nonterminal still has to make.';
    if (i >= n) {
      return 'Done in ' + n + ' steps. Every token of the sentence has a green line, so <b>' + esc(target.join(' ')) + '</b> is in the language. ' +
        (right ? 'An LR parser does this rightmost derivation in reverse.' : 'Try <b>Rightmost</b>: the same tree, with the steps in a different order.');
    }
    const p = steps[i - 1].rule;
    return 'Step ' + i + ' used rule ' + p + ': <code>' + B.ruleHTML(p) + '</code>.' + (predict ? '' : ' Next: replace the ' + word + ' nonterminal, <b class="g">' + esc(steps[i].node.sym) + '</b>.');
  }
  function render(i) {
    k = i;
    fx.clear();
    clearRules();
    triesEl.innerHTML = '';
    const nextId = !predict && i < steps.length ? steps[i].node.id : null;
    drawForm(formAt(i), nextId);
    drawLines(i);
    drawTreeAt(i, nextId);
    const info = treeAlign(formAt(i));
    markTarget(info);
    drawAlign([...formEl.children], info);
    say(-1, restText(i));
  }

  // Which rules for this step can still reach the sentence?
  function judge(s) {
    const syms = s.before.map(n => n.sym);
    return B.rulesOf(s.node.sym).map(pi => {
      const f = B.replaceAt(syms, s.at, pi);
      const ok = B.canReach(f, target);
      const info = tryAlign(f);
      return { pi, f, ok, info, why: ok ? '' : failText(f, info) };
    });
  }

  async function play(i, guard) {
    const s = steps[i];
    const A = s.node.sym;
    const syms = formSyms(i);
    fx.clear();
    const keep = () => drawAlign([...formEl.children], treeAlign(formAt(i)));
    keep();

    // 1. Look: sweep across the form to the nonterminal we replace, and show its node in the tree.
    say(0, 'Find the ' + word + ' nonterminal in the sentential form.');
    const tiles = [...formEl.querySelectorAll('.tile')];
    const ntTile = tiles[s.at];
    const path = right ? tiles.slice(s.at).reverse() : tiles.slice(0, s.at + 1);
    for (const t of path) {
      t.classList.add('scan');
      await guard(wait(0.12));
      if (t !== ntTile) t.classList.remove('scan');
    }
    await guard(fx.ring(ntTile, C('--goto')));
    const node = tree.querySelector('.tn[data-id="' + s.node.id + '"]');
    if (node) await guard(fx.beam(ntTile, node.querySelector('rect'), C('--goto')));
    const sp = spanOf(s.node);
    const must = sp ? '<code>' + esc(target.slice(sp[0], sp[1]).join(' ')) + '</code>' : 'nothing (ε)';
    say(0, 'The ' + word + ' nonterminal is <b class="g">' + esc(A) + '</b> (the dashed node in the tree). Its purple bracket says it still has to make ' + must + '.' +
      (path.length > 1 ? ' The tiles ' + (right ? 'after' : 'before') + ' it are terminals: they are already matched (green lines) and never change.' : ''));
    await guard(wait(1));

    // 2. Choose: try each rule of A. Each try is a row; its lines show where it fits the sentence.
    const verdicts = judge(s);
    const alts = verdicts.map(v => rulesEl.querySelector('.alt[data-p="' + v.pi + '"]'));
    rulesEl.querySelectorAll('.alt').forEach(el => el.classList.add('dim'));
    alts.forEach(el => { el.classList.remove('dim'); el.classList.add('cand'); });
    const good = verdicts.filter(v => v.ok);
    if (predict && verdicts.length > 1) {
      say(1, 'Your turn. <b class="g">' + esc(A) + '</b> has to make ' + must + '. It has ' + verdicts.length + ' rules. Which one fits?');
      await guard(ask({
        prompt: 'Which rule replaces <b class="g">' + esc(A) + '</b>?',
        options: verdicts.map(v => ({ v: String(v.pi), html: '<b>' + v.pi + '</b>&nbsp; ' + B.ruleHTML(v.pi) })),
        correct: good.map(v => String(v.pi)),
        columns: true,
        whyWrong: pick => verdicts.find(v => String(v.pi) === pick).why + ' Watch the try rows below.',
        rightNote: pick => (good.length > 1 && +pick !== s.rule ? 'Rule ' + s.rule + ' also works here, so this sentence has more than one tree. The animation follows rule ' + s.rule + '.' : ''),
      }));
    }
    let chosenRow = null;
    if (verdicts.length === 1) {
      say(1, '<b class="g">' + esc(A) + '</b> has only one rule, so there is nothing to choose: rule ' + s.rule + '.');
      alts[0].classList.add('chosen');
      await guard(fx.beam(ntTile, alts[0], C('--goto')));
      await guard(wait(0.8));
    } else {
      say(1, '<b class="g">' + esc(A) + '</b> has to make ' + must + '. Try each rule: write the line it would give, then check its terminals against the target.');
      const reasons = [];
      for (const [j, v] of verdicts.entries()) {
        fx.clear();
        keep();
        alts[j].classList.add('trying');
        const row = document.createElement('div');
        row.className = 'bd-try';
        const start = s.at, len = G.prods[v.pi].rhs.length;
        row.innerHTML = '<span class="tr-n">rule ' + v.pi + '</span><span class="tr-f">' + v.f.map((x, q) => mini(x, q >= start && q < start + len ? ' new' : '')).join('') + (v.f.length ? '' : '<i class="note">empty</i>') + '</span><span class="tr-v"></span>';
        triesEl.appendChild(row);
        if (!reducedMotion) await guard(tween(row, { keyframes: [{ y: -10, opacity: 0, duration: 0 }, { y: 0, opacity: 1, duration: 0.3 }] }));
        await guard(fx.beam(alts[j], row.querySelector('.tr-n'), C('--goto'), 'left'));
        await guard(drawAlign([...row.querySelectorAll('.tr-f .mt')], v.info, { animate: true, guard }));
        if (!v.ok && v.info.at !== undefined) row.querySelectorAll('.tr-f .mt')[v.info.at].classList.add('miss');
        const verdict = row.querySelector('.tr-v');
        verdict.innerHTML = v.ok ? '<b class="ok">✓ fits the sentence</b>' : '<b class="e">✗ ' + (v.info.bad === 'stuck' ? 'can\'t make it' : 'does not fit') + '</b>';
        row.classList.add(v.ok ? 'good' : 'bad');
        alts[j].classList.remove('trying');
        alts[j].classList.add(v.ok ? 'good' : 'bad');
        alts[j].querySelector('.mark').textContent = v.ok ? '✓' : '✗';
        if (!reducedMotion) gsap.from(verdict, { scale: 0.5, opacity: 0, duration: 0.3, ease: 'back.out(3)' });
        reasons.push('<li class="' + (v.ok ? 'ok' : 'no') + '"><b>' + (v.ok ? '✓' : '✗') + ' Rule ' + v.pi + '</b> ' + (v.ok ? 'fits: every terminal finds its token (green lines).' : v.why) + '</li>');
        say(1, 'Try each rule of <b class="g">' + esc(A) + '</b> against the target:<ul class="why">' + reasons.join('') + '</ul>');
        if (v.pi === s.rule) chosenRow = row;
        await guard(wait(v.ok ? 0.9 : 1.4));
      }
      fx.clear();
      keep();
      if (good.length > 1) say(1, 'Try each rule of <b class="g">' + esc(A) + '</b> against the target:<ul class="why">' + reasons.join('') + '</ul>More than one rule works, so this sentence has more than one tree. We follow rule ' + s.rule + '.');
      alts[verdicts.findIndex(v => v.pi === s.rule)].classList.add('chosen');
      chosenRow.classList.add('chosen');
      triesEl.querySelectorAll('.bd-try:not(.chosen)').forEach(r => r.classList.add('gone'));
      await guard(wait(0.8));
    }

    // 3. Replace: the new line becomes the sentential form; new matches get their green lines.
    const rhs = G.prods[s.rule].rhs;
    say(2, 'Replace <b class="g">' + esc(A) + '</b> with ' + (rhs.length ? '<code>' + esc(rhs.join(' ')) + '</code>' : 'nothing (ε)') + '. That gives line ' + (i + 2) + ' of the derivation.');
    const ruleAlt = rulesEl.querySelector('.alt[data-p="' + s.rule + '"]');
    const src = chosenRow ? [...chosenRow.querySelectorAll('.tr-f .mt.new')] : [...ruleAlt.querySelectorAll('.rs')];
    const from = src.map(e => fx.rel(e));
    if (!reducedMotion) await guard(tween(ntTile, { y: -18, opacity: 0, scale: 0.7, duration: 0.3, ease: 'power2.in' }));
    fx.clear();
    const after = formAt(i + 1);
    drawForm(after, null);
    const kidIds = new Set((s.node.kids || []).map(c => c.id));
    const fresh = [...formEl.querySelectorAll('.tile')].filter((_, j) => kidIds.has(after[j].id));
    fresh.forEach((t, j) => {
      if (reducedMotion || !from[j]) return;
      const to = fx.rel(t);
      gsap.from(t, { x: from[j].cx - to.cx, y: from[j].cy - to.cy, scale: 0.55, duration: 0.6, delay: j * 0.06, ease: 'power2.inOut' });
    });
    if (!reducedMotion) gsap.to(triesEl.children, { opacity: 0, duration: 0.4, onComplete: () => { triesEl.innerHTML = ''; } });
    else triesEl.innerHTML = '';
    drawLines(i + 1);
    const last = linesEl.lastElementChild;
    if (last && !reducedMotion) gsap.from(last, { x: -16, opacity: 0, duration: 0.4 });
    drawTreeAt(i + 1, null);
    growKids(tree, s.node.id, [...kidIds]);
    await guard(wait(0.7));
    // Green lines: the old ones at once, the new matches drawn in.
    const before = new Set(treeAlign(formAt(i)).out.map(m => m.t));
    const info = treeAlign(after);
    const newly = new Set(info.out.filter(m => !before.has(m.t)).map(m => m.j));
    const tilesNow = [...formEl.children];
    drawAlign(tilesNow, { out: info.out.filter(m => !newly.has(m.j)), spans: info.spans });
    await guard(drawAlign(tilesNow, { out: info.out }, { animate: true, only: newly, guard }));
    markTarget(info);
    if (newly.size) {
      const made = [...newly].map(j => '<code>' + esc(after[j].sym) + '</code>').join(' ');
      say(2, 'Replace <b class="g">' + esc(A) + '</b> with ' + (rhs.length ? '<code>' + esc(rhs.join(' ')) + '</code>' : 'nothing (ε)') + '. Now ' + made + (newly.size > 1 ? ' are' : ' is') + ' matched too (new green line' + (newly.size > 1 ? 's' : '') + ').');
    }
    await guard(wait(0.8));
  }

  // On resize only the lines need to move.
  const onResize = () => { fx.clear(); drawAlign([...formEl.children], treeAlign(formAt(k))); };
  window.addEventListener('resize', onResize);
  return {
    render, play,
    get total() { return steps.length; },
    destroy() { window.removeEventListener('resize', onResize); host.innerHTML = ''; },
  };
}
