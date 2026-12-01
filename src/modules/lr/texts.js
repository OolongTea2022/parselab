import { esc } from '../../ui/anim.js';
import { ruleText, showSymbol } from '../../core/grammar.js';
import { cellLabel } from '../../core/lr.js';

// Sentences for each part of a step. Each view uses its own words
// (table / drawer wall / map), but the reasoning is the same.
const WORDS = {
  blocks: { stack: 'stack', table: 'the table', cell: 'cell' },
  tower: { stack: 'tower', table: 'the drawer wall', cell: 'drawer' },
  map: { stack: 'path', table: 'the table', cell: 'cell' },
};

const g = x => '<b class="g">' + esc(x) + '</b>';
const s = x => '<b class="s">' + esc(x) + '</b>';
const r = x => '<b class="r">' + esc(x) + '</b>';

export function makeTexts(G, T, view) {
  const w = WORDS[view] || WORDS.blocks;
  const rhs = p => (G.prods[p].rhs.length ? G.prods[p].rhs.join(' ') : 'ε');
  const lhs = p => showSymbol(G, G.prods[p].lhs);
  const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

  return {
    look(st) {
      if (view === 'map') return 'You are at state ' + g(st.state) + ' (the top of the stack). The next token is ' + s(st.tok) + '.';
      return 'The top state is ' + g(st.state) + '. The next token' + (view === 'tower' ? ' on the belt' : '') + ' is ' + s(st.tok) + '.';
    },
    findAsk(st) {
      return 'Find row ' + g(st.state) + ' and column ' + s(st.tok) + ' in ' + w.table + '.';
    },
    findSays(st, color) {
      const what = st.kind === 'error' ? 'nothing' : st.kind === 'conflict' ? cellLabel(st.cell) : st.label;
      return 'Row ' + st.state + ', column ' + esc(st.tok) + ': the ' + w.cell + ' says <b style="color:' + color + '">' + esc(what) + '</b>.';
    },
    decideShift(st) {
      if (view === 'map') return 'The table agrees: ' + s(st.label) + '. <b>Shift</b> means: take the ' + s(st.tok) + '-road to state ' + g(st.to) + '.';
      return s(st.label) + ' means <b>shift</b>: move ' + s(st.tok) + ' onto the ' + w.stack + ', then push state ' + g(st.to) + '.';
    },
    doShift(st) {
      if (view === 'map') return 'Walk the ' + s(st.tok) + '-road. The token joins your path.';
      if (view === 'tower') return 'Shift: ' + s(st.tok) + ' jumps onto the tower. State ' + g(st.to) + ' goes on top.';
      return 'Shift: ' + s(st.tok) + ' moves onto the stack, and state ' + g(st.to) + ' goes on top.';
    },
    decideReduce(st) {
      return r(st.label) + ' means <b>reduce</b> by rule ' + st.prod + ': <b>' + esc(ruleText(G, st.prod)) + '</b>.';
    },
    matchAsk(st) {
      if (st.k === 0) return 'The right side is empty (ε). Nothing needs to match, so nothing is popped.';
      return 'Does the top of the ' + w.stack + ' match the right side ' + r(rhs(st.prod)) + '?';
    },
    matchYes(st) {
      if (view === 'map') return 'The last ' + plural(st.k, 'step') + ' of your path spell ' + r(rhs(st.prod)) + '. That is the <b class="r">handle</b>.';
      return 'Yes. ' + r(rhs(st.prod)) + ' is on top of the ' + w.stack + '. This is the <b class="r">handle</b>.';
    },
    pop(st) {
      if (st.k === 0) return 'Nothing to pop: the handle is empty.';
      if (view === 'map') return '<b>Pop</b> = walk back ' + plural(st.k, 'step') + ' on your path.';
      if (view === 'tower') return 'Pop the handle: ' + plural(st.k, 'block') + ' lift off and fuse into one ' + r(lhs(st.prod)) + '.';
      return 'Pop the handle: ' + plural(st.k, 'symbol') + ' and ' + plural(st.k, 'state') + ' leave the stack.';
    },
    gotoAsk(st) {
      if (view === 'map') return 'Back at state ' + g(st.exposed) + '. Now take the ' + g(lhs(st.prod)) + '-road: ' + g('GOTO[' + st.exposed + ', ' + lhs(st.prod) + ']') + '.';
      return 'Now state ' + g(st.exposed) + ' is on top. Look up ' + g('GOTO[' + st.exposed + ', ' + lhs(st.prod) + ']') + '.';
    },
    push(st) {
      return g('GOTO[' + st.exposed + ', ' + lhs(st.prod) + '] = ' + st.goto) + '. Push ' + r(lhs(st.prod)) + ' with state ' + g(st.goto) +
        '. In the tree, ' + esc(lhs(st.prod)) + ' becomes the parent of the handle.';
    },
    decideAccept() { return '<b class="ok">accept</b> means the whole input has become the start symbol ' + g(G.start) + '.'; },
    doneAccept() { return '<b class="ok">Done.</b> The string is in the language.'; },
    decideError() { return 'The ' + w.cell + ' is <b class="e">empty</b>. No move fits this state and token.'; },
    doneError() { return '<b class="e">Syntax error.</b> The parser stops. The string is not in the language.'; },
    decideConflict(st) { return 'This ' + w.cell + ' holds two moves: <b class="e">' + esc(cellLabel(st.cell)) + '</b>. The parser can\'t choose one.'; },
    doneConflict() { return '<b class="e">Conflict.</b> The grammar is not SLR. This happens when a grammar is ambiguous: one string can have two parse trees.'; },
    rest(sim, k) {
      if (k === 0) return 'Press <b>Next step</b>. Watch how the parser thinks: it <b>looks</b>, <b>finds</b>, <b>decides</b>, then <b>does</b>.';
      const st = sim.steps[k - 1];
      if (st.kind === 'shift') return 'Step ' + k + ': ' + s(st.label) + '. Shifted ' + s(st.tok) + ' and pushed state ' + st.to + '.';
      if (st.kind === 'reduce') return 'Step ' + k + ': ' + r(st.label) + '. Reduced ' + r(rhs(st.prod)) + ' to ' + r(lhs(st.prod)) + ', then ' + g('GOTO[' + st.exposed + ', ' + lhs(st.prod) + '] = ' + st.goto) + '.';
      if (st.kind === 'accept') return '<b class="ok">Accepted.</b> The whole input became the start symbol ' + esc(G.start) + '.';
      if (st.kind === 'conflict') return '<b class="e">Conflict</b> at row ' + st.state + ', column ' + esc(st.tok) + '. The grammar is not SLR.';
      return '<b class="e">Syntax error.</b> Row ' + st.state + ', column ' + esc(st.tok) + ' is empty, so no move fits.';
    },
  };
}
