// SLR table construction and an LR parser that records every step.

export function buildLR(G, colOrder) {
  const P = G.prods;
  const isNT = s => s === G.aug || G.nts.includes(s);

  // closure of a list of items [rule, dot]
  const closure = kernel => {
    const items = kernel.map(x => x.slice());
    const seen = new Set(items.map(([p, d]) => p + '.' + d));
    for (let i = 0; i < items.length; i++) {
      const [p, d] = items[i];
      const X = P[p].rhs[d];
      if (X === undefined || !isNT(X)) continue;
      P.forEach((q, qi) => {
        if (q.lhs === X && !seen.has(qi + '.0')) {
          seen.add(qi + '.0');
          items.push([qi, 0]);
        }
      });
    }
    return items;
  };
  const keyOf = kernel => kernel.map(([p, d]) => p + '.' + d).sort().join('|');

  // LR(0) states. New states are numbered in the order they are found,
  // which gives the same numbers as the textbook tables.
  const states = [];
  const k0 = [[0, 0]];
  states.push({ kernel: k0, items: closure(k0), key: keyOf(k0), trans: {}, order: [] });
  for (let i = 0; i < states.length; i++) {
    const st = states[i];
    const symbols = [];
    for (const [p, d] of st.items) {
      const X = P[p].rhs[d];
      if (X !== undefined && !symbols.includes(X)) symbols.push(X);
    }
    for (const X of symbols) {
      const kernel = st.items.filter(([p, d]) => P[p].rhs[d] === X).map(([p, d]) => [p, d + 1]);
      const key = keyOf(kernel);
      let j = states.findIndex(s => s.key === key);
      if (j < 0) {
        j = states.length;
        states.push({ kernel, items: closure(kernel), key, trans: {}, order: [] });
      }
      st.trans[X] = j;
      st.order.push(X);
    }
  }

  // nullable, FIRST and FOLLOW sets
  const nullable = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of P) {
      if (!nullable.has(p.lhs) && p.rhs.every(s => nullable.has(s))) { nullable.add(p.lhs); changed = true; }
    }
  }
  const allNT = [G.aug, ...G.nts];
  const first = {}, follow = {};
  allNT.forEach(A => { first[A] = new Set(); follow[A] = new Set(); });
  const firstOf = s => (isNT(s) ? first[s] : new Set([s]));
  changed = true;
  while (changed) {
    changed = false;
    for (const p of P) {
      for (const s of p.rhs) {
        for (const t of firstOf(s)) if (!first[p.lhs].has(t)) { first[p.lhs].add(t); changed = true; }
        if (!nullable.has(s)) break;
      }
    }
  }
  follow[G.aug].add('$');
  changed = true;
  while (changed) {
    changed = false;
    for (const p of P) {
      for (let i = 0; i < p.rhs.length; i++) {
        const B = p.rhs[i];
        if (!isNT(B)) continue;
        let restCanBeEmpty = true;
        for (let j = i + 1; j < p.rhs.length; j++) {
          const s = p.rhs[j];
          for (const t of firstOf(s)) if (!follow[B].has(t)) { follow[B].add(t); changed = true; }
          if (!nullable.has(s)) { restCanBeEmpty = false; break; }
        }
        if (restCanBeEmpty) for (const t of follow[p.lhs]) if (!follow[B].has(t)) { follow[B].add(t); changed = true; }
      }
    }
  }

  // the table
  let termCols = (colOrder || []).filter(t => G.terms.includes(t));
  for (const t of G.terms) if (!termCols.includes(t)) termCols.push(t);
  termCols = termCols.concat(['$']);
  const action = states.map(() => ({}));
  const gotoT = states.map(() => ({}));
  const add = (i, t, a) => {
    const cell = action[i][t] || (action[i][t] = []);
    if (!cell.some(x => x.type === a.type && x.to === a.to && x.prod === a.prod)) cell.push(a);
  };
  states.forEach((st, i) => {
    for (const X of st.order) {
      const j = st.trans[X];
      if (isNT(X)) gotoT[i][X] = j;
      else add(i, X, { type: 's', to: j });
    }
    for (const [p, d] of st.items) {
      if (d !== P[p].rhs.length) continue;
      if (p === 0) add(i, '$', { type: 'acc' });
      else for (const t of follow[P[p].lhs]) add(i, t, { type: 'r', prod: p });
    }
  });
  const conflicts = [];
  states.forEach((_, i) => termCols.forEach(t => {
    const c = action[i][t];
    if (c && c.length > 1) conflicts.push({ state: i, tok: t, cell: c });
  }));
  return { states, action, goto: gotoT, first, follow, nullable, conflicts, termCols, ntCols: G.nts.slice(), isNT };
}

export const actLabel = a => (a.type === 's' ? 'S' + a.to : a.type === 'r' ? 'R' + a.prod : 'accept');
export const cellLabel = cell => (cell || []).map(actLabel).join(' / ');

