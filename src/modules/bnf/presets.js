// Grammars for the BNF page. strings: sentences to try (tokens split by spaces).
export const PRESETS = [
  {
    id: 'stmts', src: { kind: 'slides', ref: 'Ch. 3, p.11–12' }, book: { 'a = b + const': 'Ch. 3, p.12' }, title: 'Assignment grammar',
    note: 'The example derivation from the Chapter 3 slides: a = b + const.',
    text: '<program> -> <stmts>\n<stmts> -> <stmt> | <stmt> ; <stmts>\n<stmt> -> <var> = <expr>\n<var> -> a | b | c | d\n<expr> -> <term> + <term> | <term> - <term>\n<term> -> <var> | const',
    strings: ['a = b + const', 'b = c - d', 'a = b + const ; c = const - d'],
  },
  {
    id: 'amb', src: { kind: 'slides', ref: 'Ch. 3, p.16' }, book: { 'const - const / const': 'Ch. 3, p.16' }, title: 'Ambiguous expression grammar',
    note: 'From the slides. Open the Ambiguity tab: one sentence has two trees.',
    text: '<expr> -> <expr> <op> <expr> | const\n<op> -> / | -',
    strings: ['const - const / const', 'const - const'],
  },
  {
    id: 'unamb', src: { kind: 'slides', ref: 'Ch. 3, p.17' }, book: { 'const - const / const': 'Ch. 3, p.17' }, title: 'Unambiguous version (precedence)',
    note: 'The fix from the slides. / sits lower in the tree, so it is done first.',
    text: '<expr> -> <expr> - <term> | <term>\n<term> -> <term> / const | const',
    strings: ['const - const / const', 'const / const - const'],
  },
  {
    id: 'num', src: { kind: 'ours', ref: 'Idea from Ch. 3, p.16–18', change: 'Numbers in place of const, so the two trees give different answers.' }, title: 'Ambiguous, with numbers',
    note: 'Two trees for 8 - 4 - 2, and they compute different answers.',
    text: '<expr> -> <expr> - <expr> | 8 | 4 | 2',
    strings: ['8 - 4 - 2', '8 - 2'],
  },
  {
    id: 'assoc', src: { kind: 'ours', ref: 'Idea from Ch. 3, p.18', change: 'The p.18 fix, with - and numbers in place of + and const.' }, title: 'Left-associative, with numbers',
    note: 'Only one tree, and it computes (8 - 4) - 2.',
    text: '<expr> -> <expr> - <num> | <num>\n<num> -> 8 | 4 | 2',
    strings: ['8 - 4 - 2'],
  },
];
