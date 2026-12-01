// Practice for recursive descent, like the exam:
// 1. write the printed output of the parser (Enter / Exit / Next token lines), checked line by line;
// 2. write the FIRST set of each choice for the pairwise disjointness test.
import { esc } from './util.js';
import { rText, setText, tokName, tokCode, firstWhy } from './rd.js';

const norm = s => String(s).trim().replace(/\s+/g, ' ');
const bare = A => A.replace(/[<>]/g, '');
const ntHTML = A => '<b class="g">' + esc(A) + '</b>';
const fnHTML = A => (A === 'main' ? '<b class="g">main()</b>' : ntHTML(A));
const OUT_KINDS = ['start', 'enter', 'exit', 'lex'];

// "Enter expr" and "Enter <expr>" both mean <expr>.
export function resolveNT(g, A) {
  if (g.nts.includes(A)) return A;
  return g.nts.find(x => bare(x) === bare(A)) || null;
}

// What kind of output line is this text?
export function lineKind(g, text) {
  const t = norm(text);
  let m = t.match(/^enter\s+(.+)$/i);
  if (m) return { kind: 'enter', A: resolveNT(g, m[1]) || m[1], known: !!resolveNT(g, m[1]) };
  m = t.match(/^exit\s+(.+)$/i);
  if (m) return { kind: 'exit', A: resolveNT(g, m[1]) || m[1], known: !!resolveNT(g, m[1]) };
  if (/^next token/i.test(t)) return { kind: 'lex', text: t };
  if (/^(syntax\s+)?error(\(\))?$/i.test(t)) return { kind: 'error' };
  return null;
}

// The k-th "Next token" line (k = 0 is the one main() prints before the first call).
export function lexLine(g, run, k) {
  const t = run.toks[k];
  return t ? 'Next token is: ' + tokCode(g, t.t) + ' Next lexeme is ' + t.lex : 'Next token is: -1 Next lexeme is EOF';
}

// The event that printed output line n.
const outEvent = (run, n) => run.ev.findIndex(e => e.out === n + 1 && OUT_KINDS.includes(e.kind));

// What the n-th line should be. kind: lex / enter / exit / error / done / loop.
export function expected(g, run, n) {
  if (n < run.out.length) {
    const line = run.out[n];
    const k = lineKind(g, line);
    return { ...k, line: norm(line), at: outEvent(run, n) };
  }
  if (run.result === 'ok') return { kind: 'done', at: run.ev.length - 1 };
  if (run.result === 'loop') return { kind: 'loop', at: run.ev.length - 1 };
  return { kind: 'error', at: run.ev.findIndex(e => e.kind === 'error'), line: 'Syntax error' };
}

// Events between line n-1 and line n: the tests and choices that lead to it.
function between(run, n, x) {
  const from = n > 0 ? outEvent(run, n - 1) : -1;
  return run.ev.slice(from + 1, x.at < 0 ? run.ev.length : x.at + 1);
}

const tokAt = (run, pos) => (run.toks[pos] ? '<code>' + esc(run.toks[pos].lex) + '</code>' : '<code>EOF</code>');
const codeAt = (g, line) => (line >= 0 && g.code[line] ? '<code>' + esc(g.code[line].text.trim()) + '</code>' : '');

function decision(g, run, d) {
  if (d.kind === 'test') {
    const loop = d.what === 'rep';
    return 'The test ' + codeAt(g, d.line) + ' in ' + fnHTML(d.fn) + ' sees ' + tokAt(run, d.pos) + (d.go
      ? ', which is in ' + esc(setText(d.set)) + ', so ' + (loop ? 'the loop runs (again).' : 'the optional part runs.')
      : ', which is not in ' + esc(setText(d.set)) + ', so ' + (loop ? 'the loop stops.' : 'the optional part is skipped.'));
  }
  if (d.kind === 'choose') {
    if (d.pick < 0) return ''; // the error message that follows says it
    const o = d.alt.opts[d.pick];
    return g.F(o).f.has(d.tok)
      ? fnHTML(d.fn) + ' has to pick a choice. nextToken is ' + tokAt(run, d.pos) + ', which is in FIRST of <code>' + esc(rText(o, true)) + '</code>, so it takes that choice.'
      : fnHTML(d.fn) + ' has to pick a choice. No choice starts with ' + tokAt(run, d.pos) + ', so it takes the empty choice.';
  }
  return '';
}

