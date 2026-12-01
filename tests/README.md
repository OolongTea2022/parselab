# Test cases

Each test case is one example from the course (slides, board, homework, or exam),
solved **by hand**. The checker compares your answer with what ParseLab computes.
If they don't match, either the hand answer or the website is wrong, and we find out which.

- Public cases go in `tests/cases/`.
- Anything that should not be public goes in `tests/cases-private/`.
  That folder is ignored by git.
- One case per file. Name files like `lr-01.txt`, `deriv-03.txt`, `ll-02.txt`.
- Run the checker: `npm run check` (plain Node, no browser needed)

## File format

A file is a list of fields. A field is `name: value` on one line, or `name:` followed by
indented lines. Lines starting with `#` are comments.

Every case needs `type`, `source`, and `grammar`.
A case that is not solved yet has the line `status: todo`. The checker skips it.
When you have solved it by hand, fill in the answer and delete that line.
Write grammars the same way as on the website: one rule per line, `->` and `|`,
spaces between symbols. For recursive-descent cases you can use EBNF (`{ }`, `[ ]`, `( | )`).

The examples below only show the format. They use tiny made-up grammars.

### 1. LR trace (`type: lr-trace`)

```
type: lr-trace
source: Board, class 7
grammar:
  S -> ( S ) | x
input: ( x )
trace:
  0          | ( x ) $ | S2
  0 (2       | x ) $   | S3
  0 (2 x3    | ) $     | R2
  0 (2 S4    | ) $     | S5
  0 (2 S4 )5 | $       | R1
  0 S1       | $       | accept
result: accept
```

- `trace` rows are `stack | input | action`, the same columns as the exam.
- Actions: `S3`, `R2`, `accept`, `error`.
- `result` is `accept` or `error`.
- Optional: if the source gives an LR table, copy it in a `table:` field.
  The checker then also checks that the website builds the same table:

```
table:
  state | ( | ) | x | $      | S
  0     | S2 |   | S3 |       | 1
  1     |    |   |    | accept |
```

### 2. Derivation (`type: derivation`)

```
type: derivation
source: Chapter 3 slides
order: leftmost
grammar:
  <s> -> <a> <b>
  <a> -> x
  <b> -> y
sentence: x y
steps:
  <s>
  => <a> <b>
  => x <b>
  => x y
```

- `order` is `leftmost` or `rightmost`.
- Write every line of the derivation, starting with the start symbol.

### 3. Ambiguity (`type: ambiguity`)

```
type: ambiguity
source: Chapter 3 slides
grammar:
  <e> -> <e> - <e> | 1 | 2
sentence: 1 - 2 - 1
answer: ambiguous
```

- `answer` is `ambiguous` (two or more parse trees) or `one tree`.

### 4. Grammar check for recursive descent (`type: ll-check`)

```
type: ll-check
source: Chapter 4 slides
grammar:
  <a> -> x <b> | y
  <b> -> z
left-recursion: no
pairwise:
  <a>: pass
first:
  <a> -> x <b>: { x }
  <a> -> y: { y }
```

- `left-recursion` is `yes` or `no`.
- `pairwise` lists every nonterminal that has more than one choice, with `pass` or `fail`.
- `first` is optional: the FIRST set of each choice.

### 5. Recursive-descent trace (`type: rd-trace`)

```
type: rd-trace
source: Chapter 4 slides
grammar:
  <e> -> <t> { + <t> }
  <t> -> id | int
input: a + 1
output:
  Next token is: 11  Next lexeme is a
  Enter <e>
  Enter <t>
  Next token is: 21  Next lexeme is +
  Exit <t>
  ...
```

- Copy the printed output line by line. Spaces don't matter.