// Run the parser and record every step. Each step keeps the stack and input
// position from just before it, so any step can be shown again.
export function simulate(G, T, tokens) {
  const input = tokens.concat(['$']);
  const nodes = [];
  const leafOf = [];
  tokens.forEach((t, i) => {
    const n = { id: nodes.length, sym: t, leaf: true, tok: i, at: Infinity };
    nodes.push(n);
    leafOf.push(n);
  });
  const leafOrder = [];
  const stack = [{ sym: null, state: 0, node: null }];
  let pos = 0;
  const steps = [];
  const snap = () => ({ stack: stack.map(e => ({ ...e })), pos });

  for (let guard = 0; guard < 500; guard++) {
    const s = stack[stack.length - 1].state;
    const a = input[pos];
    const cell = T.action[s][a] || [];
    const before = snap();
    const idx = steps.length;
    if (!cell.length) { steps.push({ kind: 'error', state: s, tok: a, before }); break; }
    if (cell.length > 1) { steps.push({ kind: 'conflict', state: s, tok: a, cell, before }); break; }
    const act = cell[0];
    if (act.type === 's') {
      const n = leafOf[pos];
      n.at = idx;
      leafOrder.push(n);
      stack.push({ sym: a, state: act.to, node: n.id });
      pos++;
      steps.push({ kind: 'shift', state: s, tok: a, to: act.to, label: 'S' + act.to, before });
    } else if (act.type === 'r') {
      const p = G.prods[act.prod];
      const k = p.rhs.length;
      const popped = stack.splice(stack.length - k, k);
      const exposed = stack[stack.length - 1].state;
      const g = T.goto[exposed][p.lhs];
      let kids = popped.map(e => e.node);
      if (k === 0) {
        const eps = { id: nodes.length, sym: 'ε', leaf: true, eps: true, at: idx };
        nodes.push(eps);
        leafOrder.push(eps);
        kids = [eps.id];
      }
      const parent = { id: nodes.length, sym: p.lhs, leaf: false, kids, at: idx };
      nodes.push(parent);
      stack.push({ sym: p.lhs, state: g, node: parent.id });
      steps.push({ kind: 'reduce', state: s, tok: a, prod: act.prod, k, popped, exposed, goto: g, node: parent.id, label: 'R' + act.prod, before });
    } else {
      steps.push({ kind: 'accept', state: s, tok: a, label: 'accept', before });
      break;
    }
  }
  for (const n of leafOf) if (!leafOrder.includes(n)) leafOrder.push(n);

  // Tree layout: leaves left to right, parents centered over their children.
  leafOrder.forEach((n, i) => { n.x = i; n.level = 0; });
  for (const n of nodes) {
    if (n.leaf) continue;
    const ks = n.kids.map(id => nodes[id]);
    n.x = (ks[0].x + ks[ks.length - 1].x) / 2;
    n.level = 1 + Math.max(...ks.map(c => c.level));
  }
  const last = steps[steps.length - 1];
  return { steps, nodes, input, leafCount: leafOrder.length, result: last.kind, final: last.before };
}

export const stepLabel = st => (st.kind === 'error' ? 'error' : st.kind === 'conflict' ? 'conflict' : st.label);
export const stackTokens = stack => stack.flatMap((e, i) => (i === 0 ? [String(e.state)] : [e.sym, String(e.state)]));
export const stackText = stack => stack.map((e, i) => (i === 0 ? String(e.state) : e.sym + e.state)).join(' ');

// ---------- random practice strings ----------
function shortestLengths(G, T) {
  const len = {};
  [G.aug, ...G.nts].forEach(A => { len[A] = 1e9; });
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of G.prods) {
      const s = p.rhs.reduce((a, x) => a + (T.isNT(x) ? len[x] : 1), 0);
      if (s < len[p.lhs]) { len[p.lhs] = s; changed = true; }
    }
  }
  return len;
}

export function randomSentence(G, T, maxLen = 9) {
  const len = shortestLengths(G, T);
  if (len[G.start] >= 1e9) return null;
  const cost = p => p.rhs.reduce((a, x) => a + (T.isNT(x) ? len[x] : 1), 0);
  for (let tries = 0; tries < 60; tries++) {
    const out = [];
    let tooLong = false;
    const expand = (A, depth) => {
      if (out.length > maxLen + 4) { tooLong = true; return; }
      const rules = G.prods.filter(p => p.lhs === A);
      const pick = depth > 2 + Math.random() * 4
        ? rules.reduce((b, q) => (cost(q) < cost(b) ? q : b))
        : rules[Math.floor(Math.random() * rules.length)];
      for (const s of pick.rhs) {
        if (tooLong) return;
        if (T.isNT(s)) expand(s, depth + 1);
        else out.push(s);
      }
    };
    expand(G.start, 0);
    if (!tooLong && out.length >= 1 && out.length <= maxLen) return out;
  }
  return null;
}

// About half the time, break a good sentence so the parser ends in an error.
export function randomString(G, T) {
  if (T.conflicts.length) return null;
  const wantGood = Math.random() < 0.55;
  for (let tries = 0; tries < 50; tries++) {
    const s = randomSentence(G, T);
    if (!s) return null;
    if (wantGood) return s;
    const m = s.slice();
    const kind = Math.floor(Math.random() * 3);
    const i = Math.floor(Math.random() * m.length);
    const t = G.terms[Math.floor(Math.random() * G.terms.length)];
    if (kind === 0 && m.length > 1) m.splice(i, 1);
    else if (kind === 1) m.splice(i, 0, t);
    else if (m.length > 1 && i < m.length - 1) [m[i], m[i + 1]] = [m[i + 1], m[i]];
    else m.push(t);
    if (simulate(G, T, m).result === 'error') return m;
  }
  return randomSentence(G, T);
}
