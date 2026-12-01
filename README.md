# ParseLab

A study website for a Programming Languages course. Live site: https://oolongtea2022.github.io/parselab/

Three topics, each with Watch (every step and why), Predict (guess the next step) and Practice (exam-style, checked line by line):

- **BNF & Derivations**: leftmost and rightmost derivations, parse trees, ambiguity.
- **Recursive Descent**: the parser's code runs line by line; FIRST sets and the pairwise disjointness test.
- **LR Parsing**: SLR table and parse trace, in three views (Blocks, Tower, Map).

Each grammar menu shows where an example comes from: the course slides (with page), the midterm, or made for ParseLab. Any grammar you type in works too.

## Run it

```
npm install
npm run dev      # local server
npm run build    # static site in dist/
npm run check    # check the hand-solved cases in tests/cases/
```

Built with Vite, GSAP, three.js and dagre. Pushing to `main` deploys to GitHub Pages (`.github/workflows/deploy.yml`).
