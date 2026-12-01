// Grammars for the recursive-descent page (EBNF). strings: inputs to try.
export const PRESETS = [
  {
    id: 'text', src: { kind: 'slides', ref: 'Ch. 4, p.21–28', change: 'int_constant is written int.' }, book: { '( sum + 47 ) / total': 'Ch. 4, p.28' }, title: 'Textbook expression grammar (EBNF)',
    note: 'The recursive-descent example from Chapter 4, with the same token codes as the textbook trace.',
    text: "<expr> -> <term> { ( + | - ) <term> }\n<term> -> <factor> { ( * | / ) <factor> }\n<factor> -> id | int | '(' <expr> ')'",
    strings: ['( sum + 47 ) / total', 'a * b + c', 'a + * b'],
  },
  {
    id: 'leftrec', src: { kind: 'ours', ref: 'Idea from Ch. 4, p.29', change: 'A short version of the BNF grammar on Ch. 3, p.20, with + only.' }, title: 'Left-recursive grammar',
    note: 'Works for LR, but recursive descent calls expr() forever. Open Grammar check for the fix.',
    text: '<expr> -> <expr> + <term> | <term>\n<term> -> id | int',
    strings: ['a + b'],
  },
  {
    id: 'leftfix', src: { kind: 'ours', ref: 'Method from Ch. 4, p.29', change: 'The left-recursive grammar above, fixed with the p.29 method.' }, title: 'Left recursion removed (slides method)',
    note: 'The fix from the slides: A → β A′ and A′ → α A′ | ε.',
    text: "<expr> -> <term> <expr'>\n<expr'> -> + <term> <expr'> | ε\n<term> -> id | int",
    strings: ['a + b + 3', 'a'],
  },
  {
    id: 'factor', src: { kind: 'slides', ref: 'Ch. 4, p.32', change: 'A small <index> in place of <expression>.' }, title: 'Needs left factoring',
    note: 'From the slides. Both choices start with id, so one token of lookahead is not enough.',
    text: "<variable> -> id | id '[' <index> ']'\n<index> -> id | int",
    strings: ['x [ 5 ]', 'x'],
  },
  {
    id: 'pass', src: { kind: 'slides', ref: 'Ch. 4, p.31', change: 'B → d added: the slide gives no rule for B.' }, title: 'Pairwise test: passes',
    note: 'From the slides: A → a | bB | cAb. Every choice starts with a different token.',
    text: '<A> -> a | b <B> | c <A> b\n<B> -> d',
    strings: ['c a b', 'b d', 'c c a b b'],
  },
];
