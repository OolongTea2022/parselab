import './rd.css';
import { parseEBNF, lexInput, execute } from '../../core/rd.js';
import { createWorkbench } from '../../ui/workbench.js';
import { createStepper } from '../../ui/stepper.js';
import { PRESETS } from './presets.js';
import { createTrace } from './trace.js';
import { createCheck } from './check.js';
import { createRDPractice } from './practice.js';

export function mountRD(page) {
  let g, run = null, view = null;
  const wb = createWorkbench(page, {
    key: 'rd',
    title: 'Recursive Descent',
    lede: 'A recursive-descent parser has one function per nonterminal. Watch the code run line by line, with its call stack and tree, guess each choice yourself, write the output like on the exam, and check whether a grammar works for this kind of parser.',
    presets: PRESETS,
    modes: [
      { id: 'watch', label: 'Watch', tip: 'Run the parser one line at a time' },
      { id: 'predict', label: 'Predict', tip: 'Guess every choice and loop test' },
      { id: 'practice', label: 'Practice', tip: 'Write the output and the FIRST sets yourself, like on the exam' },
      { id: 'check', label: 'Grammar check', tip: 'Left recursion and the pairwise disjointness test' },
    ],
    phases: [],
    inputPlaceholder: 'like ( sum + 47 ) / total',
    editHelp: 'EBNF, one nonterminal per line. <code>{ }</code> means repeat, <code>[ ]</code> means optional, <code>( | )</code> groups choices. Put quotes around a bracket you mean as a token, like <code>\'(\'</code>. Words become <code>id</code>, numbers become <code>int</code>.',
    hooks: {
      grammar(text) {
        const r = parseEBNF(text);
        if (r.error) return { error: r.error };
        g = r;
        return {};
      },
      input(str) {
        const r = lexInput(g, str);
        if (r.error) return { error: r.error };
        run = execute(g, r.tokens);
        mount();
        return {};
      },
      sample: () => wb.input || null,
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

  function mount() {
    stepper.cancel();
    if (view) { view.destroy(); view = null; }
    const mode = wb.mode;
    const stepping = mode === 'watch' || mode === 'predict';
    wb.showControls(stepping);
    wb.showReason(stepping);
    if (stepping) {
      view = createTrace(wb.stage, { g, run, say: wb.reason.say, ask: wb.reason.ask, predict: mode === 'predict' });
      stepper.show(0);
    } else if (mode === 'practice') {
      view = createRDPractice(wb.stage, {
        g, run,
        onWatch: () => wb.setMode('watch'),
        onNext: () => {
          const p = wb.preset;
          const list = p ? p.strings : [wb.input];
          wb.useInput(list[(list.indexOf(wb.input) + 1) % list.length], false);
        },
      });
    } else {
      view = createCheck(wb.stage, {
        g,
        useFix: text => {
          if (text) wb.useText(text, wb.input);
          else wb.setMode('watch');
        },
      });
    }
  }

  wb.start();
  return {
    open(text, input) { wb.useText(text, input); },
    destroy() { stepper.cancel(); if (view) view.destroy(); wb.destroy(); },
  };
}
