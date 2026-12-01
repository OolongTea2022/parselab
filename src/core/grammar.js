// Read a BNF grammar written as text, like:
//   E -> E + T | T
//   T -> id
// Nonterminals are the symbols on the left side of a rule. Everything else is a terminal.

function splitRightSide(alt, nonterminals) {
  const text = alt.trim();
  if (text === '' || text === 'ε' || text === 'epsilon' || text === 'λ') return [];
  const raw = text.match(/<[^>]+>|\S+/g) || [];
  const out = [];
  for (const tok of raw) {
    if (tok === 'ε' || tok === 'epsilon') continue;
    if (nonterminals.includes(tok) || tok.length === 1 || tok.startsWith('<')) {
      out.push(tok);
      continue;
    }
    // Glued symbols like "aSb" or "(E)": split them when they contain a one-letter nonterminal.
    const hasNonterminal = [...tok].some(ch => nonterminals.includes(ch));
    if (hasNonterminal) out.push(...tok);
    else out.push(tok);
  }
  return out;
}

export function parseGrammar(text) {
  const entries = [];
  let lastLhs = null;
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    if (line.startsWith('|')) {
      if (!lastLhs) return { error: 'A line starts with "|" but there is no rule above it.' };
      entries.push({ lhs: lastLhs, rhs: line.slice(1) });
      continue;
    }
    const arrow = line.match(/->|→|::=/);
    if (!arrow) return { error: 'I can\'t find an arrow (->) in "' + line + '".' };
    const lhs = line.slice(0, arrow.index).trim();
    if (!lhs || /\s/.test(lhs)) return { error: 'The left side must be one symbol: "' + line + '".' };
    lastLhs = lhs;
    entries.push({ lhs, rhs: line.slice(arrow.index + arrow[0].length) });
  }
  if (!entries.length) return { error: 'Type at least one rule, like  S -> a S b' };

  const nts = [];
  for (const e of entries) if (!nts.includes(e.lhs)) nts.push(e.lhs);

  const prods = [];
  for (const e of entries) {
    for (const alt of e.rhs.split('|')) prods.push({ lhs: e.lhs, rhs: splitRightSide(alt, nts) });
  }
  const terms = [];
  for (const p of prods) for (const s of p.rhs) if (!nts.includes(s) && !terms.includes(s)) terms.push(s);
  if (terms.includes('$')) return { error: '"$" is the end marker. Please don\'t use it in rules.' };
  if (!terms.length) return { error: 'The grammar has no terminals.' };

  // Add the start rule S' -> S. It is rule 0.
  const start = nts[0];
  let aug = start + "'";
  while (nts.includes(aug)) aug += "'";
  prods.unshift({ lhs: aug, rhs: [start] });

  const warnings = [];
  for (const t of terms) {
    if (/^[A-Z]$/.test(t) || /^<.+>$/.test(t)) warnings.push('"' + t + '" has no rule, so it is treated as a terminal.');
  }
  return { prods, nts, terms, start, aug, warnings, text };
}

// Show a symbol nicely (S' becomes S′).
export function showSymbol(G, s) {
  return s === G.aug ? G.start + '′' : s;
}

// "S → a · S b" style text for rule p, with an optional dot position.
export function ruleText(G, p, dot) {
  const rhs = G.prods[p].rhs.map(s => showSymbol(G, s));
  if (dot !== undefined) rhs.splice(dot, 0, '·');
  return showSymbol(G, G.prods[p].lhs) + ' → ' + (rhs.length ? rhs.join(' ') : 'ε');
}

// Split typed input like "id+id*id" into the grammar's terminals.
export function tokenize(G, str) {
  const terms = [...G.terms].sort((a, b) => b.length - a.length);
  const out = [];
  let i = 0;
  const end = str.trimEnd().length;
  while (i < str.length) {
    if (/\s/.test(str[i])) { i++; continue; }
    if (str[i] === '$' && i === end - 1) { i++; continue; }
    const m = terms.find(t => str.startsWith(t, i));
    if (!m) return { error: '"' + str[i] + '" is not a terminal here. Terminals: ' + G.terms.join('  ') };
    out.push(m);
    i += m.length;
  }
  return { tokens: out };
}
