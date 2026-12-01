import gsap from 'gsap';

// Some animations run on lists that can be empty (no clash, no wrong answer). That is fine, so no warning.
gsap.config({ nullTargetWarn: false });

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// A pause that follows the global speed setting.
export const wait = s => new Promise(r => gsap.delayedCall(s, r));

// Run a tween and wait for it to finish.
export const tween = (target, vars) => new Promise(r => gsap.to(target, { ...vars, onComplete: r }));
export const tweenFrom = (target, from, to) => new Promise(r => gsap.fromTo(target, from, { ...to, onComplete: r }));

// Stop every running animation. Promises that were waiting on them never finish,
// so the step that started them stops right there.
export function stopAll() {
  gsap.globalTimeline.getChildren(true, true, true).forEach(t => t.kill());
}

export function setSpeed(v) {
  gsap.globalTimeline.timeScale(reducedMotion ? 20 : v);
}

export const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const NS = 'http://www.w3.org/2000/svg';
export function svgEl(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