// Why line n is what it is (HTML). Shown after a right answer, or after two wrong tries.
export function explainLine(g, run, n) {
  const x = expected(g, run, n);
  const parts = between(run, n, x).filter(d => d.kind === 'test' || d.kind === 'choose').map(d => decision(g, run, d)).filter(Boolean);
  const e = run.ev[x.at];
  if (x.kind === 'lex' && e && e.kind === 'start') parts.push(fnHTML('main') + ' calls <code>lex()</code> first, so the first line is the first token, ' + tokAt(run, 0) + '.');
  else if (x.kind === 'lex' && e) parts.push(fnHTML(e.top) + ' runs ' + codeAt(g, e.line) + ' and uses up <code>' + esc(e.tok.lex) + '</code>. <code>lex()</code> then prints the new nextToken, ' + tokAt(run, e.pos) + '.');
  else if (x.kind === 'enter') {
    const c = between(run, n, x).filter(d => d.kind === 'call').pop();
    parts.push((c ? fnHTML(c.from) + ' runs ' + codeAt(g, c.line) + ', so ' : '') + ntHTML(x.A) + ' starts and prints "Enter ' + esc(x.A) + '".');
  } else if (x.kind === 'exit' && e) {
    const back = e.stack.length ? e.stack[e.stack.length - 1] : 'main';
    parts.push(ntHTML(x.A) + ' has nothing left to do, so it prints "Exit ' + esc(x.A) + '" and goes back to ' + fnHTML(back) + '.');
  } else if (x.kind === 'error' && e) parts.push(e.msg);
  else if (x.kind === 'done') parts.push(fnHTML('main') + ' sees EOF, so the input is finished and nothing more is printed.');
  return parts.join(' ');
}

// A first hint: which code line runs next, and what nextToken is. It does not give the answer.
export function hintLine(g, run, n) {
  const x = expected(g, run, n);
  const evs = between(run, n, x);
  const d = evs[0];
  if (!d) return 'Start with what <b class="g">main()</b> does first.';
  const fn = d.top;
  const pos = n > 0 ? run.ev[outEvent(run, n - 1)].pos : 0;
  return 'Look at the code of ' + fnHTML(fn || 'main') + '. The next line to run is ' + codeAt(g, d.line) + ', and nextToken is ' + (n > 0 ? tokAt(run, pos) : 'not read yet') + '.';
}

// Can A's rule call B directly?
function calls(g, A, B) {
  const walk = n => (n.t === 'nt' ? n.v === B : n.t === 'term' ? false : (n.items || n.opts || [n.body]).some(walk));
  return walk(g.rules[A]);
}

