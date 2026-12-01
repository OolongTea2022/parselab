import { wait, stopAll } from './anim.js';

const CANCEL = Symbol('cancel');

// Runs a list of steps one at a time.
//   total()          how many steps there are
//   render(k)        draw the state after k steps, with no animation
//   play(k, guard)   animate step k (going from state k to k + 1). Wrap every await in guard(...),
//                    so Back or Reset can stop the step in the middle.
//   update(info)     refresh buttons: { k, n, playing }
//   canSkip()        may Next jump to the end of a step that is still playing? (not while a question waits)
export function createStepper({ total, render, play, update, canSkip }) {
  let k = 0, run = 0, busy = false, playing = false;

  function show(at) {
    k = Math.max(0, Math.min(at, total()));
    render(k);
    update({ k, n: total(), playing });
  }
  function cancel() {
    run++;
    busy = false;
    stopAll();
  }
  async function next() {
    // Next during a step: finish it at once, so a quick second click is never lost.
    if (busy) { if (!playing && canSkip && canSkip()) { cancel(); show(k + 1); } return; }
    if (k >= total()) return;
    busy = true;
    const my = ++run;
    const guard = async p => { const v = await p; if (my !== run) throw CANCEL; return v; };
    try {
      await guard(play(k, guard));
      await guard(wait(0.2));
    } catch (e) {
      if (e === CANCEL) return;
      busy = false;
      throw e;
    }
    busy = false;
    show(k + 1);
  }
  async function playAll() {
    if (playing) { playing = false; cancel(); show(k); return; }
    playing = true;
    update({ k, n: total(), playing });
    while (playing && k < total()) {
      const before = k;
      await next();
      if (k === before) break;
      if (playing) await wait(0.45);
    }
    playing = false;
    update({ k, n: total(), playing });
  }
  const stop = at => { cancel(); playing = false; show(at); };
  return {
    show,
    next,
    playAll,
    back: () => stop(k - 1),
    reset: () => stop(0),
    jump: i => stop(i),
    cancel: () => { cancel(); playing = false; },
    get k() { return k; },
    get busy() { return busy; },
  };
}
