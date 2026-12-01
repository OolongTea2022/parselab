import gsap from 'gsap';
import { esc, reducedMotion } from '../../ui/anim.js';
import { leftRecursion, pairwise, suggestFix, rText, firstWhy } from '../../core/rd.js';

// Grammar check: can recursive descent use this grammar?
// 1. no left recursion, 2. the pairwise disjointness test. With "Test yourself", answer first.
export function createCheck(host, { g, useFix }) {
  const chain = leftRecursion(g), pw = pairwise(g), fix = suggestFix(g);
  const answers = {};
  host.innerHTML = '<div class="rc"></div>';
  const root = host.firstElementChild;
  let self = false, revealed = false;
  const because = o => firstWhy(g, o);
  const chip = (t, clash) => '<span class="fchip' + (clash ? ' clash' : '') + '">' + esc(t) + '</span>';
  const right = key => (key === 'lr' ? (chain ? 'Has it' : 'None') : (pw.find(p => 'pw' + p.A === key).clash ? 'Fail' : 'Pass'));
  const keys = ['lr', ...pw.map(p => 'pw' + p.A)];

  function qBtns(key, a, b) {
    return '<span class="seg" data-q="' + key + '">' + [a, b].map(v => '<button type="button" data-v="' + v + '" aria-pressed="' + (answers[key] === v) + '">' + v + '</button>').join('') + '</span>';
  }
  const mark = key => (revealed && answers[key] ? (answers[key] === right(key) ? ' <span class="tag first">you got it</span>' : ' <span class="tag retry">you said ' + answers[key] + '</span>') : '');

  function render() {
    const hide = self && !revealed;
    let h = '<div class="rc-top"><label class="rc-self"><input type="checkbox" ' + (self ? 'checked' : '') + '> Test yourself first (hide the answers)</label></div>';
    // 1. left recursion
    h += '<section class="panel rc-card"><div class="rc-h"><b>1. Left recursion</b>' + (hide ? qBtns('lr', 'Has it', 'None') : '') + '</div>';
    h += '<p class="note">Can a nonterminal start with itself? Then its function calls itself before it reads any token, again and again.</p>';
    if (!hide) {
      if (chain) {
        h += '<p><span class="verdict bad">Left recursive</span>' + mark('lr') + '</p><div class="rc-chain">' + chain.map((A, i) => (i ? '<span class="rc-ar">→ starts with</span>' : '') + '<span class="tile nt long">' + esc(A) + '</span>').join('') + '</div>';
        h += '<p>' + (chain.length === 2 ? esc(chain[0]) + ' can start with itself.' : 'Following the first symbols leads back to ' + esc(chain[0]) + ' (indirect left recursion).') + '</p>';
      } else h += '<p><span class="verdict ok">No left recursion</span>' + mark('lr') + '</p><p>No nonterminal can reach itself as the first symbol.</p>';
    }
    h += '</section>';
    // 2. pairwise
    h += '<section class="panel rc-card"><div class="rc-h"><b>2. Pairwise disjointness test</b></div><p class="note">For each nonterminal with more than one choice, the FIRST sets of the choices must not share a token. Then one token of lookahead always picks the right choice.</p>';
    if (!pw.length) h += '<p>No nonterminal has more than one choice, so the test passes.</p>';
    for (const p of pw) {
      h += '<div class="rc-row"><div class="rc-h"><span class="tile nt long">' + esc(p.A) + '</span>' + (hide ? qBtns('pw' + p.A, 'Pass', 'Fail') : '<span>' + (p.clash ? '<span class="verdict bad">Fails</span>' : '<span class="verdict ok">Passes</span>') + mark('pw' + p.A) + '</span>') + '</div>';
      h += '<table class="rc-tbl"><thead><tr><th>Choice</th><th>FIRST</th><th>Why</th></tr></thead><tbody>' + p.info.map((x, k) => {
        const inClash = !hide && p.clash && (k === p.clash.i || k === p.clash.j);
        const f = hide ? '<span class="note">?</span>' : [...x.f].map(t => chip(t, inClash && p.clash.toks.includes(t))).join('') + (x.n ? chip('ε', inClash && p.clash.toks[0].startsWith('(')) : '');
        return '<tr class="' + (inClash ? 'clash' : '') + '"><td><code>' + esc(rText(x.o, true)) + '</code></td><td>' + f + '</td><td class="rc-bc">' + (hide ? '' : because(x.o)) + '</td></tr>';
      }).join('') + '</tbody></table>';
      if (!hide && p.clash) h += '<p class="rc-why">Choices ' + (p.clash.i + 1) + ' and ' + (p.clash.j + 1) + ' share ' + esc(p.clash.toks.join(', ')) + '. Seeing that token, the parser can\'t tell which one to use.</p>';
      h += '</div>';
    }
    h += '</section>';
    if (hide) h += '<div class="row"><button class="btn primary" type="button" data-a="reveal">Check my answers</button><span class="note">Answer each part, then check.</span></div>';
    else {
      if (revealed && self) h += '<p class="rc-score">You got ' + keys.filter(k => answers[k] === right(k)).length + ' of ' + keys.length + '.</p>';
      if (fix) h += '<section class="panel rc-card rc-fix"><b>How to fix it</b><p>' + fix.what + '</p><pre class="rc-rule">' + esc(fix.rule) + '</pre><button class="btn primary" type="button" data-a="fix">Try the fixed grammar</button></section>';
      else if (!chain && pw.every(p => !p.clash)) h += '<section class="panel rc-card rc-good"><b>Good for recursive descent.</b> One token of lookahead is always enough to pick a choice. <button class="linkbtn" type="button" data-a="watch">Watch it run</button></section>';
    }
    root.innerHTML = h;
    if (!reducedMotion && !hide) {
      gsap.from(root.querySelectorAll('.verdict'), { scale: 0.4, opacity: 0, duration: 0.4, stagger: 0.12, ease: 'back.out(2.5)' });
      gsap.from(root.querySelectorAll('.fchip'), { y: -8, opacity: 0, duration: 0.25, stagger: 0.02 });
      gsap.to(root.querySelectorAll('.fchip.clash'), { scale: 1.2, duration: 0.25, yoyo: true, repeat: 3, delay: 0.6 });
    }
  }

  root.addEventListener('click', e => {
    const q = e.target.closest('[data-q] button');
    if (q) { answers[q.closest('[data-q]').dataset.q] = q.dataset.v; render(); return; }
    const a = e.target.closest('[data-a]');
    if (!a) return;
    if (a.dataset.a === 'reveal') { revealed = true; render(); }
    if (a.dataset.a === 'fix') useFix(g.nts.map(A => (A === fix.A ? fix.rule : A + ' -> ' + rText(g.rules[A], true))).join('\n'));
    if (a.dataset.a === 'watch') useFix(null);
  });
  root.addEventListener('change', e => {
    if (!e.target.closest('.rc-self')) return;
    self = e.target.checked;
    revealed = false;
    render();
  });
  render();
  return { destroy() { host.innerHTML = ''; } };
}
