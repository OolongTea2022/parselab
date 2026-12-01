// Checking one row of an exam-style LR trace (stack | input | action) and explaining mistakes.
import { esc } from './util.js';
import { stackTokens, stepLabel, cellLabel } from './lr.js';
import { ruleText, showSymbol } from './grammar.js';

export function normAction(s) {
  s = (s || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return '';
  if (/^(acc|accept|accepted)$/.test(s)) return 'accept';
  if (/^(err|error|reject|rejected)$/.test(s)) return 'error';
  let m = s.match(/^(s|shift)(\d+)$/);
  if (m) return 'S' + m[2];
  m = s.match(/^(r|reduce)(\d+)$/);
  if (m) return 'R' + m[2];
  return '?' + s;
}

// "0a2b3" or "0 a 2 b 3" → ['0','a','2','b','3']
export function parseStack(G, str) {
  const syms = [...G.terms, ...G.nts].sort((a, b) => b.length - a.length);
  const out = [];
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    if (/[\s,]/.test(ch)) { i++; continue; }
    if (/\d/.test(ch)) { let j = i; while (j < str.length && /\d/.test(str[j])) j++; out.push(str.slice(i, j)); i = j; continue; }
    const m = syms.find(x => str.startsWith(x, i));
    if (m) { out.push(m); i += m.length; continue; }
    return { error: 'I can\'t read "' + ch + '" in the stack.' };
  }
  return { tokens: out };
}

export function parseInput(G, str) {
  const terms = [...G.terms, '$'].sort((a, b) => b.length - a.length);
  const out = [];
  let i = 0;
  while (i < str.length) {
    if (/\s/.test(str[i])) { i++; continue; }
    const m = terms.find(t => str.startsWith(t, i));
    if (!m) return { error: '"' + str[i] + '" is not a token here.' };
    out.push(m);
    i += m.length;
  }
  if (out[out.length - 1] !== '$') out.push('$');
  return { tokens: out };
}

// Check row i. answer = { stack, input, action } as typed. Row 0's stack and input are given.
export function checkRow(G, T, sim, i, answer) {
  const s = sim.steps[i], prev = sim.steps[i - 1];
  const res = { stack: true, input: true, action: true, msgs: [] };
  if (i > 0) {
    const exp = stackTokens(s.before.stack);
    const got = parseStack(G, answer.stack || '');
    if (got.error || got.tokens.join(' ') !== exp.join(' ')) { res.stack = false; res.msgs.push(got.error || diagnoseStack(G, got.tokens, exp, prev)); }
    const expI = sim.input.slice(s.before.pos);
    const gotI = parseInput(G, answer.input || '');
    if (gotI.error || gotI.tokens.join(' ') !== expI.join(' ')) { res.input = false; res.msgs.push(gotI.error || diagnoseInput(sim, gotI.tokens, expI, prev)); }
  }
  const gotA = normAction(answer.action);
  if (gotA !== stepLabel(s)) { res.action = false; res.msgs.push(diagnoseAction(T, gotA, s)); }
  res.ok = res.stack && res.input && res.action;
  return res;
}

