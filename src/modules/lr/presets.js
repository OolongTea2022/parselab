export const PRESETS = [
  {
    id: 'exam', src: { kind: 'exam', ref: 'Oct 15' }, book: { 'a b b a b': 'Midterm' },
    title: 'Midterm grammar',
    note: 'S → a S b | b. The table matches the one on the midterm.',
    text: 'S -> a S b\nS -> b',
    strings: ['a b b', 'a a b b b', 'a b b a b', 'a b b b'],
  },
  {
    id: 'expr', src: { kind: 'slides', ref: 'Ch. 4, p.44', info: 'The slide shows only the table. The rules are the ones from the textbook. The slide has one typo: in row 0, S4 should be under ( and not under *.' },
    title: 'Textbook expression grammar',
    note: 'The LR example from Chapter 4. Watch how * is reduced before +.',
    text: 'E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id',
    cols: ['id', '+', '*', '(', ')'],
    strings: ['id + id * id', 'id * ( id + id )', 'id + * id'],
  },
  {
    id: 'list', src: { kind: 'ours', ref: 'Made for ParseLab' },
    title: 'Comma list',
    note: 'Left recursion breaks recursive descent, but LR handles it with a short stack.',
    text: 'L -> L , x | x',
    strings: ['x , x , x', 'x', 'x , , x'],
  },
  {
    id: 'amb', src: { kind: 'ours', ref: 'Made for ParseLab' },
    title: 'Ambiguous grammar',
    note: 'An ambiguous grammar gives a conflict: one cell holds two moves.',
    text: 'E -> E + E | id',
    strings: ['id + id + id', 'id + id'],
  },
];
