import { createReasonPanel } from './reason.js';
import { setSpeed, esc } from './anim.js';

export const store = {
  get(k, d) { try { return localStorage.getItem('parselab.' + k) || d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('parselab.' + k, v); } catch (e) { /* storage may be blocked */ } },
};

// The frame every topic page shares: title and view picker, grammar and input bar, modes,
// step controls, the reasoning panel and the stage. The topic module fills the stage and
// answers the hooks:
//   grammar(text, preset) -> { error } or { warn }   use a new grammar
//   input(str)            -> { error } or {}          use a new input string
//   sample()              -> string or null           a good input for a new grammar
//   random()              -> { s } or { error }       a random input (good or bad)
//   mode(id), view(id), next(), back(), reset(), play()
// Where a preset comes from: the course slides, the midterm, or made for ParseLab.
const SRC = {
  slides: { badge: 'Slides', group: 'From the course slides', tip: 'From the course slides' },
  exam: { badge: 'Midterm', group: 'From the midterm', tip: 'From the midterm' },
  ours: { badge: 'ParseLab', group: 'Made for ParseLab', tip: 'Written for ParseLab, not from the slides' },
};
const srcOf = p => (p && p.src) || { kind: 'ours', ref: 'Made for ParseLab' };
export function srcBadge(p, withRef = true) {
  const s = srcOf(p);
  return '<span class="src-badge ' + s.kind + '">' + SRC[s.kind].badge + (withRef && s.kind !== 'ours' ? ' · ' + esc(s.ref) : '') + '</span>';
}
// First rules of a grammar, short, for the menu.
const rulePreview = text => {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  return lines.slice(0, 2).map(l => '<span>' + esc(l) + '</span>').join('') + (lines.length > 2 ? '<span class="more">+ ' + (lines.length - 2) + ' more rule' + (lines.length > 3 ? 's' : '') + '</span>' : '');
};
function pickerMenu(presets) {
  let h = '';
  for (const kind of ['slides', 'exam', 'ours']) {
    const list = presets.filter(p => srcOf(p).kind === kind);
    if (!list.length) continue;
    h += '<div class="gp-group" role="group" aria-label="' + SRC[kind].group + '"><div class="gp-gh"><span class="gp-dot ' + kind + '"></span>' + SRC[kind].group + '</div>';
    h += list.map(p => {
      const s = srcOf(p);
      return '<button type="button" role="option" class="gp-opt" data-id="' + p.id + '" aria-selected="false">' +
        '<span class="gp-row"><b>' + esc(p.title) + '</b>' + (kind !== 'ours' ? '<span class="src-badge ' + kind + '">' + esc(s.ref) + '</span>' : (s.ref !== 'Made for ParseLab' ? '<span class="gp-idea">' + esc(s.ref) + '</span>' : '')) + '</span>' +
        '<span class="gp-rule">' + rulePreview(p.text) + '</span>' +
        (s.change ? '<span class="gp-change">' + (kind === 'ours' ? '' : 'Changed: ') + esc(s.change) + '</span>' : '') +
        (s.info ? '<span class="gp-change">' + esc(s.info) + '</span>' : '') +
        '</button>';
    }).join('') + '</div>';
  }
  h += '<div class="gp-group"><button type="button" role="option" class="gp-opt gp-own" data-id="custom" aria-selected="false"><span class="gp-row"><b>Your own grammar…</b></span><span class="gp-change">Type any rules and try them in every mode.</span></button></div>';
  return h;
}

