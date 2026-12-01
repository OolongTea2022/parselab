// Recursive descent for an EBNF grammar: read the grammar, write the C-like parser code,
// run it on an input and record every event, and check if the grammar suits recursive descent.
import { esc } from './util.js';

// Token codes from the textbook's lexer example (Sebesta ch. 4).
export const TOKEN_CODES = { int: ['INT_LIT', 10], id: ['IDENT', 11], '=': ['ASSIGN_OP', 20], '+': ['ADD_OP', 21], '-': ['SUB_OP', 22], '*': ['MULT_OP', 23], '/': ['DIV_OP', 24], '(': ['LEFT_PAREN', 25], ')': ['RIGHT_PAREN', 26] };

const lexRhs = s => s.match(/'[^']*'|<[^>]+>|[{}[\]()|]|[^\s{}[\]()|']+/g) || [];

// Rules become small trees: term, nt, seq, alt, rep { }, opt [ ].
export function parseEBNF(text) {
  const raw = {}, order = [];
  let last = null;
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('#')) continue;
    let lhs, rhs;
    if (line.startsWith('|')) {
      if (!last) return { error: 'A line starts with "|" but there is no rule above it.' };
      lhs = last; rhs = line.slice(1);
    } else {
      const m = line.match(/->|→|::=/);
      if (!m) return { error: 'I can\'t find an arrow (->) in "' + line + '".' };
      lhs = line.slice(0, m.index).trim();
      rhs = line.slice(m.index + m[0].length);
      if (!lhs || /\s/.test(lhs)) return { error: 'The left side must be one symbol: "' + line + '".' };
    }
    if (!raw[lhs]) { raw[lhs] = []; order.push(lhs); }
    raw[lhs].push(rhs);
    last = lhs;
  }
  if (!order.length) return { error: 'Type at least one rule.' };
  const terms = [], rules = {};
  for (const A of order) {
    const toks = lexRhs(raw[A].join(' | '));
    let i = 0;
    const peek = () => toks[i];
    const close = c => { if (peek() !== c) throw new Error('Missing "' + c + '" in the rule for ' + A + '.'); i++; };
    const alt = () => { const opts = [seq()]; while (peek() === '|') { i++; opts.push(seq()); } return opts.length === 1 ? opts[0] : { t: 'alt', opts }; };
    const seq = () => { const items = []; while (i < toks.length && !['|', '}', ']', ')'].includes(peek())) items.push(item()); return items.length === 1 ? items[0] : { t: 'seq', items }; };
    const item = () => {
      const tk = toks[i++];
      if (tk === '{') { const b = alt(); close('}'); return { t: 'rep', body: b }; }
      if (tk === '[') { const b = alt(); close(']'); return { t: 'opt', body: b }; }
      if (tk === '(') { const b = alt(); close(')'); return b; }
      if (tk === 'ε' || tk === 'epsilon') return { t: 'seq', items: [] };
      if (tk.startsWith("'") && tk.length > 2) { const v = tk.slice(1, -1); if (!terms.includes(v)) terms.push(v); return { t: 'term', v }; }
      if (order.includes(tk)) return { t: 'nt', v: tk };
      if (!terms.includes(tk)) terms.push(tk);
      return { t: 'term', v: tk };
    };
    try {
      rules[A] = alt();
      if (i < toks.length) throw new Error('Extra "' + toks[i] + '" in the rule for ' + A + '.');
    } catch (e) { return { error: e.message }; }
  }
  const g = { nts: order, rules, terms, start: order[0], text };
  analyze(g);
  genCode(g);
  return g;
}

