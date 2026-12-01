import './bnf.css';
import { parseGrammar } from '../../core/grammar.js';
import { createBNF } from '../../core/bnf.js';
import { randomSentence } from '../../core/lr.js';
import { createWorkbench } from '../../ui/workbench.js';
import { createStepper } from '../../ui/stepper.js';
import { esc } from '../../ui/anim.js';
import { PRESETS } from './presets.js';
import { createDerive } from './derive.js';
import { createDerivePractice } from './practice.js';
import { createAmbiguity } from './ambiguity.js';

export function mountBNF(page, app) {
  let G, B, target = [], root = null, gaveUp = false, view = null, order = 'left';
  const wb = createWorkbench(page, {
    key: 'bnf',
    title: 'BNF &amp; Derivations',
    lede: 'A derivation starts from the start symbol and replaces one nonterminal at a time, until only the sentence is left. Watch each choice, pick the rules yourself, write your own derivation, and see when one sentence has two trees.',
    presets: PRESETS,
    modes: [
      { id: 'watch', label: 'Watch', tip: 'See every step, with the reason for the rule' },
      { id: 'predict', label: 'Predict', tip: 'Pick the rule at each step' },
      { id: 'practice', label: 'Practice', tip: 'Write the derivation yourself' },
      { id: 'amb', label: 'Ambiguity', tip: 'Does this sentence have two parse trees?' },
    ],
    phases: ['Look', 'Choose', 'Replace'],
    inputLabel: 'Sentence',
    inputPlaceholder: 'type a sentence…',
    editHelp: 'One rule per line. Use <code>-&gt;</code> and <code>|</code>. Write nonterminals like <code>&lt;expr&gt;</code>, with spaces between symbols. The first rule\'s left side is the start symbol.',
    hooks: {
      grammar(text) {
        const g = parseGrammar(text);
        if (g.error) return { error: g.error };
        G = g;
        B = createBNF(G);
        return { warn: G.warnings.length ? '<div class="alert warn">' + G.warnings.map(esc).join('<br>') + '</div>' : '' };
      },
      input(str) {
        const r = B.tokenize(str, false);
        if (r.error) return { error: r.error };
        target = r.tokens;
        const s = B.search([G.start], target, 1);
        root = s.found.length ? B.treeFromChoices(s.found[0]) : null;
        gaveUp = s.gaveUp;
        mount();
        return {};
      },
      sample() {
        const s = randomSentence(G, { isNT: x => x === G.aug || G.nts.includes(x) }, 6);
        return s ? s.join(' ') : null;
      },
      mode() { wb.reason.resetScore(); mount(); },
      next: () => stepper.next(),
      back: () => stepper.back(),
      reset: () => stepper.reset(),
      play: () => stepper.playAll(),
    },
  });
  const stepper = createStepper({
    total: () => (view && view.total) || 0,
    render: k => { if (view && view.render) view.render(k); },
    play: (k, guard) => view.play(k, guard),
    canSkip: () => wb.mode === 'watch',
    update: info => wb.controls({ ...info, noPlay: wb.mode === 'predict' }),
  });

  // Leftmost / rightmost, and a link to try the same grammar in LR.
  wb.extra.innerHTML = `
    <span class="seg" role="group" aria-label="Order"><button type="button" data-order="left">Leftmost</button><button type="button" data-order="right">Rightmost</button></span>
    <button class="linkbtn" type="button" data-tolr title="Build the LR table for this grammar and parse this sentence">Parse it with LR →</button>`;
  wb.extra.addEventListener('click', e => {
    const o = e.target.closest('[data-order]');
    if (o && o.dataset.order !== order) { order = o.dataset.order; mount(); }
    if (e.target.closest('[data-tolr]')) app.open('lr', wb.$('#gtext').value, target.join(' '));
  });

  function mount() {
    stepper.cancel();
    if (view) { view.destroy(); view = null; }
    const mode = wb.mode;
    const stepping = mode === 'watch' || mode === 'predict';
    wb.showControls(stepping);
    wb.showReason(stepping);
    wb.$$('[data-order]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.order === order)));
    const stage = wb.stage;
    if (!root && mode !== 'amb') {
      stage.innerHTML = '<section class="panel"><div class="alert bad">' + (gaveUp ? 'This sentence is too long to search. Try a shorter one.' : 'This sentence is not in the language of the grammar, so there is no derivation.') + '</div></section>';
      wb.controls({ k: 0, n: 0, count: '' });
      wb.reason.say(-1, 'Pick a sentence that the grammar can make.');
      return;
    }
    if (stepping) {
      const steps = B.stepsFor(root, order);
      view = createDerive(stage, { B, target, root, steps, order, say: wb.reason.say, ask: wb.reason.ask, predict: mode === 'predict' });
      stepper.show(0);
    } else if (mode === 'practice') {
      view = createDerivePractice(stage, {
        B, target, order,
        onOrder: o => { order = o; mount(); },
        onDone: a => {
          if (a === 'watch') { wb.setMode('watch'); return; }
          const p = wb.preset;
          const list = p ? p.strings : [target.join(' ')];
          wb.useInput(list[(list.indexOf(target.join(' ')) + 1) % list.length], false);
        },
      });
    } else {
      view = createAmbiguity(stage, { B, target, root, presetId: wb.preset ? wb.preset.id : null, openPreset: id => wb.loadPreset(id) });
    }
  }

  wb.start();
  return {
    open(text, input) { wb.useText(text, input); },
    destroy() { stepper.cancel(); if (view) view.destroy(); wb.destroy(); },
  };
}
