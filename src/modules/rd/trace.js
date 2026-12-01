import gsap from 'gsap';
import { wait, tween, esc, cssVar, reducedMotion } from '../../ui/anim.js';
import { createFx } from '../../ui/fx.js';
import { drawTopTree } from '../../ui/toptree.js';
import { rText, setText, tokName, fname } from '../../core/rd.js';

// A recursive-descent parser running. The call stack is a pile of code cards:
// each call puts the function's card on top, and the cards below show the line where they wait.
// Guide lines link the running line to what it works on: nextToken, the tree, the card it calls.
export function createTrace(host, { g, run, say, ask, predict }) {
  host.innerHTML = `
    <div class="rd">
      <section class="panel rd-deckp">
        <div class="lab"><span>Call stack</span><span>one card per call · the top card is running</span></div>
        <div class="rd-deck"></div>
      </section>
      <div class="rd-col">
        <section class="panel">
          <div class="lab"><span>Input</span><span>nextToken is marked</span></div>
          <div class="rd-toks"></div>
        </section>
        <section class="panel"><div class="lab"><span>Parse tree</span><span>the bold path = the call stack</span></div><div class="rd-treebox"><svg class="ptree"></svg></div></section>
        <section class="panel"><div class="lab"><span>Output</span><span>what printf and lex print</span></div><div class="rd-out"></div></section>
      </div>
    </div>`;
  const board = host.querySelector('.rd');
  const $ = s => host.querySelector(s);
  const deckEl = $('.rd-deck'), toksEl = $('.rd-toks'), outEl = $('.rd-out'), tree = $('.ptree');
  const fx = createFx(board, 'rd');
  const C = n => cssVar(n);
  const ev = run.ev, toks = run.toks;
  let k = 0;

  // ---------- the call stack after each event: [{ fn, line, back }] from main up to the running call ----------
  const snaps = [];
  {
    let cur = [{ fn: 'main', line: g.info.main.head }];
    snaps.push(cur);
    for (const e of ev) {
      cur = cur.map(f => ({ ...f, back: false }));
      const top = cur[cur.length - 1];
      if (e.kind === 'enter') cur.push({ fn: e.fn, line: e.line });
      else if (e.kind === 'exit') { cur.pop(); cur[cur.length - 1].back = true; }
      else top.line = e.line;
      snaps.push(cur);
    }
  }
  // The lines of one function, without the comment and blank lines.
  const linesOf = fn => g.code.map((l, i) => ({ l, i })).filter(x => x.l.fn === fn && x.l.kind !== 'comment' && x.l.text.trim());
  const ruleOf = fn => (fn === 'main' ? 'reads the first token, then calls ' + fname(g.start) + '()' : fn + ' → ' + rText(g.rules[fn], true));

  function drawDeck(frames, opt = {}) {
    const top = frames[frames.length - 1];
    let h = '<div class="card top" data-fn="' + esc(top.fn) + '"><div class="card-h"><b>' + esc(fname(top.fn)) + '()</b><span>' + esc(ruleOf(top.fn)) + '</span></div><div class="card-code">' +
      linesOf(top.fn).map(({ l, i }) => {
        const cls = i === top.line ? (opt.err ? ' err' : top.back ? ' back' : ' run') : '';
        return '<div class="cl k-' + (l.kind || 'x') + cls + '" data-l="' + i + '"><code>' + esc(l.text.replace(/^ {4}/, '')) + '</code>' + (i === top.line && top.back ? '<em>back here</em>' : '') + '</div>';
      }).join('') + '</div></div>';
    for (let j = frames.length - 2; j >= 0; j--) {
      const f = frames[j];
      h += '<div class="card paused' + (opt.bad && f.fn === opt.bad ? ' bad' : '') + '" data-fn="' + esc(f.fn) + '" data-j="' + j + '"><b>' + esc(fname(f.fn)) + '()</b><code>' + esc(g.code[f.line].text.trim()) + '</code><em>waits here</em></div>';
    }
    deckEl.innerHTML = h;
  }
  const lineEl = i => deckEl.querySelector('.card.top .cl[data-l="' + i + '"]');

  // ---------- input, output, tree ----------
  const at = c => (c > 0 ? ev[c - 1] : null);
  const tokText = p => (toks[p] ? '<b>' + esc(tokName(toks[p].t)) + '</b> (' + esc(toks[p].lex) + ')' : '<b>EOF</b>');
  function drawToks(pos) {
    toksEl.innerHTML = toks.map((t, i) => '<span class="rtok' + (i < pos ? ' used' : '') + (i === pos ? ' cur' : '') + '" data-i="' + i + '"><b>' + esc(t.lex) + '</b><small>' + esc(tokName(t.t)) + '</small></span>').join('') +
      '<span class="rtok eof' + (pos === toks.length ? ' cur' : '') + '" data-i="' + toks.length + '"><b>EOF</b><small>end</small></span>';
  }
  function drawOut(n) {
    outEl.innerHTML = run.out.slice(0, n).map((l, i) => '<div class="' + (l.startsWith('Enter') ? 'en' : l.startsWith('Exit') ? 'ex' : 'nx') + (i === n - 1 ? ' new' : '') + '">' + esc(l) + '</div>').join('');
    outEl.scrollTop = outEl.scrollHeight;
  }
  const exitAt = new Map();
  ev.forEach((x, i) => { if (x.kind === 'exit') exitAt.set(x.node, i); });
  function drawTreeAt(c) {
    if (!run.root || run.root.at >= c) { tree.innerHTML = ''; tree.setAttribute('width', 0); tree.setAttribute('height', 0); return; }
    const e = at(c);
    const done = e && e.kind === 'done';
    const live = n => n.nt && !done && !(exitAt.has(n.id) && exitAt.get(n.id) < c);
    drawTopTree(tree, run.root, {
      kidsOf: n => n.kids.filter(x => x.at < c),
      isNT: n => n.nt,
      cls: n => (live(n) ? 'live' : ''),
      edgeCls: (p, n) => (live(p) && live(n) ? 'live' : ''),
    });
  }
  const treeNode = id => tree.querySelector('.tn[data-id="' + id + '"]');
  const liveTip = () => { const l = [...tree.querySelectorAll('.tn.live')]; return l[l.length - 1]; };

  // ---------- words ----------
  function describe(e) {
    const nt = tokText(e.pos);
    switch (e.kind) {
      case 'start': return 'main() calls <code>lex()</code>. It reads the first token into <code>nextToken</code>. Now nextToken is ' + nt + '.';
      case 'call': return '<b class="g">' + esc(fname(e.from)) + '()</b> calls <b class="g">' + esc(fname(e.fn)) + '()</b>. A nonterminal in a rule means "call its function". ' + esc(fname(e.from)) + '() stops at this line and waits until ' + esc(fname(e.fn)) + '() returns.';
      case 'enter': return '<b class="g">' + esc(fname(e.fn)) + '()</b> starts. Its card goes on top of the stack, it prints <code>Enter ' + esc(e.fn) + '</code>, and a new node joins the tree.';
      case 'lex': return 'The token matches, so <code>lex()</code> reads the next one and prints it. Now nextToken is ' + nt + '.';
      case 'test': {
        const w = e.what === 'rep' ? 'loop' : 'optional part';
        return '<code>' + (e.what === 'rep' ? 'while' : 'if') + '</code>: is nextToken in ' + esc(setText(e.set)) + '? ' + (e.go ? '<b class="ok">Yes</b>, nextToken is ' + nt + '. The ' + w + ' runs' + (e.what === 'rep' ? ' (again)' : '') + '.' : '<b class="e">No</b>, nextToken is ' + nt + '. The ' + w + ' is skipped' + (e.what === 'rep' ? ' and the loop ends' : '') + '.');
      }
      case 'choose': {
        const opts = e.alt.opts.map(o => '<li><code>' + esc(rText(o, true)) + '</code> starts with ' + esc(setText(g.F(o).f)) + (g.F(o).n ? ' or nothing' : '') + '</li>').join('');
        return 'Pick a choice by looking at nextToken. ' + (e.pick >= 0 ? 'nextToken is ' + nt + ', so the parser takes <code>' + esc(rText(e.alt.opts[e.pick], true)) + '</code>.' : 'nextToken is ' + nt + ', and no choice can start with it.') + '<ul class="why">' + opts + '</ul>';
      }
      case 'exit': {
        const caller = snaps[ev.indexOf(e) + 1];
        const to = caller[caller.length - 1].fn;
        return '<b class="g">' + esc(fname(e.fn)) + '()</b> is done. It prints <code>Exit ' + esc(e.fn) + '</code> and its card comes off the stack. Control goes back to <b class="g">' + esc(fname(to)) + '()</b>, right after the line that called it. nextToken stays ' + nt + '.';
      }
      case 'loop': return '<b class="e">Infinite recursion.</b> ' + esc(fname(e.fn)) + '() called itself again without reading any token. Look at the cards: they are all the same, and nextToken never moves. The stack grows until the program crashes. This is why left recursion breaks recursive descent. Open <b>Grammar check</b> for the fix.';
      case 'error': return '<b class="e">Syntax error.</b> ' + e.msg;
      case 'done': return '<b class="ok">Parsed.</b> ' + esc(fname(g.start)) + '() returned to main() and nextToken is EOF. The input is a valid sentence.';
    }
    return '';
  }

  function render(c) {
    k = c;
    fx.clear();
    const e = at(c);
    drawDeck(snaps[c], { err: e && (e.kind === 'error' || e.kind === 'loop'), bad: e && e.kind === 'loop' ? e.fn : null });
    drawToks(e ? e.pos : -1);
    drawOut(e ? e.out : 0);
    drawTreeAt(c);
    say(-1, c === 0 ? 'The program starts in <code>main()</code>. Press <b>Next step</b> to run one line at a time. Watch the cards: each call puts a new card on top.' : describe(e));
  }

  // ---------- Predict questions ----------
  function question(e) {
    const ntxt = toks[e.pos] ? tokName(toks[e.pos].t) + ' (' + toks[e.pos].lex + ')' : 'EOF';
    if (e.kind === 'test') {
      return ask({
        prompt: 'nextToken is <b>' + esc(ntxt) + '</b>. The line is <code>' + esc(g.code[e.line].text.trim()) + '</code>. Does the ' + (e.what === 'rep' ? 'loop body run' : 'optional part run') + '?',
        options: ['Yes', 'No'],
        correct: e.go ? 'Yes' : 'No',
        whyWrong: () => 'The set is ' + esc(setText(e.set)) + ', and ' + esc(ntxt) + (e.go ? ' is' : ' is not') + ' in it.',
        goLabel: 'Continue',
      });
    }
    const opts = e.alt.opts.map(o => rText(o, true));
    if (!e.alt.opts.some(o => g.F(o).n)) opts.push('error: no choice fits');
    return ask({
      prompt: 'nextToken is <b>' + esc(ntxt) + '</b>. Which choice does <b class="g">' + esc(fname(e.fn)) + '()</b> take?',
      options: opts,
      correct: e.pick >= 0 ? rText(e.alt.opts[e.pick], true) : 'error: no choice fits',
      columns: true,
      whyWrong: () => e.alt.opts.map(o => '<code>' + esc(rText(o, true)) + '</code> can start with ' + esc(setText(g.F(o).f))).join('; ') + '.',
      goLabel: 'Continue',
    });
  }

  // ---------- one step ----------
  // Mark the line that runs now in the top card.
  function runLine(i, cls = 'run') {
    deckEl.querySelectorAll('.card.top .cl').forEach(l => { l.classList.remove('run', 'back', 'err'); const m = l.querySelector('em'); if (m) m.remove(); });
    const l = lineEl(i);
    if (l) { l.classList.add(cls); if (!reducedMotion) gsap.from(l, { backgroundColor: 'rgba(13,138,124,.35)', duration: 0.5 }); }
    return l;
  }
  const curTok = () => toksEl.querySelector('.rtok.cur');

  async function play(c, guard) {
    const e = ev[c];
    fx.clear();
    fx.size();
    const line = runLine(e.line, e.kind === 'error' || e.kind === 'loop' ? 'err' : 'run');
    if (predict && (e.kind === 'test' || e.kind === 'choose')) {
      say(-1, 'Your turn. Compare the marked line with nextToken.');
      if (line && curTok()) await guard(fx.beam(line, curTok(), C('--shift')));
      await guard(question(e));
      fx.clear();
    }
    say(-1, describe(e));

    if (e.kind === 'start') {
      drawToks(0);
      if (line) await guard(fx.beam(line, curTok(), C('--shift')));
      await guard(fx.ring(curTok(), C('--shift')));
      drawOut(e.out);
    } else if (e.kind === 'call') {
      // the call line points at the tree node that will get a new child
      const tip = liveTip();
      if (line && tip) await guard(fx.beam(line, tip.querySelector('rect'), C('--goto')));
      if (line) fx.tag('call ' + esc(fname(e.fn)) + '()', fx.rel(line).r - 40, fx.rel(line).y, 'go');
      await guard(wait(0.8));
    } else if (e.kind === 'enter') {
      // the caller's card steps down, the new card lands on top
      const old = deckEl.querySelector('.card.top');
      if (old && !reducedMotion) await guard(tween(old, { scale: 0.96, opacity: 0.5, duration: 0.25 }));
      drawDeck(snaps[c + 1]);
      const card = deckEl.querySelector('.card.top');
      if (!reducedMotion) await guard(tween(card, { keyframes: [{ y: -50, opacity: 0, duration: 0 }, { y: 0, opacity: 1, duration: 0.45, ease: 'back.out(1.4)' }] }));
      drawTreeAt(c + 1);
      drawOut(e.out);
      const node = treeNode(e.node);
      fx.size();
      if (node) {
        if (!reducedMotion) gsap.from(node, { opacity: 0, duration: 0.35 });
        await guard(fx.beam(card.querySelector('.card-h'), node.querySelector('rect'), C('--goto')));
      }
      const waits = deckEl.querySelector('.card.paused');
      if (waits && !reducedMotion) gsap.fromTo(waits, { x: -6 }, { x: 0, duration: 0.4, ease: 'elastic.out(2, 0.4)' });
      await guard(wait(0.5));
    } else if (e.kind === 'lex') {
      const from = toksEl.querySelector('.rtok[data-i="' + (e.pos - 1) + '"]');
      if (line && from) await guard(fx.beam(line, from, C('--shift')));
      drawTreeAt(c + 1);
      const leaf = treeNode(e.node);
      if (from && leaf && !reducedMotion) {
        const ghost = fx.ghost(from);
        leaf.style.opacity = 0;
        await guard(fx.fly(ghost, leaf.querySelector('rect'), { scale: 0.7, dur: 0.6 }));
        ghost.remove();
        leaf.style.opacity = 1;
      }
      fx.clear();
      drawToks(e.pos);
      drawOut(e.out);
      if (!reducedMotion && curTok()) await guard(tween(curTok(), { y: -10, duration: 0.2, yoyo: true, repeat: 1 }));
    } else if (e.kind === 'test' || e.kind === 'choose') {
      const tok = curTok();
      if (!predict && line && tok) await guard(fx.beam(line, tok, C('--shift')));
      await guard(fx.ring(tok, C('--shift')));
      const set = e.kind === 'test' ? e.set : (e.pick >= 0 ? g.F(e.alt.opts[e.pick]).f : new Set());
      const ok = e.kind === 'test' ? e.go : e.pick >= 0;
      if (line) { const r = fx.rel(line); fx.tag((ok ? '✓ in ' : '✗ not in ') + esc(setText(set)), r.r - 10, r.y + 2, ok ? 'yes' : 'no'); }
      await guard(wait(1.2));
    } else if (e.kind === 'exit') {
      drawOut(e.out);
      const card = deckEl.querySelector('.card.top');
      const node = treeNode(e.node);
      if (node && card) await guard(fx.beam(card.querySelector('.card-h'), node.querySelector('rect'), C('--goto')));
      await guard(wait(0.3));
      fx.clear();
      if (!reducedMotion) await guard(tween(card, { x: 60, y: -20, opacity: 0, rotation: 4, duration: 0.4, ease: 'power2.in' }));
      drawDeck(snaps[c + 1]);
      drawTreeAt(c + 1);
      const back = deckEl.querySelector('.card.top .cl.back');
      if (back && !reducedMotion) gsap.from(deckEl.querySelector('.card.top'), { scale: 0.96, opacity: 0.6, duration: 0.3 });
      if (back && !reducedMotion) gsap.fromTo(back, { backgroundColor: 'rgba(87,71,212,.35)' }, { backgroundColor: 'rgba(87,71,212,.12)', duration: 0.8 });
      await guard(wait(0.4));
    } else if (e.kind === 'error' || e.kind === 'loop') {
      if (e.kind === 'loop') drawDeck(snaps[c + 1], { err: true, bad: e.fn });
      const l = e.kind === 'loop' ? lineEl(e.line) : line;
      if (l && !reducedMotion) await guard(tween(l, { x: 6, duration: 0.06, repeat: 5, yoyo: true }));
      await guard(wait(0.6));
    } else if (e.kind === 'done') {
      drawDeck(snaps[c + 1]);
      drawTreeAt(c + 1);
      if (!reducedMotion) await guard(tween(tree.querySelectorAll('.tn rect'), { scale: 1.12, transformOrigin: '50% 50%', duration: 0.2, yoyo: true, repeat: 1, stagger: 0.03 }));
    }
    await guard(wait(0.4));
  }

  return {
    render, play,
    get total() { return ev.length; },
    destroy() { host.innerHTML = ''; },
  };
}