export function createWorkbench(page, opt) {
  const views = opt.views || [];
  page.innerHTML = `
    <section class="head">
      <div>
        <h1>${opt.title}</h1>
        <p class="lede">${opt.lede}</p>
      </div>
      ${views.length > 1 ? `<div class="viewpick" role="group" aria-label="View">
        ${views.map(v => `<button type="button" data-view="${v.id}" title="${v.tip}"><b>${v.name}</b><span>${v.tip}</span></button>`).join('')}
      </div>` : ''}
    </section>
    <section class="toolbar">
      <div class="tool grammar">
        <span class="tlabel" id="glab">Grammar</span>
        <div class="gpick" id="gpick">
          <button type="button" class="gp-btn" id="gsel" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="glab gsel"></button>
          <div class="gp-menu" id="gmenu" role="listbox" aria-labelledby="glab" hidden>${pickerMenu(opt.presets)}</div>
        </div>
        <button class="linkbtn" id="gedit" type="button">Edit rules</button>
      </div>
      <div class="tool inputs">
        <span class="tlabel">${opt.inputLabel || 'Input'}</span>
        <div class="chips" id="chips"></div>
        <input type="text" id="sin" placeholder="${opt.inputPlaceholder || 'type tokens…'}" aria-label="Your own input">
        <button class="btn sm" id="suse" type="button">Use</button>
        ${opt.hooks.random ? '<button class="btn sm" id="srand" type="button" title="A random input. It may or may not be in the language.">Random</button>' : ''}
      </div>
      <div class="tool modes" role="tablist" aria-label="Mode">
        ${opt.modes.map(m => `<button role="tab" type="button" data-mode="${m.id}" title="${m.tip || ''}">${m.label}</button>`).join('')}
      </div>
    </section>
    <section class="editbox" id="editbox" hidden>
      <textarea id="gtext" spellcheck="false" aria-label="Grammar rules"></textarea>
      <div class="edithelp">
        <p>${opt.editHelp}</p>
        <button class="btn primary sm" id="gbuild" type="button">${opt.buildLabel || 'Use these rules'}</button>
        <div id="gmsg"></div>
      </div>
    </section>
    <p class="note" id="gnote"></p>
    <section class="controls" id="controls">
      <button class="btn" id="breset" type="button">Reset</button>
      <button class="btn" id="bback" type="button">Back</button>
      <button class="btn" id="bplay" type="button">Play all</button>
      <button class="btn primary" id="bnext" type="button">Next step</button>
      <span class="seg" role="group" aria-label="Speed">
        <button type="button" data-speed="0.6">Slow</button><button type="button" data-speed="1">Normal</button><button type="button" data-speed="1.7">Fast</button>
      </span>
      <span class="extra" id="cextra"></span>
      <span class="count" id="count"></span>
    </section>
    <section class="reason panel" id="reason"></section>
    <section class="stage" id="stage"></section>`;
  const $ = s => page.querySelector(s);
  const $$ = s => [...page.querySelectorAll(s)];
  const hooks = opt.hooks;
  const key = opt.key;
  const reason = createReasonPanel($('#reason'), opt.phases);

  let presetId = store.get(key + '.grammar', opt.presets[0].id);
  if (!opt.presets.some(p => p.id === presetId)) presetId = opt.presets[0].id;
  let mode = store.get(key + '.mode', opt.modes[0].id);
  if (!opt.modes.some(m => m.id === mode)) mode = opt.modes[0].id;
  let view = views.length ? store.get(key + '.view', views[0].id) : null;
  if (views.length && !views.some(v => v.id === view)) view = views[0].id;
  let custom = null, current = '';

  const preset = () => opt.presets.find(p => p.id === presetId);
  function renderChips() {
    const p = preset();
    const list = p ? p.strings.slice() : [];
    if (custom !== null && !list.includes(custom)) list.push(custom);
    const book = (p && p.book) || {};
    $('#chips').innerHTML = list.map(s => `<button type="button" aria-pressed="${s === current}" data-s="${esc(s)}"${book[s] ? ` class="from-book" title="From ${esc(book[s])}"` : ''}>${esc(s)}${book[s] ? `<i class="chip-src">${esc(book[s].replace(/^Ch\. \d, /, ''))}</i>` : ''}</button>`).join('');
  }
  function setNote(html) { $('#gnote').innerHTML = html; }
  // The picker button shows the grammar in use and where it comes from.
  function showPicked(id) {
    const p = opt.presets.find(x => x.id === id);
    $('#gsel').innerHTML = p
      ? '<span class="gp-cur"><b>' + esc(p.title) + '</b>' + srcBadge(p) + '</span><span class="gp-car" aria-hidden="true"></span>'
      : '<span class="gp-cur"><b>Your own grammar</b><span class="src-badge own">Yours</span></span><span class="gp-car" aria-hidden="true"></span>';
    $$('.gp-opt').forEach(o => o.setAttribute('aria-selected', String(o.dataset.id === id)));
  }
  const menuOpen = () => !$('#gmenu').hidden;
  function openMenu(on) {
    $('#gmenu').hidden = !on;
    $('#gsel').setAttribute('aria-expanded', String(on));
    if (on) {
      // keep the menu inside the screen
      const m = $('#gmenu');
      m.style.left = '0px';
      const r = m.getBoundingClientRect();
      if (r.right > window.innerWidth - 12) m.style.left = Math.min(0, window.innerWidth - 12 - r.right) + 'px';
      const cur = $('.gp-opt[aria-selected="true"]') || $('.gp-opt');
      cur.focus({ preventScroll: true });
      cur.scrollIntoView({ block: 'nearest' });
    }
  }
  function pick(id) {
    openMenu(false);
    $('#gsel').focus({ preventScroll: true });
    if (id === 'custom') {
      presetId = 'custom';
      showPicked('custom');
      $('#editbox').hidden = false;
      setNote('Write your own rules, then press <b>' + (opt.buildLabel || 'Use these rules') + '</b>.');
      $('#gtext').focus();
    } else loadPreset(id);
  }
  function useGrammar(text, p) {
    const r = hooks.grammar(text, p);
    if (r.error) { $('#gmsg').innerHTML = '<div class="alert bad">' + esc(r.error) + '</div>'; $('#editbox').hidden = false; return false; }
    $('#gtext').value = text;
    $('#gmsg').innerHTML = r.warn || '';
    return true;
  }
  // Use an input string. fromUser: typed or random, so it is kept as an extra chip.
  function useInput(str, fromUser) {
    const r = hooks.input(str);
    if (r && r.error) { setNote('<span class="e">' + esc(r.error) + '</span>'); return false; }
    if (fromUser) custom = str;
    current = str;
    renderChips();
    return true;
  }
  function loadPreset(id) {
    presetId = id;
    store.set(key + '.grammar', id);
    const p = preset();
    showPicked(id);
    setNote(srcBadge(p) + ' ' + esc(p.note) + (srcOf(p).change ? ' <span class="note-change">' + (srcOf(p).kind === 'ours' ? '' : 'Changed from the slide: ') + esc(srcOf(p).change) + '</span>' : '') + (srcOf(p).info ? ' <span class="note-change">' + esc(srcOf(p).info) + '</span>' : ''));
    custom = null;
    if (useGrammar(p.text, p)) useInput(p.strings[0], false);
  }
  function setMode(m) {
    mode = m;
    store.set(key + '.mode', m);
    $$('.modes [data-mode]').forEach(x => x.setAttribute('aria-selected', String(x.dataset.mode === m)));
    page.dataset.mode = m;
    hooks.mode && hooks.mode(m);
  }
  function setView(v) {
    view = v;
    store.set(key + '.view', v);
    $$('.viewpick button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
    hooks.view && hooks.view(v);
  }

  // ---------- events ----------
  $('#gsel').addEventListener('click', () => openMenu(!menuOpen()));
  $('#gsel').addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openMenu(true); } });
  $('#gmenu').addEventListener('click', e => { const o = e.target.closest('.gp-opt'); if (o) pick(o.dataset.id); });
  $('#gmenu').addEventListener('keydown', e => {
    const opts = $$('.gp-opt'), i = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); opts[(i + (e.key === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length].focus(); }
    if (e.key === 'Escape' || e.key === 'Tab') { openMenu(false); if (e.key === 'Escape') $('#gsel').focus(); }
  });
  const onDocClick = e => { if (menuOpen() && !e.target.closest('#gpick')) openMenu(false); };
  document.addEventListener('click', onDocClick);
  $('#gedit').addEventListener('click', () => { $('#editbox').hidden = !$('#editbox').hidden; });
  $('#gbuild').addEventListener('click', () => {
    const p = preset();
    const text = $('#gtext').value;
    const same = p && p.text.trim() === text.trim();
    if (!same) { presetId = 'custom'; showPicked('custom'); setNote('<span class="src-badge own">Yours</span> Your own grammar.'); }
    if (!useGrammar(text, same ? p : null)) return;
    if (same) { custom = null; useInput(p.strings[0], false); return; }
    const s = hooks.sample();
    if (s) useInput(s, true);
    else setNote('<span class="e">I could not find a sentence for this grammar. Type an input above.</span>');
  });
  $('#chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) useInput(b.dataset.s, false); });
  $('#suse').addEventListener('click', () => { const v = $('#sin').value.trim(); if (v) useInput(v, true); });
  $('#sin').addEventListener('keydown', e => { if (e.key === 'Enter') $('#suse').click(); });
  if (hooks.random) $('#srand').addEventListener('click', () => {
    const r = hooks.random();
    if (r.error) { setNote('<span class="e">' + esc(r.error) + '</span>'); return; }
    useInput(r.s, true);
  });
  $$('.viewpick button').forEach(b => b.addEventListener('click', () => { if (b.dataset.view !== view) setView(b.dataset.view); }));
  $$('.modes [data-mode]').forEach(b => b.addEventListener('click', () => { if (b.dataset.mode !== mode) setMode(b.dataset.mode); }));
  $('#bnext').addEventListener('click', () => hooks.next());
  $('#bback').addEventListener('click', () => hooks.back());
  $('#breset').addEventListener('click', () => hooks.reset());
  $('#bplay').addEventListener('click', () => hooks.play());
  $$('[data-speed]').forEach(b => b.addEventListener('click', () => {
    setSpeed(+b.dataset.speed);
    store.set('speed', b.dataset.speed);
    $$('[data-speed]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  }));
  const onKey = e => {
    if (e.target.closest('input, textarea, select, #gpick') || $('#controls').hidden) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); hooks.next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); hooks.back(); }
  };
  document.addEventListener('keydown', onKey);

  const speed = store.get('speed', '1');
  setSpeed(+speed);
  $$('[data-speed]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.speed === speed)));
  $$('.viewpick button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  $$('.modes [data-mode]').forEach(x => x.setAttribute('aria-selected', String(x.dataset.mode === mode)));
  page.dataset.mode = mode;

  return {
    $, $$, reason,
    stage: $('#stage'),
    extra: $('#cextra'),
    get mode() { return mode; },
    get view() { return view; },
    get input() { return current; },
    get preset() { return preset(); },
    start() { loadPreset(presetId); },
    loadPreset,
    setMode,
    setNote,
    useInput,
    // Load a grammar text from elsewhere (for example "open this grammar in LR").
    useText(text, input) {
      presetId = 'custom';
      showPicked('custom');
      setNote('<span class="src-badge own">Yours</span> Your own grammar.');
      if (useGrammar(text, null) && input) useInput(input, true);
    },
    controls({ k, n, playing, count, noPlay }) {
      $('#count').textContent = count !== undefined ? count : 'Step ' + k + ' of ' + n;
      $('#bback').disabled = $('#breset').disabled = k === 0;
      $('#bnext').disabled = k >= n;
      $('#bplay').hidden = !!noPlay;
      $('#bplay').disabled = k >= n;
      $('#bplay').textContent = playing ? 'Pause' : 'Play all';
    },
    showControls(on) { $('#controls').hidden = !on; },
    showReason(on) { $('#reason').hidden = !on; },
    destroy() { document.removeEventListener('keydown', onKey); document.removeEventListener('click', onDocClick); },
  };
}
