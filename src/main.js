import './styles/app.css';

// Topics in course order. Each module is loaded when it is first opened.
const TOPICS = [
  { id: 'bnf', name: 'BNF &amp; Derivations', load: () => import('./modules/bnf/bnf-module.js').then(m => m.mountBNF) },
  { id: 'rd', name: 'Recursive Descent', load: () => import('./modules/rd/rd-module.js').then(m => m.mountRD) },
  { id: 'lr', name: 'LR Parsing', load: () => import('./modules/lr/lr-module.js').then(m => m.mountLR) },
];
const DEFAULT = 'lr';

const app = document.getElementById('app');
app.innerHTML = `
  <header class="topbar">
    <div class="wrap topbar-in">
      <a class="brand" href="#/${DEFAULT}" aria-label="ParseLab home">
        <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        <b>Parse<span>Lab</span></b>
      </a>
      <nav class="topics" aria-label="Topics">
        ${TOPICS.map(t => `<a class="topic" href="#/${t.id}" data-topic="${t.id}">${t.name}</a>`).join('')}
      </nav>
    </div>
  </header>
  <main class="wrap" id="page"></main>
  <footer class="wrap foot">ParseLab is a study tool for a Programming Languages course (BNF, recursive descent and LR parsing).</footer>`;
const page = document.getElementById('page');

let current = null, currentId = null, pending = null, loading = 0;

// Old links like #lr-watch or #bnf-practice still work.
function topicFromHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const id = h.split(/[-/]/)[0];
  return TOPICS.some(t => t.id === id) ? id : DEFAULT;
}

async function route() {
  const id = topicFromHash();
  if (location.hash !== '#/' + id) history.replaceState(null, '', '#/' + id);
  document.querySelectorAll('.topic').forEach(a => {
    if (a.dataset.topic === id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (id === currentId && !pending) return;
  const my = ++loading;
  const mount = await TOPICS.find(t => t.id === id).load();
  if (my !== loading) return;
  if (current) current.destroy();
  page.innerHTML = '';
  page.removeAttribute('data-mode');
  currentId = id;
  current = mount(page, api);
  if (pending) { current.open(pending.text, pending.input); pending = null; }
  window.scrollTo({ top: 0 });
}

// Modules call api.open('lr', grammarText, input) to hand a grammar to another topic.
const api = {
  open(id, text, input) {
    pending = { text, input };
    if (currentId === id) route();
    else location.hash = '#/' + id;
  },
};

window.addEventListener('hashchange', route);
route();
