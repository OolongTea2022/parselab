import gsap from 'gsap';
import { reducedMotion, esc } from './anim.js';

// The "thinking" panel: the parts of one step (for LR: Look, Find, Decide, Do), one sentence,
// and a place for Predict-mode questions.
export function createReasonPanel(host, names = ['Look', 'Find', 'Decide', 'Do']) {
  host.innerHTML = `
    <div class="phases" role="list">
      ${names.map((n, i) => `<span class="ph" role="listitem"><i>${i + 1}</i>${n}</span>`).join('')}
      <span class="score" hidden></span>
    </div>
    <div class="say" aria-live="polite"></div>
    <div class="quiz" hidden></div>`;
  const phases = [...host.querySelectorAll('.ph')];
  const sayEl = host.querySelector('.say');
  const quizEl = host.querySelector('.quiz');
  const scoreEl = host.querySelector('.score');
  let score = { right: 0, total: 0 };

  function say(i, html) {
    phases.forEach((p, j) => {
      p.classList.toggle('on', j === i);
      p.classList.toggle('done', i >= 0 && j < i);
    });
    if (html === undefined) return;
    sayEl.innerHTML = html;
    if (!reducedMotion) gsap.fromTo(sayEl, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out' });
  }

  function showScore(on) {
    scoreEl.hidden = !on;
    scoreEl.textContent = 'Score ' + score.right + ' / ' + score.total;
  }

  // Ask a question. Resolves with the pick when the student is ready to see the animation.
  // options: strings, or { v, html } when the button needs markup. correct: one value or a list.
  // rightNote(pick): optional extra words after "Right."
  function ask({ prompt, options, correct, whyWrong, columns, rightNote, goLabel = 'Show me' }) {
    return new Promise(resolve => {
      const opts = options.map(o => (typeof o === 'string' ? { v: o, html: esc(o) } : o));
      const isRight = v => (Array.isArray(correct) ? correct.includes(v) : v === correct);
      quizEl.hidden = false;
      quizEl.innerHTML = '<p class="q">' + prompt + '</p><div class="opts' + (columns ? ' col' : '') + '">' +
        opts.map(o => '<button type="button" data-o="' + esc(o.v) + '">' + o.html + '</button>').join('') +
        '</div><div class="fb"></div>';
      const buttons = [...quizEl.querySelectorAll('.opts button')];
      buttons[0].focus({ preventScroll: true });
      buttons.forEach(b => b.addEventListener('click', () => {
        const pick = b.dataset.o;
        const right = isRight(pick);
        score.total++;
        if (right) score.right++;
        showScore(true);
        buttons.forEach(x => {
          x.disabled = true;
          if (isRight(x.dataset.o)) x.classList.add('right');
        });
        const fb = quizEl.querySelector('.fb');
        if (right) {
          const note = rightNote ? rightNote(pick) : '';
          fb.innerHTML = '<b class="ok">Right.</b>' + (note ? ' ' + note : '');
          gsap.delayedCall(note ? 1.8 : 0.7, () => { quizEl.hidden = true; resolve(pick); });
        } else {
          b.classList.add('wrong');
          fb.innerHTML = '<b class="e">Not quite.</b> ' + whyWrong(pick) +
            '<div class="row"><button class="btn primary" type="button">' + goLabel + '</button></div>';
          const go = fb.querySelector('button');
          go.focus({ preventScroll: true });
          go.addEventListener('click', () => { quizEl.hidden = true; resolve(null); });
        }
      }));
    });
  }

  function hideQuiz() { quizEl.hidden = true; quizEl.innerHTML = ''; }
  function resetScore() { score = { right: 0, total: 0 }; showScore(false); }

  return { say, ask, hideQuiz, showScore, resetScore };
}