// FIRST sets and "can be empty" for every nonterminal; g.F(node) gives them for any part of a rule.
function analyze(g) {
  const first = {}, nul = {};
  g.nts.forEach(A => { first[A] = new Set(); nul[A] = false; });
  const F = n => {
    switch (n.t) {
      case 'term': return { f: new Set([n.v]), n: false };
      case 'nt': return { f: new Set(first[n.v]), n: nul[n.v] };
      case 'seq': { const f = new Set(); for (const it of n.items) { const r = F(it); r.f.forEach(x => f.add(x)); if (!r.n) return { f, n: false }; } return { f, n: true }; }
      case 'alt': { const f = new Set(); let z = false; for (const o of n.opts) { const r = F(o); r.f.forEach(x => f.add(x)); z = z || r.n; } return { f, n: z }; }
      default: { const r = F(n.body); return { f: r.f, n: true }; }
    }
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (const A of g.nts) {
      const r = F(g.rules[A]);
      if (r.f.size !== first[A].size || r.n !== nul[A]) { first[A] = r.f; nul[A] = r.n; changed = true; }
    }
  }
  Object.assign(g, { first, nul, F });
}

// Text form of a rule part.
export function rText(n, top) {
  const q = v => (/^[{}[\]()|]$/.test(v) ? "'" + v + "'" : v);
  switch (n.t) {
    case 'term': return q(n.v);
    case 'nt': return n.v;
    case 'seq': return n.items.length ? n.items.map(x => rText(x)).join(' ') : 'ε';
    case 'alt': { const s = n.opts.map(o => rText(o)).join(' | '); return top ? s : '( ' + s + ' )'; }
    case 'rep': return '{ ' + rText(n.body, true) + ' }';
    case 'opt': return '[ ' + rText(n.body, true) + ' ]';
  }
  return '';
}
export const choicesOf = (g, A) => (g.rules[A].t === 'alt' ? g.rules[A].opts : [g.rules[A]]);
const seqItems = n => (n.t === 'seq' ? n.items : [n]);
export const setText = s => '{ ' + [...s].join(', ') + ' }';
export const tokName = t => (TOKEN_CODES[t] ? TOKEN_CODES[t][0] : /^\w+$/.test(t) ? t.toUpperCase() : "'" + t + "'");
export const fname = A => A.replace(/[<>]/g, '').replace(/'/g, '_prime').replace(/\W/g, '_');
export const tokCode = (g, t) => (TOKEN_CODES[t] ? TOKEN_CODES[t][1] : 30 + g.terms.indexOf(t));

// Write the parser in the textbook's C style. Each line knows its function (fn).
// Line numbers are saved on the rule nodes (_lex, _br, _test ...) so the runner can point at them.
function genCode(g) {
  const L = [], info = {};
  const add = (text, fn, ind, kind = '') => { L.push({ text: '    '.repeat(ind) + text, fn, kind }); return L.length - 1; };
  const cond = s => [...s].map(t => 'nextToken == ' + tokName(t)).join(' || ');
  const gen = (n, ind, A, checked) => {
    if (n.t === 'term') {
      if (checked) n._lex = add('lex();', A, ind, 'lex');
      else { n._lex = add('if (nextToken == ' + tokName(n.v) + ')', A, ind, 'if'); add('    lex();', A, ind, 'lex'); n._err = add('else error();', A, ind, 'err'); }
      return;
    }
    if (n.t === 'nt') { n._call = add(fname(n.v) + '();', A, ind, 'call'); return; }
    if (n.t === 'seq') { n.items.forEach((it, i) => gen(it, ind, A, checked && i === 0)); return; }
    if (n.t === 'alt') {
      if (checked && n.opts.every(o => o.t === 'term')) { n._lex = add('lex();', A, ind, 'lex'); return; }
      n._br = [];
      let hasEmpty = false, k = 0;
      n.opts.forEach(o => {
        const r = g.F(o);
        if (!r.f.size) { hasEmpty = true; n._br.push(null); return; }
        n._br.push(add((k++ === 0 ? 'if (' : '} else if (') + cond(r.f) + ') {', A, ind, 'if'));
        gen(o, ind + 1, A, true);
      });
      n._end = add(hasEmpty ? '}  /* else: use the empty choice */' : '} else error();', A, ind, 'end');
      return;
    }
    const r = g.F(n.body);
    n._test = add((n.t === 'rep' ? 'while (' : 'if (') + cond(r.f) + ') {', A, ind, n.t === 'rep' ? 'while' : 'if');
    gen(n.body, ind + 1, A, true);
    add('}', A, ind);
  };
  for (const A of g.nts) {
    add('/* ' + A + ' → ' + rText(g.rules[A], true) + ' */', A, 0, 'comment');
    info[A] = { head: add('void ' + fname(A) + '() {', A, 0, 'head') };
    info[A].enter = add('printf("Enter ' + A + '\\n");', A, 1, 'print');
    gen(g.rules[A], 1, A, false);
    info[A].exit = add('printf("Exit ' + A + '\\n");', A, 1, 'print');
    add('}', A, 0);
    add('', A, 0);
  }
  info.main = { head: add('int main() {', 'main', 0, 'head') };
  info.main.lex = add('lex();   /* read the first token */', 'main', 1, 'lex');
  info.main.call = add(fname(g.start) + '();', 'main', 1, 'call');
  info.main.end = add('if (nextToken != EOF) error();', 'main', 1, 'if');
  add('}', 'main', 0);
  g.code = L;
  g.info = info;
}

// Split an input like "( sum + 47 ) / total" into tokens. Words become id, numbers become int.
export function lexInput(g, str) {
  const lits = g.terms.filter(t => t !== 'id' && t !== 'int').sort((a, b) => b.length - a.length);
  const out = [];
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < str.length && /\w/.test(str[j])) j++;
      const w = str.slice(i, j);
      if (lits.includes(w)) { out.push({ t: w, lex: w }); i = j; continue; }
      if (g.terms.includes('id')) { out.push({ t: 'id', lex: w }); i = j; continue; }
    }
    if (/\d/.test(ch) && g.terms.includes('int')) {
      let j = i;
      while (j < str.length && /\d/.test(str[j])) j++;
      out.push({ t: 'int', lex: str.slice(i, j) });
      i = j;
      continue;
    }
    const m = lits.find(t => str.startsWith(t, i));
    if (!m) return { error: '"' + ch + '" is not a token in this grammar.' };
    out.push({ t: m, lex: m });
    i += m.length;
  }
  return { tokens: out };
}

