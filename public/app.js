// Shuō — flashcards de mandarim. Sem dependências, sem build.

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

// ------------------------------------------------------------------ utilitários

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === false || value == null) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

let toastTimer;
function toast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), 3200);
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const stripAccents = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Enter só "vale" para atalhos globais quando o foco não está num controle que usa Enter.
const isIdleFocus = () => {
  const el = document.activeElement;
  return !el || el === document.body || el.matches('.tabs a, .brand');
};

// ---------------------------------------------------------------------- roteador

let cleanup = null; // desfaz listeners globais da tela atual

function route() {
  cleanup?.();
  cleanup = null;
  const view = location.hash.startsWith('#/caracteres') ? 'caracteres' : 'revisar';
  for (const tab of document.querySelectorAll('.tabs a')) {
    if (tab.id === `tab-${view}`) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  app.replaceChildren();
  (view === 'caracteres' ? renderLibrary : renderHome)().catch((err) => {
    app.replaceChildren(h('div', { class: 'panel center' }, h('h1', {}, 'Algo deu errado'), h('p', { class: 'lead' }, err.message)));
  });
}
window.addEventListener('hashchange', route);

function goHome() {
  if (location.hash === '#/revisar') route();
  else location.hash = '#/revisar';
}

// ---------------------------------------------------------------- tela: revisar

async function renderHome() {
  const [stats, categories] = await Promise.all([api('/stats'), api('/categories')]);

  if (stats.learned === 0) {
    app.replaceChildren(
      h('section', { class: 'panel center' },
        h('h1', {}, 'Vamos começar?'),
        h('p', { class: 'lead' }, 'A revisão usa só o que você já viu em aula. Marque os caracteres que você já estudou e eles aparecerão aqui como flashcards.'),
        h('a', { class: 'btn primary', href: '#/caracteres' }, 'Escolher meus caracteres'),
      ),
    );
    return;
  }

  const startable = categories.filter((c) => c.learned > 0);
  const categorySelect = h('select', { id: 'category', 'aria-label': 'Categoria' },
    h('option', { value: '' }, 'Todas as categorias'),
    startable.map((c) => h('option', { value: c.name }, `${c.name} (${c.learned})`)),
  );
  const limitSelect = h('select', { id: 'limit', 'aria-label': 'Cartas por sessão' },
    [10, 20, 50, 200].map((n) => h('option', { value: n, selected: n === 20 }, n === 200 ? 'Todas' : n)),
  );

  const start = (all) => {
    startSession({ category: categorySelect.value, limit: Number(limitSelect.value), all });
  };

  const upToDate = stats.due === 0;
  const primary = h('button', { class: 'btn primary', type: 'button', onclick: () => start(upToDate) },
    upToDate ? 'Revisar mesmo assim ' : `Começar revisão (${stats.due}) `, h('kbd', {}, 'Enter'));

  app.replaceChildren(
    h('section', { class: 'panel center' },
      h('h1', {}, upToDate ? 'Tudo em dia! 🎉' : `${plural(stats.due, 'caractere', 'caracteres')} para revisar`),
      h('p', { class: 'lead' }, upToDate
        ? 'Nada vencido agora. Você pode praticar mais mesmo assim, ou marcar novos caracteres que viu em aula.'
        : 'Digite o pinyin e o significado, aperte Enter e o cartão vira.'),
      h('div', { class: 'stats' },
        stat(stats.learned, 'estudados'),
        stat(stats.due, 'para revisar'),
        stat(stats.mastered, 'dominados'),
        stat(stats.reviewedToday ? `${stats.correctToday}/${stats.reviewedToday}` : '–', 'acertos hoje'),
      ),
      h('div', { class: 'row' }, primary,
        h('a', { class: 'btn', href: '#/caracteres' }, 'Meus caracteres')),
      h('div', { class: 'field' }, h('label', { for: 'category' }, 'Categoria'), categorySelect,
        h('label', { for: 'limit' }, 'Cartas'), limitSelect),
      !upToDate && h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { class: 'btn link', type: 'button', onclick: () => start(true) }, 'Praticar tudo, não só o que venceu')),
    ),
  );

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.repeat && isIdleFocus()) start(upToDate);
  };
  document.addEventListener('keydown', onKey);
  cleanup = () => document.removeEventListener('keydown', onKey);
}

const stat = (value, label) => h('div', { class: 'stat' }, h('b', {}, value), h('span', {}, label));

