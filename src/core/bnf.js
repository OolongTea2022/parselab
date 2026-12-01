// Derivations for a BNF grammar: search, parse trees, step checks and ambiguity.
// G comes from parseGrammar() in grammar.js (rule 0 is the added start rule, so real rules start at 1).
import { esc } from './util.js';

export function createBNF(G) {
  const isNT = s => G.nts.includes(s);
  const rulesOf = A => G.prods.map((p, i) => i).filter(i => i > 0 && G.prods[i].lhs === A);
  const rhsText = pi => (G.prods[pi].rhs.length ? G.prods[pi].rhs.join(' ') : 'ε');
  const ruleText = pi => G.prods[pi].lhs + ' → ' + rhsText(pi);
  const ruleHTML = pi => esc(ruleText(pi));
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const replaceAt = (form, i, pi) => form.slice(0, i).concat(G.prods[pi].rhs, form.slice(i + 1));

  // The fewest tokens each nonterminal can make.
  const minLen = (() => {
    const len = {};
    G.nts.forEach(A => { len[A] = 1e9; });
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of G.prods.slice(1)) {
        const s = p.rhs.reduce((a, x) => a + (isNT(x) ? len[x] : 1), 0);
        if (s < len[p.lhs]) { len[p.lhs] = s; changed = true; }
      }
    }
    return len;
  })();
  const minOf = form => form.reduce((a, s) => a + (isNT(s) ? minLen[s] : 1), 0);

  // Find up to `max` leftmost derivations from `form` to `target`. Each one is a list of rule numbers.
  function search(form, target, max) {
    const n = target.length, limit = 4 * n + 12, found = [];
    let budget = 150000;
    const fits = f => {
      let i = 0;
      while (i < f.length && !isNT(f[i])) { if (i >= n || f[i] !== target[i]) return false; i++; }
      if (i === f.length) return f.length === n;
      let j = f.length - 1, k = n - 1;
      while (j >= 0 && !isNT(f[j])) { if (k < 0 || f[j] !== target[k]) return false; j--; k--; }
      return minOf(f) <= n;
    };
    const dfs = (f, ch) => {
      if (found.length >= max || --budget < 0 || !fits(f)) return;
      const i = f.findIndex(isNT);
      if (i < 0) { found.push(ch.slice()); return; }
      if (ch.length > limit) return;
      for (const pi of rulesOf(f[i])) {
        ch.push(pi);
        dfs(replaceAt(f, i, pi), ch);
        ch.pop();
        if (found.length >= max) return;
      }
    };
    dfs(form, []);
    return { found, gaveUp: budget < 0 };
  }
  const canReach = (form, target) => search(form, target, 1).found.length > 0;

  // ---------- trees: {id, sym, kids: null | [], rule, eps} ----------
  let nextId = 0;
  const node = sym => ({ id: nextId++, sym, kids: null });
  function expand(n, pi) {
    n.rule = pi;
    const r = G.prods[pi].rhs;
    n.kids = r.length ? r.map(node) : [Object.assign(node('ε'), { eps: true, kids: [] })];
  }
  function frontier(root) {
    const out = [];
    const walk = n => { if (n.eps) return; if (!n.kids) out.push(n); else n.kids.forEach(walk); };
    walk(root);
    return out;
  }
  function treeFromChoices(choices) {
    const root = node(G.start);
    for (const pi of choices) expand(frontier(root).find(x => isNT(x.sym) && !x.kids), pi);
    return root;
  }
  // Replay a finished tree as expansion steps, leftmost or rightmost first.
  function stepsFor(root, order) {
    const steps = [], done = new Set();
    const front = () => {
      const out = [];
      const walk = n => { if (n.eps) return; if (!n.kids || !done.has(n.id)) out.push(n); else n.kids.forEach(walk); };
      walk(root);
      return out;
    };
    for (let g = 0; g < 500; g++) {
      const f = front();
      const open = f.filter(x => isNT(x.sym));
      if (!open.length) break;
      const n = order === 'right' ? open[open.length - 1] : open[0];
      steps.push({ node: n, rule: n.rule, before: f.slice(), at: f.indexOf(n) });
      done.add(n.id);
    }
    return steps;
  }

  // ---------- checking a student's line ----------
  // Why can't this sentential form reach the target?
  function whyStuck(form, t) {
    let i = 0;
    while (i < form.length && !isNT(form[i])) {
      if (i >= t.length) return 'Then the line is longer than the sentence.';
      if (form[i] !== t[i]) return 'Then the line would have <code>' + esc(form[i]) + '</code> at position ' + (i + 1) + ', but the sentence has <code>' + esc(t[i]) + '</code> there.';
      i++;
    }
    const min = minOf(form);
    if (min > t.length) return 'Then the line would make at least ' + min + ' tokens, but the sentence has only ' + t.length + '.';
    let j = form.length - 1, k = t.length - 1;
    while (j >= 0 && !isNT(form[j])) {
      if (form[j] !== t[k]) return 'Then the line would end with <code>' + esc(form[j]) + '</code>, but the sentence ends with <code>' + esc(t[k]) + '</code>.';
      j--; k--;
    }
    return 'From that line there is no way to get <code>' + esc(t.join(' ')) + '</code>.';
  }
  // Which nonterminal a leftmost or rightmost step must replace.
  const pickIndex = (form, order) => {
    if (order !== 'right') return form.findIndex(isNT);
    let j = -1;
    form.forEach((s, k) => { if (isNT(s)) j = k; });
    return j;
  };
  // Is `next` one correct leftmost (or rightmost) step from `prev` toward `target`?
  function checkStep(prev, next, target, order = 'left') {
    const i = pickIndex(prev, order);
    const word = order === 'right' ? 'rightmost' : 'leftmost';
    const matches = [];
    prev.forEach((s, j) => { if (isNT(s)) for (const pi of rulesOf(s)) if (same(replaceAt(prev, j, pi), next)) matches.push({ j, pi }); });
    const good = matches.find(m => m.j === i);
    if (good) {
      if (canReach(next, target)) return { ok: true, pi: good.pi };
      return { msg: 'That is a legal use of rule ' + good.pi + ', but from this line you can\'t reach the sentence. ' + whyStuck(next, target) };
    }
    if (matches.length) {
      const same2 = prev[matches[0].j] === prev[i];
      return { wrongSpot: matches[0].j, msg: 'You replaced the ' + (same2 ? 'wrong copy of ' : '') + '<b>' + esc(prev[matches[0].j]) + '</b>' + (same2 ? '' : ', but the ' + word + ' nonterminal is <b>' + esc(prev[i]) + '</b>') + '. In a ' + word + ' derivation, always replace the ' + word + ' nonterminal' + (order === 'right' ? ' (the last one in the line)' : ' (the first one in the line)') + '.' };
    }
    if (same(prev, next)) return { msg: 'This line is the same as the one above. Replace one nonterminal.' };
    let a = 0;
    while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
    let b = 0;
    while (b < prev.length - a && b < next.length - a && prev[prev.length - 1 - b] === next[next.length - 1 - b]) b++;
    const changed = prev.slice(a, prev.length - b), put = next.slice(a, next.length - b);
    const ntc = changed.filter(isNT);
    if (ntc.length >= 2) return { msg: 'You changed more than one nonterminal on this line. Change only one per step, so each line uses exactly one rule.' };
    if (ntc.length === 0) return { msg: 'Terminals never change once they appear. Keep ' + changed.map(x => '<code>' + esc(x) + '</code>').join(' ') + ' as it is and replace a nonterminal.' };
    if (changed.length === 1) {
      const A = changed[0];
      return { msg: esc(A) + ' has no rule that gives <code>' + (put.length ? esc(put.join(' ')) : 'nothing') + '</code>. Its rules are: ' + rulesOf(A).map(pi => '<code>' + ruleHTML(pi) + '</code>').join(', ') + '.' };
    }
    return { msg: 'This line doesn\'t come from the line above by one rule. Change one nonterminal and keep the rest the same.' };
  }
  // Is `next` one rightmost step from `prev`?
  function isRightmostStep(prev, next) {
    let j = -1;
    prev.forEach((s, k) => { if (isNT(s)) j = k; });
    return j >= 0 && rulesOf(prev[j]).some(pi => same(replaceAt(prev, j, pi), next));
  }
  // The first rule for the leftmost (or rightmost) nonterminal that still reaches the target.
  function nextGood(prev, target, order = 'left') {
    const i = pickIndex(prev, order);
    if (i < 0) return null;
    for (const pi of rulesOf(prev[i])) {
      const f = replaceAt(prev, i, pi);
      if (canReach(f, target)) return { pi, f, i };
    }
    return null;
  }
  // Read a line of symbols. With nonterminals allowed, "<expr>" style names work too.
  function tokenize(str, withNT) {
    const syms = [...G.terms, ...(withNT ? G.nts : [])].sort((a, b) => b.length - a.length);
    const out = [];
    let i = 0;
    str = str.replace(/^\s*=>/, '');
    while (i < str.length) {
      if (/\s/.test(str[i])) { i++; continue; }
      const m = syms.find(t => str.startsWith(t, i));
      if (!m) return { error: '"' + str.slice(i).split(/\s/)[0] + '" is not a symbol of this grammar.' };
      out.push(m);
      i += m.length;
    }
    return { tokens: out };
  }

  // ---------- meaning of a tree (for the ambiguity page) ----------
  const leafText = n => (!n.kids ? n.sym : n.kids.map(leafText).join(' '));
  function evalTree(n) {
    if (n.eps) return null;
    if (!n.kids) return /^\d+(\.\d+)?$/.test(n.sym) ? parseFloat(n.sym) : null;
    const k = n.kids.filter(c => !c.eps);
    if (k.length === 1) return evalTree(k[0]);
    if (k.length === 3 && k[0].sym === '(' && k[2].sym === ')') return evalTree(k[1]);
    if (k.length === 3) {
      const a = evalTree(k[0]), b = evalTree(k[2]), op = leafText(k[1]);
      if (a === null || b === null) return null;
      if (op === '+') return a + b;
      if (op === '-') return a - b;
      if (op === '*') return a * b;
      if (op === '/') return b === 0 ? null : a / b;
    }
    return null;
  }
  // "( a - b ) / c" style text that shows how the tree groups the sentence.
  function bracket(n, top = true) {
    if (!n.kids) return n.sym;
    const k = n.kids.filter(c => !c.eps);
    if (k.length === 1) return bracket(k[0], top);
    const inner = k.map(c => bracket(c, false)).join(' ');
    return top ? inner : '( ' + inner + ' )';
  }

  return {
    G, isNT, rulesOf, rhsText, ruleText, ruleHTML, replaceAt, minLen, search, canReach,
    node, expand, frontier, treeFromChoices, stepsFor,
    whyStuck, checkStep, isRightmostStep, nextGood, tokenize,
    evalTree, bracket, leafText,
  };
}
