import gsap from 'gsap';
import { esc, wait, cssVar, reducedMotion } from '../../ui/anim.js';
import { createFx } from '../../ui/fx.js';
import { drawTopTree } from '../../ui/toptree.js';

// Ambiguity: one sentence, two parse trees. The sentence sits in the middle.
// Tree 1 draws its groups as brackets above it, tree 2 below it, from the smallest group up,
// and (with numbers) each group shows the value it computes. A guide line ties each group to its node.
export function createAmbiguity(host, { B, target, root, presetId, openPreset }) {
  const G = B.G;
  const isNT = n => B.isNT(n.sym);
  let alive = true, run = 0;
  if (!root) {
    host.innerHTML = '<section class="panel"><div class="alert bad">This sentence is not in the language, so it has no parse tree.</div></section>';
    return { destroy() { host.innerHTML = ''; } };
  }
  const r = B.search([G.start], target, 2);
  const two = r.found.length >= 2;
  const round = v => (v === null ? null : Math.round(v * 1000) / 1000);
  const sentence = '<code>' + esc(target.join(' ')) + '</code>';
  const trees = two ? r.found.slice(0, 2).map(c => B.treeFromChoices(c)) : [root];
  let d = 0;
  if (two) { const [c1, c2] = r.found; while (d < c1.length && c1[d] === c2[d]) d++; }
  const fix = presetId === 'num' ? 'assoc' : 'unamb';
  const vals = trees.map(t => round(B.evalTree(t)));
  const numeric = vals.every(v => v !== null);

  const card = (t, n) => `
    <div class="am-card" data-n="${n}">
      <div class="am-h"><b>Tree ${n}</b>${two ? '<span>uses rule ' + r.found[n - 1][d] + ' at step ' + (d + 1) + '</span>' : ''}</div>
      <p>Groups it as <code>${esc(B.bracket(t))}</code>${vals[n - 1] !== null ? ' = <b class="am-v">' + vals[n - 1] + '</b>' : ''}</p>
      <div class="am-tree"><svg class="ptree"></svg></div>
    </div>`;
  host.innerHTML = `
    <section class="panel am">
      ${two
        ? `<div class="verdict bad">Ambiguous: two parse trees</div>
           <p>The same sentence ${sentence} has two different leftmost derivations. They agree for the first ${d} step${d === 1 ? '' : 's'}, then pick different rules. Watch how each tree groups the tokens: <b class="t1">tree 1 above</b>, <b class="t2">tree 2 below</b>.</p>`
        : `<div class="verdict ok">One parse tree</div>
           <p>For ${sentence} this grammar gives exactly one parse tree${r.gaveUp ? ' (the search stopped early, so this is not certain)' : ''}. Its groups are drawn above the sentence.</p>`}
      <div class="am-sent">
        <div class="am-toks">${target.map((t, i) => '<span class="tok' + (t.length > 2 ? ' long' : '') + '" data-i="' + i + '">' + esc(t) + '</span>').join('')}</div>
      </div>
      <div class="am-result" hidden></div>
      <div class="am-grid${two ? '' : ' one'}">${trees.map((t, i) => card(t, i + 1)).join('')}</div>
      <div class="row"><button class="btn sm" type="button" data-a="replay">Play again</button></div>
      ${two
        ? `<p class="note">How to fix it: give each operator level its own nonterminal (precedence), and let the recursion go only on one side (associativity). Compare with <button class="linkbtn" type="button" data-preset="${fix}">the unambiguous version</button>. In LR Parsing, an ambiguous grammar shows up as a conflict in the table.</p>`
        : `<p class="note">One sentence with one tree does not prove the whole grammar is unambiguous. Try the <button class="linkbtn" type="button" data-preset="amb">ambiguous expression grammar</button> to see the problem.</p>`}
    </section>`;
  const panel = host.firstElementChild;
  const sent = panel.querySelector('.am-sent');
  const fx = createFx(panel, 'am');
  const toks = [...panel.querySelectorAll('.am-toks .tok')];
  const color = n => cssVar(n === 1 ? '--reduce' : '--goto');

  // Groups: nodes with at least two children that cover more than one token, smallest first.
  const leafIndex = t => { const m = new Map(); B.frontier(t).forEach((x, i) => m.set(x.id, i)); return m; };
  function groupsOf(t) {
    const li = leafIndex(t), out = [];
    const walk = n => {
      if (li.has(n.id)) return [li.get(n.id), li.get(n.id), 0];
      let lo = Infinity, hi = -Infinity, lvl = 0;
      const kids = (n.kids || []).filter(c => !c.eps);
      kids.forEach(c => { const [a, b, l] = walk(c); lo = Math.min(lo, a); hi = Math.max(hi, b); lvl = Math.max(lvl, l); });
      if (kids.length >= 2 && hi > lo) { lvl++; out.push({ n, lo, hi, lvl, v: round(B.evalTree(n)) }); }
      return [lo, hi, lvl];
    };
    walk(t);
    return out;
  }
  const groups = trees.map(groupsOf);
  const maxLvl = Math.max(1, ...groups.flat().map(g => g.lvl));
  sent.style.paddingTop = (12 + maxLvl * 18) + 'px';
  sent.style.paddingBottom = (two ? 12 + maxLvl * 18 + (numeric ? 30 : 6) : 10) + 'px';

  function drawTrees() {
    trees.forEach((t, i) => {
      const svg = panel.querySelector('.am-card[data-n="' + (i + 1) + '"] .ptree');
      const split = two ? B.stepsFor(t, 'left')[d].node : null;
      drawTopTree(svg, t, { isNT, cls: x => (split && x.id === split.id ? 'split' : '') });
    });
  }
  const nodeEl = (i, n) => panel.querySelector('.am-card[data-n="' + (i + 1) + '"] .tn[data-id="' + n.id + '"]');

  // One bracket over (tree 1) or under (tree 2) the tokens it groups.
  function bracket(i, g, animate) {
    const a = fx.rel(toks[g.lo]), b = fx.rel(toks[g.hi]);
    const up = i === 0, off = 8 + g.lvl * 18;
    const y = up ? a.y - off : a.b + off, tip = up ? 6 : -6;
    const path = 'M' + (a.x + 2) + ' ' + (y + tip) + ' L' + (a.x + 2) + ' ' + y + ' L' + (b.r - 2) + ' ' + y + ' L' + (b.r - 2) + ' ' + (y + tip);
    const p = fx.draw(path, color(i + 1), { w: 3, instant: !animate });
    if (g.v !== null && numeric) fx.tag('= ' + g.v, (a.x + b.r) / 2, up ? y - 2 : y + 22, 'val t' + (i + 1));
    return { p, mid: { x: (a.x + b.r) / 2, y } };
  }

  async function play() {
    const my = ++run;
    const live = () => alive && my === run;
    fx.clear();
    panel.querySelector('.am-result').hidden = true;
    drawTrees();
    fx.size();
    panel.querySelectorAll('.ptree .tn').forEach(e => e.classList.remove('on'));
    if (reducedMotion) { groups.forEach((gs, i) => gs.forEach(g => bracket(i, g, false))); showResult(); return; }
    await wait(0.4);
    for (const [i, gs] of groups.entries()) {
      for (const g of gs) {
        if (!live()) return;
        const node = nodeEl(i, g.n);
        if (node) node.classList.add('on');
        const { p, mid } = bracket(i, g, true);
        // guide line from the tree node to its bracket, then fade it
        let link = null;
        if (node) {
          const n = fx.rel(node.querySelector('rect'));
          link = fx.draw(fx.curve({ x: n.cx, y: n.y - 2 }, mid), color(i + 1), { w: 1.6, dash: '4 4' });
        }
        await p;
        if (node && g.v !== null && numeric) gsap.fromTo(node.querySelector('rect'), { scale: 1 }, { scale: 1.2, transformOrigin: '50% 50%', duration: 0.2, yoyo: true, repeat: 1 });
        await wait(0.55);
        if (!live()) return;
        const l = await link;
        if (l) gsap.to(l, { opacity: 0, duration: 0.4, onComplete: () => l.remove() });
      }
      await wait(0.4);
    }
    if (live()) showResult();
  }
  function showResult() {
    const box = panel.querySelector('.am-result');
    if (!two) {
      box.innerHTML = vals[0] !== null ? 'This tree computes <b>' + vals[0] + '</b>.' : 'One tree, so one way to group the sentence: <code>' + esc(B.bracket(trees[0])) + '</code>.';
    } else if (numeric && vals[0] !== vals[1]) {
      box.innerHTML = '<b class="t1">Tree 1 = ' + vals[0] + '</b> and <b class="t2">tree 2 = ' + vals[1] + '</b>. Same sentence, different answers. That is why ambiguity is a problem: the meaning of the program would depend on which tree the compiler picks.';
    } else {
      box.innerHTML = 'Tree 1 groups it as <code>' + esc(B.bracket(trees[0])) + '</code>, tree 2 as <code>' + esc(B.bracket(trees[1])) + '</code>. With <code>-</code> and <code>/</code> these mean different things: which operator is done first changes the result.';
    }
    box.hidden = false;
    if (!reducedMotion) gsap.from(box, { y: 10, opacity: 0, duration: 0.4 });
  }

  panel.addEventListener('click', e => {
    const b = e.target.closest('[data-preset]');
    if (b) openPreset(b.dataset.preset);
    if (e.target.closest('[data-a="replay"]')) play();
  });
  const onResize = () => { run++; fx.clear(); groups.forEach((gs, i) => gs.forEach(g => bracket(i, g, false))); };
  window.addEventListener('resize', onResize);
  play();
  return { destroy() { alive = false; window.removeEventListener('resize', onResize); host.innerHTML = ''; } };
}
