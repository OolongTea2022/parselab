import { parseGrammar, tokenize } from '../../core/grammar.js';
import { buildLR, simulate, randomString, randomSentence } from '../../core/lr.js';
import { PRESETS } from './presets.js';
import { makeTexts } from './texts.js';
import { createPlayer } from './player.js';
import { createWorkbench } from '../../ui/workbench.js';
import { esc } from '../../ui/anim.js';

const VIEWS = [
  { id: 'blocks', name: 'Blocks', tip: 'Tiles and a table, like the exam', load: () => import('./views/blocks.js') },
  { id: 'tower', name: 'Tower', tip: 'A 3D tower, a conveyor belt and a wall of drawers', load: () => import('./views/tower.js') },
  { id: 'map', name: 'Map', tip: 'Walk the map of parser states', load: () => import('./views/map.js') },
];

export function mountLR(page) {
  let G, T, tokens = [], viewObj = null, practice = null, loading = 0;
  const wb = createWorkbench(page, {
    key: 'lr',
    title: 'LR Parsing',
    lede: 'An LR parser reads tokens left to right and builds the tree from the bottom up. Watch how it thinks at every step, guess the next step yourself, then fill in a trace the way the exam asks.',
    views: VIEWS,
    presets: PRESETS,
    modes: [
      { id: 'watch', label: 'Watch', tip: 'See every step, with the reason for it' },
      { id: 'predict', label: 'Predict', tip: 'Guess each move before the parser makes it' },
      { id: 'practice', label: 'Practice', tip: 'Fill in the trace table, like on the exam' },
    ],
    editHelp: 'One rule per line. Use <code>-&gt;</code> and <code>|</code>, with spaces between symbols. The first rule\'s left side is the start symbol.',
    buildLabel: 'Build table',
    hooks: {
      grammar(text, p) {
        const g = parseGrammar(text);
        if (g.error) return { error: g.error };
        G = g;
        T = buildLR(G, p ? p.cols : null);
        let warn = G.warnings.length ? '<div class="alert warn">' + G.warnings.map(esc).join('<br>') + '</div>' : '';
        if (T.conflicts.length) {
          const c = T.conflicts[0];
          warn += '<div class="alert bad"><b>Not SLR:</b> row ' + c.state + ', column ' + esc(c.tok) + ' has two moves. Inputs that reach that cell stop at the conflict.</div>';
        }
        return { warn };
      },
      input(str) {
        const r = tokenize(G, str);
        if (r.error) return { error: r.error };
        tokens = r.tokens;
        mount(false);
        return {};
      },
      sample: () => (randomSentence(G, T, 7) || [G.terms[0]]).join(' '),
      random() {
        const s = randomString(G, T);
        return s ? { s: s.join(' ') } : { error: 'This grammar has a conflict, so random strings are turned off.' };
      },
      mode(m) {
        if (m === 'practice') { mount(false); return; }
        if (practice) { mount(false); }
        player.setPredict(m === 'predict');
      },
      view() { mount(true); },
      next: () => player.next(),
      back: () => player.back(),
      reset: () => player.reset(),
      play: () => player.playAll(),
    },
  });
  const player = createPlayer({
    reason: wb.reason,
    controls: { update: info => wb.controls({ ...info, noPlay: info.predict }) },
  });

  function clearStage() {
    player.cancel();
    if (viewObj) { viewObj.destroy(); viewObj = null; }
    if (practice) { practice.destroy(); practice = null; }
    wb.stage.innerHTML = '';
  }

  // Show the current grammar and input: the practice sheet, or the chosen view.
  async function mount(keepStep) {
    const my = ++loading;
    const sim = simulate(G, T, tokens);
    const isPractice = wb.mode === 'practice';
    wb.showControls(!isPractice);
    wb.showReason(!isPractice);
    if (isPractice) {
      const mod = await import('./practice.js');
      if (my !== loading) return;
      clearStage();
      practice = mod.createPractice(wb.stage, {
        G, T, sim,
        newString: () => { const r = wb.$('#srand'); if (r) r.click(); },
        watch: () => wb.setMode('watch'),
      });
      return;
    }
    const v = VIEWS.find(x => x.id === wb.view);
    const mod = await v.load();
    if (my !== loading) return;
    if (practice) { practice.destroy(); practice = null; }
    player.cancel();
    if (viewObj) viewObj.destroy();
    wb.stage.innerHTML = '';
    wb.stage.dataset.view = v.id;
    const ctx = { G, T, sim, texts: makeTexts(G, T, v.id), say: wb.reason.say };
    const obj = await mod.createView(wb.stage, ctx);
    if (my !== loading) { obj.destroy(); return; }
    viewObj = obj;
    player.load(ctx, viewObj, keepStep);
  }

  player.setPredict(wb.mode === 'predict');
  wb.start();
  return {
    // Open a grammar from another topic.
    open(text, input) { wb.useText(text, input); },
    destroy() { loading++; clearStage(); wb.destroy(); },
  };
}
