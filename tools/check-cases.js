// Checks hand-solved test cases against what ParseLab computes.
// Usage: npm run check [-- file ...]
// With no files, it checks every case in tests/cases/ and tests/cases-private/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseGrammar } from '../src/core/grammar.js';
import { buildLR, simulate, stepLabel, stackTokens, stackText, cellLabel } from '../src/core/lr.js';
import { createBNF } from '../src/core/bnf.js';
import { parseEBNF, lexInput, execute, leftRecursion, pairwise, choicesOf, rText } from '../src/core/rd.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Read a case file into { field: value }. Indented lines belong to the field above them.
function parseCase(text) {
  const out = {};
  let key = null;
  for (const raw of text.split(/\r?\n/)) {
    if (/^\s*#/.test(raw) || !raw.trim()) continue;
    const m = raw.match(/^([a-z][\w-]*):\s*(.*)$/i);
    if (m && !/^\s/.test(raw)) {
      key = m[1].toLowerCase();
      out[key] = m[2].trim() ? m[2].trim() : [];
    } else if (key) {
      if (!Array.isArray(out[key])) out[key] = [out[key]];
      out[key].push(raw.trim());
    }
  }
  return out;
}

function listFiles(args) {
  if (args.length) return args.map(a => path.resolve(a));
  const files = [];
  for (const d of ['tests/cases', 'tests/cases-private']) {
    const full = path.join(ROOT, d);
    if (!fs.existsSync(full)) continue;
    for (const f of fs.readdirSync(full).sort()) if (f.endsWith('.txt')) files.push(path.join(full, f));
  }
  return files;
}

const lines = v => (Array.isArray(v) ? v : v ? [v] : []);
const squash = s => String(s).replace(/\s+/g, '');
const plain = s => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const normAct = s => {
  s = squash(s).toLowerCase();
  if (/^(acc|accept)$/.test(s)) return 'accept';
  if (/^(err|error)$/.test(s)) return 'error';
  const m = s.match(/^(s|r)(\d+)$/);
  return m ? m[1].toUpperCase() + m[2] : '?' + s;
};

function checkLR(c, grammar) {
  const problems = [];
  const g = parseGrammar(grammar);
  if (g.error) return ['grammar: ' + g.error];
  const t = buildLR(g, null);
  if (t.conflicts.length) problems.push('the website finds a conflict in this grammar, so it is not SLR');
  const toks = String(c.input || '').trim().split(/\s+/).filter(x => x && x !== '$');
  const sim = simulate(g, t, toks);
  const rows = lines(c.trace).map(r => r.split('|').map(x => x.trim()));
  const n = c.trace === undefined ? 0 : Math.max(rows.length, sim.steps.length);
  for (let i = 0; i < n; i++) {
    const row = rows[i], st = sim.steps[i];
    if (!row) { problems.push('row ' + (i + 1) + ': missing. The website has: ' + stackText(st.before.stack) + ' | ' + sim.input.slice(st.before.pos).join(' ') + ' | ' + stepLabel(st)); continue; }
    if (!st) { problems.push('row ' + (i + 1) + ': extra row. The website stopped before this row.'); continue; }
    const wantInput = sim.input.slice(st.before.pos).join('');
    const wantAct = stepLabel(st);
    if (squash(row[0]) !== stackTokens(st.before.stack).join('')) problems.push('row ' + (i + 1) + ' stack: you wrote "' + row[0] + '", the website has "' + stackText(st.before.stack) + '"');
    const gotIn = squash(row[1] || '');
    if (gotIn !== wantInput && gotIn + '$' !== wantInput) problems.push('row ' + (i + 1) + ' input: you wrote "' + row[1] + '", the website has "' + sim.input.slice(st.before.pos).join(' ') + '"');
    if (normAct(row[2] || '') !== wantAct) problems.push('row ' + (i + 1) + ' action: you wrote "' + row[2] + '", the website has "' + wantAct + '"');
  }
  if (c.result) {
    const want = sim.result === 'accept' ? 'accept' : 'error';
    if (normAct(c.result) !== want) problems.push('result: you wrote "' + c.result + '", the website has "' + want + '"');
  }
  if (c.table) {
    const rowsT = lines(c.table).map(r => r.split('|').map(x => x.trim()));
    const head = rowsT[0].slice(1);
    for (const r of rowsT.slice(1)) {
      const s = parseInt(r[0], 10);
      head.forEach((col, k) => {
        const mine = (r[k + 1] || '').trim();
        const web = g.nts.includes(col)
          ? (t.goto[s] && t.goto[s][col] !== undefined ? String(t.goto[s][col]) : '')
          : (t.action[s] ? cellLabel(t.action[s][col]) : '');
        const a = mine.toLowerCase().replace(/\s+/g, ''), b = web.toLowerCase().replace(/\s+/g, '');
        if (a !== b && !(a === 'acc' && b === 'accept')) problems.push('table [' + s + ', ' + col + ']: you wrote "' + mine + '", the website has "' + web + '"');
      });
    }
  }
  return problems;
}

function checkBNF(c, grammar) {
  const problems = [];
  const g = parseGrammar(grammar);
  if (g.error) return ['grammar: ' + g.error];
  const B = createBNF(g);
  const target = String(c.sentence || '').trim().split(/\s+/);
  if (c.type === 'ambiguity') {
    const r = B.search([g.start], target, 2);
    const web = r.found.length >= 2 ? 'ambiguous' : r.found.length === 1 ? 'one tree' : 'not in the language';
    if (String(c.answer || '').trim().toLowerCase() !== web) problems.push('answer: you wrote "' + c.answer + '", the website finds "' + web + '"');
    return problems;
  }
  const forms = [];
  for (const s of lines(c.steps).map(x => x.replace(/^=>\s*/, ''))) {
    const r = B.tokenize(s, true);
    if (r.error) return ['line "' + s + '": ' + r.error];
    forms.push(r.tokens);
  }
  if (!forms.length) return ['no steps'];
  if (forms[0].join(' ') !== g.start) problems.push('the first line should be the start symbol ' + g.start);
  const right = String(c.order || 'leftmost').toLowerCase() !== 'leftmost';
  for (let i = 1; i < forms.length; i++) {
    // The same check the Practice page uses, so the website and the checker agree.
    const r = B.checkStep(forms[i - 1], forms[i], target, right ? 'right' : 'left');
    if (!r.ok) problems.push('line ' + (i + 1) + ': ' + plain(r.msg));
  }
  if (forms[forms.length - 1].join(' ') !== target.join(' ')) problems.push('the last line should be the sentence "' + target.join(' ') + '"');
  return problems;
}

function checkRD(c, grammar) {
  const problems = [];
  const g = parseEBNF(grammar);
  if (g.error) return ['grammar: ' + g.error];
  if (c.type === 'rd-trace') {
    const lx = lexInput(g, String(c.input || ''));
    if (lx.error) return ['input: ' + lx.error];
    const web = execute(g, lx.tokens).out;
    const mine = lines(c.output).filter(l => l !== '...');
    const n = Math.max(web.length, mine.length);
    for (let i = 0; i < n; i++) {
      if (mine[i] === undefined) { problems.push('output line ' + (i + 1) + ': missing. The website prints "' + web[i] + '"'); break; }
      if (web[i] === undefined) { problems.push('output line ' + (i + 1) + ': extra. The website stopped before "' + mine[i] + '"'); break; }
      if (squash(mine[i]) !== squash(web[i])) problems.push('output line ' + (i + 1) + ': you wrote "' + mine[i] + '", the website prints "' + web[i] + '"');
    }
    return problems;
  }
  const lr = leftRecursion(g) ? 'yes' : 'no';
  if (c['left-recursion'] && String(c['left-recursion']).toLowerCase() !== lr) problems.push('left-recursion: you wrote "' + c['left-recursion'] + '", the website has "' + lr + '"');
  const pw = pairwise(g);
  for (const line of lines(c.pairwise)) {
    const m = line.match(/^(.+?):\s*(pass|fail)$/i);
    if (!m) { problems.push('pairwise line "' + line + '": write it like  <a>: pass'); continue; }
    const p = pw.find(x => x.A === m[1].trim());
    const web = !p ? 'pass' : p.clash ? 'fail' : 'pass';
    if (m[2].toLowerCase() !== web) problems.push('pairwise ' + m[1].trim() + ': you wrote "' + m[2] + '", the website has "' + web + '"');
  }
  for (const line of lines(c.first)) {
    const m = line.match(/^(.+?)\s*->\s*(.+?):\s*\{(.*)\}\s*$/);
    if (!m) { problems.push('first line "' + line + '": write it like  <a> -> x <b>: { x }'); continue; }
    const A = m[1].trim(), choice = m[2].trim().replace(/\s+/g, ' ');
    if (!g.nts.includes(A)) { problems.push('first: ' + A + ' is not a nonterminal'); continue; }
    const opt = choicesOf(g, A).find(o => rText(o, true).replace(/\s+/g, ' ') === choice);
    if (!opt) { problems.push('first: ' + A + ' has no choice "' + choice + '"'); continue; }
    const web = [...g.F(opt).f].sort().join(',');
    const mine = m[3].split(',').map(x => x.trim()).filter(Boolean).sort().join(',');
    if (web !== mine) problems.push('FIRST(' + choice + '): you wrote { ' + mine.replace(/,/g, ', ') + ' }, the website has { ' + web.replace(/,/g, ', ') + ' }');
  }
  return problems;
}

function check(c) {
  const grammar = lines(c.grammar).join('\n');
  if (c.type === 'lr-trace') return checkLR(c, grammar);
  if (c.type === 'derivation' || c.type === 'ambiguity') return checkBNF(c, grammar);
  if (c.type === 'll-check' || c.type === 'rd-trace') return checkRD(c, grammar);
  return ['unknown type "' + c.type + '". Use lr-trace, derivation, ambiguity, ll-check, or rd-trace.'];
}

const files = listFiles(process.argv.slice(2));
if (!files.length) console.log('No case files found (looking for *.txt in tests/cases and tests/cases-private).');
let pass = 0, fail = 0, todo = 0;
for (const f of files) {
  const c = parseCase(fs.readFileSync(f, 'utf8'));
  const name = path.relative(ROOT, f);
  const missing = ['type', 'source', 'grammar'].filter(k => !c[k]);
  if (String(c.status || '').toLowerCase() === 'todo') {
    todo++;
    console.log('TODO  ' + name + '  (' + c.type + ', ' + (c.source || 'no source') + ') not solved yet');
    continue;
  }
  let problems;
  try { problems = missing.length ? ['missing field(s): ' + missing.join(', ')] : check(c); }
  catch (e) { problems = ['checker error: ' + e.message]; }
  if (problems.length) {
    fail++;
    console.log('FAIL  ' + name + '  (' + c.type + ', ' + (c.source || 'no source') + ')');
    for (const p of problems) console.log('      - ' + p);
  } else {
    pass++;
    console.log('PASS  ' + name + '  (' + c.type + ', ' + c.source + ')');
  }
}
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + todo + ' not solved yet, ' + files.length + ' total');
process.exitCode = fail ? 1 : 0;