// Run the parser and record every event: start, call, enter, lex, test, choose, exit, error, loop, done.
// Each event knows the code line, the call stack, the input position and how many output lines exist.
export function execute(g, toks) {
  const ev = [], out = [], stack = [], nodes = [];
  let pos = 0;
  const STOP = {};
  const cur = () => (toks[pos] ? toks[pos].t : 'EOF');
  const lexMsg = () => (toks[pos] ? 'Next token is: ' + tokCode(g, toks[pos].t) + '  Next lexeme is ' + toks[pos].lex : 'Next token is: -1  Next lexeme is EOF');
  const push = e => {
    e.stack = stack.map(f => f.fn);
    e.pos = pos;
    e.out = out.length;
    e.top = stack.length ? stack[stack.length - 1].fn : 'main';
    ev.push(e);
    if (ev.length > 1500) throw STOP;
  };
  const mk = (sym, nt, parent) => { const n = { id: nodes.length, sym, nt, kids: [], at: ev.length, parent: parent && parent.id }; nodes.push(n); if (parent) parent.kids.push(n); return n; };
  const call = (A, parent, line) => {
    push({ kind: 'call', fn: A, line, from: stack.length ? stack[stack.length - 1].fn : 'main' });
    const again = stack.filter(f => f.fn === A && f.pos === pos).length;
    const n = mk(A, true, parent);
    stack.push({ fn: A, pos });
    out.push('Enter ' + A);
    push({ kind: 'enter', fn: A, line: g.info[A].enter, node: n.id });
    if (again >= 3) { push({ kind: 'loop', fn: A, line: g.info[A].enter }); throw STOP; }
    walk(g.rules[A], A, n, false);
    stack.pop();
    out.push('Exit ' + A);
    push({ kind: 'exit', fn: A, line: g.info[A].exit, node: n.id });
  };
  const take = (line, parent) => {
    const tk = toks[pos];
    const leaf = mk(tk.lex, false, parent);
    leaf.tok = tk.t;
    pos++;
    out.push(lexMsg());
    push({ kind: 'lex', tok: tk, line, node: leaf.id });
  };
  const walk = (n, A, parent, checked) => {
    if (n.t === 'term') {
      if (!checked && cur() !== n.v) {
        push({ kind: 'error', line: n._err, need: n.v, msg: 'This line needs ' + tokName(n.v) + ', but nextToken is ' + (toks[pos] ? tokName(cur()) + ' (' + esc(toks[pos].lex) + ')' : 'EOF') + '.' });
        throw STOP;
      }
      take(n._lex, parent);
      return;
    }
    if (n.t === 'nt') { call(n.v, parent, n._call); return; }
    if (n.t === 'seq') { n.items.forEach((it, i) => walk(it, A, parent, checked && i === 0)); return; }
    if (n.t === 'alt') {
      if (checked && n.opts.every(o => o.t === 'term')) { take(n._lex, parent); return; }
      let pick = n.opts.findIndex(o => g.F(o).f.has(cur()));
      if (pick < 0) pick = n.opts.findIndex(o => g.F(o).n);
      push({ kind: 'choose', alt: n, pick, tok: cur(), line: pick >= 0 && n._br[pick] !== null ? n._br[pick] : n._end, fn: A });
      if (pick < 0) { push({ kind: 'error', line: n._end, msg: 'No choice can start with ' + (toks[pos] ? tokName(cur()) : 'EOF') + ', so the parser reports a syntax error.' }); throw STOP; }
      walk(n.opts[pick], A, parent, true);
      return;
    }
    const f = g.F(n.body).f;
    for (let guard = 0; guard < 200; guard++) {
      const go = f.has(cur());
      push({ kind: 'test', what: n.t, set: f, go, tok: cur(), line: n._test, fn: A });
      if (!go) break;
      walk(n.body, A, parent, true);
      if (n.t === 'opt') break;
    }
  };
  const holder = { kids: [] };
  let result = 'error';
  try {
    out.push(lexMsg());
    push({ kind: 'start', line: g.info.main.lex });
    call(g.start, holder, g.info.main.call);
    if (cur() !== 'EOF') push({ kind: 'error', line: g.info.main.end, msg: 'The start function returned, but the input is not finished: nextToken is ' + tokName(cur()) + ' (' + esc(toks[pos].lex) + ').' });
    else { push({ kind: 'done', line: g.info.main.end }); result = 'ok'; }
  } catch (e) { if (e !== STOP) throw e; }
  const lastEv = ev[ev.length - 1];
  if (lastEv && lastEv.kind === 'loop') result = 'loop';
  return { ev, out, nodes, root: holder.kids[0], result, toks };
}