async function startSession({ category, limit, all }) {
  const params = new URLSearchParams({ limit });
  if (category) params.set('category', category);
  if (all) params.set('all', '1');
  const { cards } = await api(`/review/queue?${params}`).catch((err) => (toast(err.message), { cards: [] }));
  if (cards.length === 0) return toast('Nenhum cartão para revisar com esses filtros.');
  cleanup?.();
  runSession(cards);
}

function runSession(cards) {
  const session = {
    queue: cards.map((c) => ({ ...c, retry: false })),
    total: cards.length,
    finished: new Set(), // ids que já saíram da fila
    firstTry: new Map(), // id -> acertou de primeira?
  };
  let phase = 'answering'; // answering | checking | revealed
  let revealedAt = 0;
  let current = null;
  let lastResult = null;

  const onKey = (e) => {
    if (e.key !== 'Enter' || e.repeat || e.isComposing) return;
    if (phase === 'revealed' && Date.now() - revealedAt > 250) {
      e.preventDefault();
      next();
    }
  };
  document.addEventListener('keydown', onKey);
  cleanup = () => document.removeEventListener('keydown', onKey);

  function showCard() {
    current = session.queue[0];
    phase = 'answering';
    lastResult = null;

    const pinyin = h('input', {
      id: 'pinyin', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      lang: 'zh-Latn-pinyin', placeholder: 'ex.: nǐ  ou  ni3', enterkeyhint: 'next',
    });
    const meaning = h('input', {
      id: 'meaning', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      lang: 'pt-BR', placeholder: 'ex.: você', enterkeyhint: 'done',
    });
    const submit = () => {
      if (phase === 'answering') reveal(pinyin, meaning);
    };
    pinyin.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      // 1º Enter vai para o significado; com ele já preenchido (ou pinyin vazio) vira o cartão
      if (pinyin.value.trim() && !meaning.value.trim()) meaning.focus();
      else submit();
    });
    meaning.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      submit();
    });

    const done = session.finished.size;
    const front = h('div', { class: 'face front', id: 'front' },
      h('span', { class: current.isNew ? 'badge new' : 'badge' }, current.retry ? 'de novo' : current.isNew ? 'novo' : current.category),
      h('p', { class: 'hanzi', lang: 'zh-CN' }, current.hanzi),
    );
    const back = h('div', { class: 'face back', id: 'back', 'aria-hidden': 'true' });

    app.replaceChildren(
      h('div', { class: 'session-head' },
        h('a', { class: 'btn link', href: '#/revisar', style: 'padding:0', onclick: (e) => { e.preventDefault(); goHome(); } }, '← Sair'),
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': session.total, 'aria-valuenow': done },
          h('i', { style: `width:${(done / session.total) * 100}%` })),
        h('span', {}, `${done}/${session.total}`),
      ),
      h('div', { class: 'card-wrap' }, h('div', { class: 'card', id: 'card' }, front, back)),
      h('form', { class: 'answer-form', onsubmit: (e) => e.preventDefault() },
        h('label', { for: 'pinyin' }, 'Pinyin', pinyin),
        h('label', { for: 'meaning' }, 'Significado (em português)', meaning),
        h('p', { class: 'hint', id: 'hint' }, 'Tons valem: use acentos (nǐ) ou números (ni3). ', h('kbd', {}, 'Enter'), ' para virar o cartão.'),
      ),
      h('p', { class: 'feedback', id: 'feedback', 'aria-live': 'polite' }),
      h('div', { class: 'after', id: 'after' }),
    );
    pinyin.focus();
  }

  async function reveal(pinyin, meaning) {
    phase = 'checking';
    let result;
    try {
      result = await api(`/review/${current.id}/answer`, {
        method: 'POST',
        body: { pinyin: pinyin.value, meaning: meaning.value },
      });
    } catch (err) {
      phase = 'answering';
      return toast(err.message);
    }
    lastResult = result;
    if (!session.firstTry.has(current.id)) session.firstTry.set(current.id, result.correct);
    if (!result.correct && !current.retry) {
      session.queue.push({ ...current, retry: true, isNew: false });
    }

    const { answer } = result;
    const back = document.getElementById('back');
    back.replaceChildren(
      h('span', { class: `verdict ${result.correct ? 'ok' : 'bad'}`, id: 'verdict' }, result.correct ? 'Acertou' : 'Errou'),
      h('p', { class: 'hanzi small', lang: 'zh-CN' }, answer.hanzi),
      h('p', { class: 'ans-pinyin' }, answer.pinyin.replace('/', '  ·  ')),
      h('p', { class: 'ans-meaning' }, answer.meanings.join(' · ')),
    );
    back.removeAttribute('aria-hidden');
    document.getElementById('front').setAttribute('aria-hidden', 'true');

    const mark = (input, status) => {
      input.disabled = true;
      input.classList.add(status === 'correct' ? 'ok' : status === 'tone' || status === 'typo' ? 'warn' : 'bad');
    };
    mark(pinyin, result.pinyin);
    mark(meaning, result.meaning);

    const feedback = document.getElementById('feedback');
    if (result.pinyin === 'tone') {
      feedback.textContent = 'Quase! A sílaba está certa, mas o tom não.';
      feedback.className = 'feedback warn';
    } else if (result.correct && result.meaning === 'typo') {
      feedback.textContent = 'Certo — só cuidado com a grafia.';
      feedback.className = 'feedback warn';
    } else if (result.correct) {
      feedback.textContent = 'Perfeito!';
      feedback.className = 'feedback';
    } else {
      feedback.textContent = result.pinyin === 'empty' && result.meaning === 'empty' ? 'Sem problema, agora você viu a resposta.' : 'Compare com a resposta no cartão.';
      feedback.className = 'feedback';
    }
    document.getElementById('hint').hidden = true;

    const overrideBtn = h('button', { class: 'btn link', type: 'button', onclick: () => override(overrideBtn) },
      result.correct ? 'Na verdade, errei' : 'Na verdade, acertei');
    document.getElementById('after').replaceChildren(
      overrideBtn,
      h('button', { class: 'btn primary', type: 'button', onclick: next },
        session.queue.length > 1 ? 'Próximo ' : 'Concluir ', h('kbd', {}, 'Enter')),
    );

    document.activeElement?.blur();
    document.getElementById('card').classList.add('flipped');
    revealedAt = Date.now();
    phase = 'revealed';
  }

  async function override(button) {
    if (phase !== 'revealed' || !lastResult) return;
    const correct = !lastResult.correct;
    button.disabled = true;
    try {
      await api(`/review/${current.id}/override`, { method: 'POST', body: { correct } });
    } catch (err) {
      button.disabled = false;
      return toast(err.message);
    }
    lastResult.correct = correct;
    session.firstTry.set(current.id, correct);
    // a fila é [carta atual, ...demais]; mexe só nas demais
    const rest = session.queue.slice(1);
    const hasRetry = rest.some((c) => c.id === current.id);
    if (correct) {
      session.queue = [session.queue[0], ...rest.filter((c) => c.id !== current.id)];
    } else if (!hasRetry && !current.retry) {
      session.queue.push({ ...current, retry: true, isNew: false });
    }
    const verdict = document.getElementById('verdict');
    verdict.textContent = correct ? 'Acertou' : 'Errou';
    verdict.className = `verdict ${correct ? 'ok' : 'bad'}`;
    button.textContent = correct ? 'Na verdade, errei' : 'Na verdade, acertei';
    button.disabled = false;
    document.querySelector('#after .primary').firstChild.textContent = session.queue.length > 1 ? 'Próximo ' : 'Concluir ';
  }

  function next() {
    if (phase !== 'revealed') return;
    const finished = session.queue.shift();
    const stillPending = session.queue.some((c) => c.id === finished.id);
    if (!stillPending) session.finished.add(finished.id);
    if (session.queue.length === 0) return showSummary();
    showCard();
  }

  function showSummary() {
    phase = 'done';
    const hits = [...session.firstTry.values()].filter(Boolean).length;
    const total = session.firstTry.size;
    const pct = total ? Math.round((hits / total) * 100) : 0;
    cleanup?.();
    const onKey2 = (e) => {
      if (e.key === 'Enter' && !e.repeat && isIdleFocus()) goHome();
    };
    document.addEventListener('keydown', onKey2);
    cleanup = () => document.removeEventListener('keydown', onKey2);
    app.replaceChildren(
      h('section', { class: 'panel center' },
        h('h1', {}, pct >= 80 ? 'Muito bem! 🎉' : pct >= 50 ? 'Bom trabalho!' : 'Continue praticando!'),
        h('p', { class: 'lead' }, `Você acertou ${hits} de ${plural(total, 'cartão', 'cartões')} de primeira.`),
        h('div', { class: 'stats' }, stat(`${pct}%`, 'de acerto'), stat(hits, 'certos'), stat(total - hits, 'para rever')),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', type: 'button', onclick: goHome }, 'Voltar ', h('kbd', {}, 'Enter')),
          h('a', { class: 'btn', href: '#/caracteres' }, 'Meus caracteres')),
      ),
    );
  }

  showCard();
}

