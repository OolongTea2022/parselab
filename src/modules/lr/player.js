import { wait, stopAll, esc } from '../../ui/anim.js';
import { cellLabel, actLabel } from '../../core/lr.js';
import { showSymbol } from '../../core/grammar.js';

const CANCEL = Symbol('cancel');
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Runs one LR step at a time on any view. A step is played in parts:
// look -> find -> decide -> do. In Predict mode the player stops to ask questions.
export function createPlayer({ reason, controls, onState }) {
  let ctx = null;      // { G, T, sim, texts }
  let view = null;
  let k = 0, run = 0, busy = false, playing = false, predict = false;

  const steps = () => ctx.sim.steps;

  function render(at) {
    k = Math.max(0, Math.min(at, steps().length));
    view.render(k);
    reason.hideQuiz();
    reason.say(-1, ctx.texts.rest(ctx.sim, k));
    controls.update({ k, n: steps().length, playing, predict });
    onState && onState(k);
  }

  function cancel() {
    run++;
    busy = false;
    stopAll();
    reason.hideQuiz();
  }

  async function step() {
    // Next during a step: finish it at once (not in Predict mode, where a question may be waiting).
    if (busy) { if (!playing && !predict) { cancel(); render(k + 1); } return; }
    if (!view || k >= steps().length) return;
    busy = true;
    const my = ++run;
    const guard = async p => { const v = await p; if (my !== run) throw CANCEL; return v; };
    const st = steps()[k];
    const t = ctx.texts;
    try {
      await guard(view.prepare ? view.prepare(st) : null);
      reason.say(0, t.look(st));
      await guard(view.look(st));
      if (predict && st.kind !== 'conflict') {
        reason.say(1, 'Your turn. Look at row <b class="g">' + st.state + '</b> and column <b class="s">' + esc(st.tok) + '</b>.');
        await guard(askAction(st));
      }
      reason.say(1, t.findAsk(st));
      await guard(view.find(st));
      if (st.kind === 'shift') {
        reason.say(2, t.decideShift(st));
        await guard(view.decide(st));
        reason.say(3, t.doShift(st));
        await guard(view.shift(st));
      } else if (st.kind === 'reduce') {
        reason.say(2, t.decideReduce(st));
        await guard(view.decide(st));
        reason.say(3, t.pop(st));
        await guard(view.pop(st));
        if (predict) await guard(askGoto(st));
        reason.say(3, t.gotoAsk(st));
        await guard(view.gotoFind(st));
        reason.say(3, t.push(st));
        await guard(view.push(st));
      } else {
        const done = { accept: [t.decideAccept, t.doneAccept], error: [t.decideError, t.doneError], conflict: [t.decideConflict, t.doneConflict] }[st.kind];
        reason.say(2, done[0](st));
        await guard(view.decide(st));
        reason.say(3, done[1](st));
        await guard(view.finish(st));
      }
      await guard(wait(0.3));
    } catch (e) {
      if (e === CANCEL) return;
      busy = false;
      throw e;
    }
    busy = false;
    render(k + 1);
  }

  // ---------- Predict-mode questions ----------
  function askAction(st) {
    const T = ctx.T;
    const correct = st.kind === 'error' ? 'error' : st.label;
    const pool = new Set([correct, 'error']);
    for (const c of T.termCols) { const cell = T.action[st.state][c]; if (cell && cell.length === 1) pool.add(actLabel(cell[0])); }
    T.states.forEach((_, r) => { const cell = T.action[r][st.tok]; if (cell && cell.length === 1) pool.add(actLabel(cell[0])); });
    const options = shuffle([correct, ...shuffle([...pool].filter(x => x !== correct)).slice(0, 3)]);
    return reason.ask({
      prompt: 'Top state <b class="g">' + st.state + '</b>, next token <b class="s">' + esc(st.tok) + '</b>. What does the parser do?',
      options,
      correct,
      whyWrong: pick => {
        const row = T.action[st.state];
        if (pick === 'error') return 'ACTION[' + st.state + ', ' + esc(st.tok) + '] is not empty, so this is not an error.';
        if (correct === 'error') return 'ACTION[' + st.state + ', ' + esc(st.tok) + '] is empty. An empty cell means error.';
        const col = T.termCols.find(c => c !== st.tok && cellLabel(row[c]) === pick);
        if (col) return esc(pick) + ' is in column <b>' + esc(col) + '</b>. The next token is <b>' + esc(st.tok) + '</b>.';
        const r = T.states.findIndex((_, i) => i !== st.state && cellLabel(T.action[i][st.tok]) === pick);
        if (r >= 0) return esc(pick) + ' is in row <b>' + r + '</b>. Always use the state on top of the stack: <b>' + st.state + '</b>.';
        return 'Row ' + st.state + ', column ' + esc(st.tok) + ' says ' + esc(correct) + '.';
      },
    });
  }

  function askGoto(st) {
    const T = ctx.T, G = ctx.G;
    const A = G.prods[st.prod].lhs;
    const correct = String(st.goto);
    const pool = new Set([correct, String(st.exposed), String(st.state)]);
    T.states.forEach((_, r) => { const g = T.goto[r][A]; if (g !== undefined) pool.add(String(g)); });
    for (let x = 0; pool.size < 4 && x < T.states.length; x++) pool.add(String(x));
    const options = shuffle([correct, ...shuffle([...pool].filter(x => x !== correct)).slice(0, 3)]);
    return reason.ask({
      prompt: 'The handle is gone and state <b class="g">' + st.exposed + '</b> is on top. Which state goes on top of <b class="r">' + esc(showSymbol(G, A)) + '</b>?',
      options,
      correct,
      whyWrong: pick => {
        if (pick === String(st.state)) return 'State ' + st.state + ' was popped with the handle. Use the state that is on top now: <b>' + st.exposed + '</b>.';
        if (pick === String(st.exposed)) return 'State ' + st.exposed + ' tells you which row to read. The answer is in <b>GOTO[' + st.exposed + ', ' + esc(showSymbol(G, A)) + ']</b>.';
        return 'Look up GOTO[' + st.exposed + ', ' + esc(showSymbol(G, A)) + '] in the GOTO part of the table.';
      },
    });
  }

  async function playAll() {
    if (playing) { playing = false; cancel(); render(k); return; }
    playing = true;
    controls.update({ k, n: steps().length, playing, predict });
    while (playing && k < steps().length) {
      const before = k;
      await step();
      if (k === before) break;
      if (playing) await wait(0.5);
    }
    playing = false;
    controls.update({ k, n: steps().length, playing, predict });
  }

  return {
    // Use a new grammar/input or a new view. Keeps the step number when possible.
    load(newCtx, newView, keepStep) {
      cancel();
      playing = false;
      ctx = newCtx;
      view = newView;
      render(keepStep ? k : 0);
    },
    setPredict(on) { predict = on; reason.resetScore(); if (!view) return; cancel(); playing = false; render(on ? 0 : k); },
    next: () => step(),
    back: () => { cancel(); playing = false; render(k - 1); },
    reset: () => { cancel(); playing = false; render(0); },
    jump: i => { cancel(); playing = false; render(i); },
    playAll,
    cancel,
    get step() { return k; },
    get busy() { return busy; },
  };
}