function diagnoseStack(G, got, exp, prev) {
  if (!got.length) return 'The stack is empty. Write the whole stack, starting with 0.';
  if (got[0] !== '0') return 'The stack always starts with state 0 at the bottom.';
  const before = stackTokens(prev.before.stack);
  if (got.join(' ') === before.join(' ')) return 'The stack did not change. The row above says <b>' + prev.label + '</b>, so the stack must change.';
  if (prev.kind === 'shift') {
    if (got.join(' ') === exp.slice(0, -1).join(' ')) return 'You pushed <code>' + esc(prev.tok) + '</code> but forgot the state. <b>' + prev.label + '</b> means push state ' + prev.to + ' too.';
    if (got.slice(0, -1).join(' ') === exp.slice(0, -1).join(' ')) return 'The last state is wrong. <b>' + prev.label + '</b> means the new state is ' + prev.to + '.';
    return 'Shift adds two things to the top: the token <code>' + esc(prev.tok) + '</code>, then state ' + prev.to + '. Nothing is removed.';
  }
  if (prev.kind === 'reduce') {
    const A = esc(showSymbol(G, G.prods[prev.prod].lhs));
    if (got.join(' ') === exp.slice(0, -1).join(' ')) return 'You pushed ' + A + ' but forgot its state. After popping, state ' + prev.exposed + ' is on top, so look up <b>GOTO[' + prev.exposed + ', ' + A + ']</b>.';
    if (got.slice(0, -1).join(' ') === exp.slice(0, -1).join(' ')) {
      if (got[got.length - 1] === String(prev.exposed)) return 'State ' + prev.exposed + ' is the GOTO row, not the answer. Look up <b>GOTO[' + prev.exposed + ', ' + A + ']</b>.';
      return 'The state after ' + A + ' is wrong. After popping, state ' + prev.exposed + ' is on top. Use <b>GOTO[' + prev.exposed + ', ' + A + ']</b>.';
    }
    const k = prev.k, sy = k === 1 ? '' : 's';
    return '<b>' + prev.label + '</b> uses rule ' + prev.prod + ': <code>' + esc(ruleText(G, prev.prod)) + '</code>. The right side has ' + k + ' symbol' + sy + ', so pop ' + k + ' symbol' + sy + ' and ' + k + ' state' + sy + ' (' + 2 * k + ' items), then push ' + A + ' and its GOTO state.';
  }
  return 'Compare with the row above and apply its action.';
}

function diagnoseInput(sim, got, exp, prev) {
  const before = sim.input.slice(prev.before.pos);
  if (prev.kind === 'reduce' && got.length < exp.length) return 'A reduce does not read input. The input stays the same as the row above.';
  if (prev.kind === 'shift' && got.join(' ') === before.join(' ')) return 'A shift uses up one token. Remove <code>' + esc(prev.tok) + '</code> from the front.';
  return 'The input should be what is left after the row above: <b>' + (prev.kind === 'shift' ? 'one token fewer' : 'the same as before') + '</b>.';
}

function diagnoseAction(T, got, s) {
  const exp = stepLabel(s), row = T.action[s.state], tok = esc(s.tok);
  if (!got) return 'The action is empty. Look up ACTION[top state, next token].';
  if (got.startsWith('?')) return 'I can\'t read that action. Write it like <code>S3</code>, <code>R2</code>, <code>accept</code>, or <code>error</code>.';
  if (exp === 'error') return 'Check ACTION[' + s.state + ', ' + tok + ']. It is <b>blank</b>, and a blank cell means error.';
  if (got === 'error') return 'ACTION[' + s.state + ', ' + tok + '] is not blank, so this is not an error yet.';
  const sameRow = T.termCols.find(t => t !== s.tok && cellLabel(row[t]) === got);
  if (sameRow) return 'You read column <b>' + esc(sameRow) + '</b>. The next token is <b>' + tok + '</b>.';
  const sameCol = T.states.findIndex((_, r) => r !== s.state && cellLabel(T.action[r][s.tok]) === got);
  if (sameCol >= 0) return 'You read row <b>' + sameCol + '</b>. Use the state on top of the stack: <b>' + s.state + '</b>.';
  if (got[0] !== exp[0] && exp !== 'accept') return 'Check if the cell says shift (S) or reduce (R).';
  return 'Look again at row ' + s.state + ', column ' + tok + '.';
}

// Hints for row i, from small to big.
export function rowHints(G, sim, i) {
  const s = sim.steps[i], prev = sim.steps[i - 1], out = [];
  if (prev) {
    if (prev.kind === 'shift') out.push('Stack: the row above was <b>' + prev.label + '</b>. Push <code>' + esc(prev.tok) + '</code> and then ' + prev.to + '. Input: drop the first token.');
    else if (prev.kind === 'reduce') out.push('Stack: the row above was <b>' + prev.label + '</b> (<code>' + esc(ruleText(G, prev.prod)) + '</code>). Pop ' + 2 * prev.k + ' items, then look up GOTO[exposed state, ' + esc(showSymbol(G, G.prods[prev.prod].lhs)) + ']. Input: no change.');
  }
  out.push('Action: look at row <b>' + s.state + '</b> (top state), column <b>' + esc(s.tok) + '</b> (next token).');
  return out;
}