// -------------------------------------------------------- tela: meus caracteres

async function renderLibrary() {
  const [characters, categories] = await Promise.all([api('/characters'), api('/categories')]);
  const openCategories = new Set([categories[0]?.name]);
  const state = { search: '', filter: 'all' };
  const tiles = new Map(); // id -> { el, char }

  const summary = h('p', { class: 'summary' });
  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Buscar por hanzi, pinyin ou significado…', 'aria-label': 'Buscar',
    autocomplete: 'off', spellcheck: 'false',
    oninput: (e) => { state.search = e.target.value; renderList(); },
  });
  const filter = h('select', { 'aria-label': 'Filtrar', onchange: (e) => { state.filter = e.target.value; renderList(); } },
    h('option', { value: 'all' }, 'Todos'),
    h('option', { value: 'learned' }, 'Já estudados'),
    h('option', { value: 'pending' }, 'Ainda não estudados'),
  );
  const list = h('div', {});
  app.replaceChildren(
    h('h1', { style: 'margin-top:8px' }, 'Meus caracteres'),
    h('p', { class: 'lead' }, 'Marque o que você já viu em aula. Só esses caracteres aparecem na revisão.'),
    h('div', { class: 'toolbar' }, search, filter),
    summary,
    list,
  );

  function matches(c) {
    if (state.filter === 'learned' && !c.learned) return false;
    if (state.filter === 'pending' && c.learned) return false;
    const q = stripAccents(state.search.trim());
    if (!q) return true;
    return c.hanzi.includes(q) || stripAccents(c.pinyin).includes(q) || stripAccents(c.meanings.join(' ')).includes(q);
  }

  function updateCounts() {
    const learned = characters.filter((c) => c.learned).length;
    summary.textContent = `${learned} de ${characters.length} caracteres marcados como estudados.`;
    for (const cat of categories) {
      const mine = characters.filter((c) => c.category === cat.name);
      const el = list.querySelector(`[data-cat="${CSS.escape(cat.name)}"] .count`);
      if (el) el.textContent = `${mine.filter((c) => c.learned).length}/${mine.length}`;
    }
  }

  async function setLearned(chars, learned) {
    const previous = chars.map((c) => [c, c.learned]);
    for (const c of chars) {
      c.learned = learned;
      tiles.get(c.id)?.setAttribute('aria-pressed', String(learned));
    }
    updateCounts();
    try {
      await api('/characters/learned', { method: 'POST', body: { ids: chars.map((c) => c.id), learned } });
    } catch (err) {
      for (const [c, was] of previous) {
        c.learned = was;
        tiles.get(c.id)?.setAttribute('aria-pressed', String(was));
      }
      updateCounts();
      toast(err.message);
    }
  }

  function renderList() {
    tiles.clear();
    const searching = state.search.trim() !== '' || state.filter !== 'all';
    const sections = [];
    for (const cat of categories) {
      const visible = characters.filter((c) => c.category === cat.name && matches(c));
      if (visible.length === 0) continue;
      const grid = h('div', { class: 'grid' }, visible.map((c) => {
        const tile = h('button', {
          class: 'tile', type: 'button', 'aria-pressed': String(c.learned),
          title: `${c.pinyin} — ${c.meanings.join('; ')}`,
          onclick: () => setLearned([c], !c.learned),
        },
          h('span', { class: 'z', lang: 'zh-CN' }, c.hanzi),
          h('span', { class: 'p' }, c.pinyin.split('/')[0]),
          h('span', { class: 'm' }, c.meanings[0]),
        );
        tiles.set(c.id, tile);
        return tile;
      }));
      const details = h('details', { class: 'category', dataset: { cat: cat.name } },
        h('summary', {},
          h('h2', {}, cat.name),
          h('span', { class: 'count' }),
          h('span', { class: 'actions', onclick: (e) => e.preventDefault() },
            h('button', { class: 'btn small', type: 'button', onclick: () => setLearned(visible, true) }, 'Marcar todos'),
            h('button', { class: 'btn small', type: 'button', onclick: () => setLearned(visible, false) }, 'Desmarcar todos'),
          ),
        ),
        grid,
      );
      details.open = searching || openCategories.has(cat.name);
      details.addEventListener('toggle', () => {
        if (searching) return;
        if (details.open) openCategories.add(cat.name);
        else openCategories.delete(cat.name);
      });
      sections.push(details);
    }
    list.replaceChildren(...(sections.length ? sections : [h('p', { class: 'empty' }, 'Nenhum caractere encontrado.')]));
    updateCounts();
  }

  renderList();
}

route();
