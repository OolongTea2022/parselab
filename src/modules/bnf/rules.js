import { esc } from '../../ui/anim.js';

// The grammar as the slides write it: one line per left side, choices split by |.
// Every choice is a .alt[data-p] with its rule number, so it can be marked and clicked.
export function rulesHTML(G, isNT) {
  return G.nts.map(A => {
    const alts = G.prods.map((p, i) => i).filter(i => i > 0 && G.prods[i].lhs === A);
    return '<li data-lhs="' + esc(A) + '"><span class="lhs">' + esc(A) + '</span><span class="ar">→</span>' +
      alts.map(pi => {
        const rhs = G.prods[pi].rhs;
        return '<span class="alt" data-p="' + pi + '"><sup>' + pi + '</sup>' +
          (rhs.length ? rhs.map(s => '<span class="rs' + (isNT(s) ? ' nt' : '') + '">' + esc(s) + '</span>').join('') : '<span class="rs eps">ε</span>') +
          '<i class="mark"></i></span>';
      }).join('<span class="bar">|</span>') + '</li>';
  }).join('');
}