// Where a choice's FIRST set comes from: its first symbol, and the next one if that can be empty. (HTML)
export function firstWhy(g, o) {
  const items = o.t === 'seq' ? o.items : [o];
  const parts = [];
  for (const it of items) {
    if (it.t === 'term') { parts.push('the token <code>' + esc(it.v) + '</code>'); break; }
    const f = [...g.F(it).f].join(', ');
    const name = it.t === 'nt' ? '<b class="g">' + esc(it.v) + '</b>' : '<code>' + esc(rText(it)) + '</code>';
    parts.push(name + ', which can start with ' + esc(f || 'nothing'));
    if (!g.F(it).n) break;
    parts[parts.length - 1] += ' or be empty';
  }
  return parts.length ? 'starts with ' + parts.join('; then ') : 'is empty';
}

// ---------- grammar check ----------
function leftNTs(g, n) {
  switch (n.t) {
    case 'term': return { s: [], n: false };
    case 'nt': return { s: [n.v], n: g.nul[n.v] };
    case 'seq': { const s = []; for (const it of n.items) { const r = leftNTs(g, it); s.push(...r.s); if (!r.n) return { s, n: false }; } return { s, n: true }; }
    case 'alt': { const s = []; let z = false; for (const o of n.opts) { const r = leftNTs(g, o); s.push(...r.s); z = z || r.n; } return { s, n: z }; }
    default: { const r = leftNTs(g, n.body); return { s: r.s, n: true }; }
  }
}
// A chain like [A, B, A] if some nonterminal can start with itself, else null.
export function leftRecursion(g) {
  const edges = {};
  g.nts.forEach(A => { edges[A] = [...new Set(leftNTs(g, g.rules[A]).s)]; });
  for (const A of g.nts) {
    const seen = new Set(), q = [[A]];
    while (q.length) {
      const path = q.shift(), last = path[path.length - 1];
      for (const B of edges[last]) {
        if (B === A) return path.concat([A]);
        if (!seen.has(B)) { seen.add(B); q.push(path.concat([B])); }
      }
    }
  }
  return null;
}
// The pairwise disjointness test for each nonterminal with more than one choice.
export function pairwise(g) {
  const res = [];
  for (const A of g.nts) {
    const opts = choicesOf(g, A);
    if (opts.length < 2) continue;
    const info = opts.map(o => ({ o, f: g.F(o).f, n: g.F(o).n }));
    let clash = null;
    for (let i = 0; i < info.length && !clash; i++) {
      for (let j = i + 1; j < info.length && !clash; j++) {
        const both = [...info[i].f].filter(x => info[j].f.has(x));
        if (both.length) clash = { i, j, toks: both };
        else if (info[i].n && info[j].n) clash = { i, j, toks: ['(both can be empty)'] };
      }
    }
    res.push({ A, info, clash });
  }
  return res;
}
// A suggested fix: remove direct left recursion with { }, or left-factor a shared start.
export function suggestFix(g) {
  const chain = leftRecursion(g);
  if (chain && chain.length === 2) {
    const A = chain[0], opts = choicesOf(g, A);
    const rec = opts.filter(o => seqItems(o)[0] && seqItems(o)[0].t === 'nt' && seqItems(o)[0].v === A);
    const base = opts.filter(o => !rec.includes(o));
    if (base.length && rec.length) {
      const alpha = rec.map(o => seqItems(o).slice(1)).map(it => (it.length === 1 ? rText(it[0]) : it.map(x => rText(x)).join(' ')));
      const beta = base.map(o => rText(o, true));
      const b = beta.length > 1 ? '( ' + beta.join(' | ') + ' )' : beta[0];
      const a = alpha.length > 1 ? '( ' + alpha.join(' | ') + ' )' : alpha[0];
      return { what: 'Remove the left recursion with a loop (EBNF), the way the textbook writes <code>&lt;expr&gt;</code>:', rule: A + ' -> ' + b + ' { ' + a + ' }', A };
    }
  }
  for (const p of pairwise(g)) {
    if (!p.clash) continue;
    const a = p.info[p.clash.i].o, b = p.info[p.clash.j].o;
    const ia = seqItems(a), ib = seqItems(b);
    if (ia[0] && ib[0] && rText(ia[0]) === rText(ib[0])) {
      const ra = ia.slice(1), rb = ib.slice(1);
      const t = x => x.map(y => rText(y)).join(' ');
      let tail;
      if (!ra.length && rb.length) tail = '[ ' + t(rb) + ' ]';
      else if (!rb.length && ra.length) tail = '[ ' + t(ra) + ' ]';
      else tail = '( ' + t(ra) + ' | ' + t(rb) + ' )';
      const others = p.info.filter((_, k) => k !== p.clash.i && k !== p.clash.j).map(x => rText(x.o, true));
      return { what: 'Left factoring: pull the shared start out, and make the rest optional or a group. The slides do the same with <code>[ ]</code>:', rule: p.A + ' -> ' + [rText(ia[0]) + ' ' + tail].concat(others).join(' | '), A: p.A };
    }
  }
  return null;
}