// Why the student's line is wrong (HTML). stack: the call stack from the student's (correct) lines so far.
export function mismatch(g, run, n, s, stack) {
  const x = expected(g, run, n);
  const top = stack.length ? stack[stack.length - 1] : 'main';
  if (!s) return 'I can\'t read that line. Write <code>Enter &lt;X&gt;</code>, <code>Exit &lt;X&gt;</code>, or use the <b>Next token</b> button.';
  if ((s.kind === 'enter' || s.kind === 'exit') && !s.known) return '<code>' + esc(s.A) + '</code> is not a nonterminal of this grammar. They are: ' + g.nts.map(ntHTML).join(', ') + '.';
  if (x.kind === 'lex' && s.kind === 'lex') return 'This is the right kind of line, but check the token. The new nextToken is ' + tokAt(run, run.ev[x.at].pos) + ' and its token code is ' + esc(x.line.match(/is: (-?\d+)/)[1]) + '.';
  if (s.kind === 'exit') {
    if (s.A !== top) return top === 'main' ? 'No function is running now, so nothing can exit.' : 'Only the function on top of the call stack can exit, and that is ' + ntHTML(top) + '. A function exits only after every function it called has exited.';
    if (x.kind === 'lex') return 'Not yet. ' + ntHTML(top) + ' still has a token to read before it is done.';
    if (x.kind === 'enter') return 'Not yet. ' + ntHTML(top) + ' still has a call to make before it is done.';
    if (x.kind === 'error') return ntHTML(top) + ' can\'t finish: the parser finds a syntax error first.';
  }
  if (s.kind === 'enter') {
    if (x.kind === 'enter') return 'The next call is not to ' + ntHTML(s.A) + '.' + (top !== 'main' && !calls(g, top, s.A) ? ' The code of ' + ntHTML(top) + ' never calls ' + ntHTML(s.A) + ' directly.' : '');
    if (x.kind === 'exit') return ntHTML(top) + ' makes no more calls here. Check the test that decides if it goes on.';
    if (x.kind === 'lex') return 'No new call yet. Look at nextToken: ' + ntHTML(top) + ' uses it first.';
    if (x.kind === 'error') return 'The parser can\'t call ' + ntHTML(s.A) + ' here: it finds a syntax error.';
  }
  if (s.kind === 'lex') {
    if (x.kind === 'enter') return 'No token is read here. A function is called first, and it reads the token later.';
    if (x.kind === 'exit') return 'No token is read here: nextToken does not belong to ' + ntHTML(top) + ', so it stays for the caller.';
    if (x.kind === 'error') return '<code>lex()</code> is not called: the parser stops with a syntax error.';
  }
  if (s.kind === 'error' && x.kind !== 'error') return 'There is no syntax error here. The parser can go on.';
  return 'That is not the next line.';
}

// Is the student's line the expected one?
export function sameLine(x, s) {
  if (!s || x.kind !== s.kind) return false;
  if (x.kind === 'enter' || x.kind === 'exit') return x.A === s.A;
  if (x.kind === 'lex') return norm(x.line) === norm(s.text);
  return true;
}

// ---------- FIRST sets ----------
const EPS = ['ε', 'eps', 'epsilon', 'empty', 'λ'];
// Read a typed FIRST set, like "{ id, int, ( }" or "+ - ε".
export function parseFirst(g, text) {
  let t = text.trim();
  if (t.startsWith('{') && t.endsWith('}') && t.length > 1 && !g.terms.includes('{')) t = t.slice(1, -1);
  const set = new Set();
  let eps = false;
  for (let p of t.split(/[\s,]+/).filter(Boolean)) {
    if (/^'.+'$/.test(p)) p = p.slice(1, -1);
    if (EPS.includes(p.toLowerCase())) { eps = true; continue; }
    if (/^<.+>$/.test(p) || (g.nts.includes(p) && !g.terms.includes(p))) return { error: 'FIRST sets hold tokens only. Write the tokens that <code>' + esc(p) + '</code> can start with instead.' };
    if (!g.terms.includes(p)) return { error: '<code>' + esc(p) + '</code> is not a token of this grammar. The tokens are: ' + g.terms.map(x => '<code>' + esc(x) + '</code>').join(' ') + '.' };
    set.add(p);
  }
  return { set, eps };
}
export function firstText(g, o) {
  const r = g.F(o);
  return [...r.f, ...(r.n ? ['ε'] : [])].join(', ');
}

// Check one FIRST set. Returns { ok, msgs } with the reason when it is wrong.
export function checkFirst(g, o, ans) {
  const r = g.F(o);
  const missing = [...r.f].filter(x => !ans.set.has(x));
  const extra = [...ans.set].filter(x => !r.f.has(x));
  const msgs = [];
  const list = a => a.map(x => '<code>' + esc(x) + '</code>').join(' ');
  if (missing.length) msgs.push('Missing ' + list(missing) + '.');
  if (extra.length) msgs.push(list(extra) + ' can\'t start this choice.');
  if (r.n && !ans.eps) msgs.push('This choice can be empty, so ε belongs in the set.');
  if (!r.n && ans.eps) msgs.push('This choice can\'t be empty, so leave ε out.');
  if (msgs.length) msgs.push('Why: this choice ' + firstWhy(g, o) + '.');
  return { ok: !msgs.length, msgs };
}
