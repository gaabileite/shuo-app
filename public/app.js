// shuō — flashcards de mandarim. Sem dependências, sem build.
// Os componentes abaixo reproduzem em JS puro os do design system (ds/components.css, classes sh-*).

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
const cx = (...parts) => parts.filter(Boolean).join(' ');

// Preferência guardada no navegador: exigir tons na correção do pīnyīn (padrão: sim).
const settings = {
  strictTones: (() => {
    try { return localStorage.getItem('shuo.strictTones') !== '0'; } catch { return true; }
  })(),
};

// O que o usuário responde: 1 ou 2 itens; o que sobra aparece como dica no cartão.
const TRAIN_ITEMS = [['hanzi', 'Caractere'], ['pinyin', 'Pīnyīn'], ['meaning', 'Significado']];
settings.train = (() => {
  try {
    const v = JSON.parse(localStorage.getItem('shuo.train'));
    if (Array.isArray(v) && v.length >= 1 && v.length <= 2 && v.every((f) => TRAIN_ITEMS.some(([id]) => id === f))) return v;
  } catch { /* usa o padrão */ }
  return ['pinyin', 'meaning'];
})();
function setTrain(list) {
  settings.train = TRAIN_ITEMS.map(([id]) => id).filter((id) => list.includes(id));
  try { localStorage.setItem('shuo.train', JSON.stringify(settings.train)); } catch { /* vale só nesta visita */ }
}

function setStrictTones(value) {
  settings.strictTones = value;
  try { localStorage.setItem('shuo.strictTones', value ? '1' : '0'); } catch { /* sem armazenamento: vale só nesta visita */ }
}

// ------------------------------------------------------- componentes do design system

/** Button: variant = primary | secondary | soft; href gera um link com a mesma aparência. */
function Button({ variant = 'primary', size, href, onclick, className, disabled } = {}, ...children) {
  const cls = cx('sh-btn', `sh-btn--${variant}`, size === 'sm' && 'sh-btn--sm', className);
  return href
    ? h('a', { class: cls, href, onclick }, ...children)
    : h('button', { class: cls, type: 'button', onclick, disabled }, ...children);
}

const BADGE_GLYPH = { success: '✓', warning: '!', danger: '×', info: 'i', neutral: '·' };
/** Badge: sempre ícone + palavra, nunca só cor. */
function Badge(tone, text, className) {
  return h('span', { class: cx('sh-badge', `sh-badge--${tone}`, className) },
    h('span', { 'aria-hidden': 'true' }, BADGE_GLYPH[tone]), text);
}

/** Interruptor acessível (checkbox com role=switch). */
function Switch(label, checked, onChange, { id, help } = {}) {
  const input = h('input', { type: 'checkbox', role: 'switch', id, class: 'switch-input', 'aria-describedby': help && `${id}-help` });
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked, input));
  return h('div', { class: 'switch-field' },
    h('label', { class: 'switch', for: id }, input, h('span', { class: 'switch-track', 'aria-hidden': 'true' }), h('span', { class: 'switch-label' }, label)),
    help && h('p', { class: 'switch-help', id: `${id}-help` }, help));
}

function StatCard(label, value) {
  return h('div', { class: 'sh-card sh-stat' },
    h('span', { class: 'sh-stat__label' }, label),
    h('span', { class: 'sh-stat__value' }, value));
}

function ProgressMeter(label, value, className) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return h('div', { class: cx('sh-meter', className) },
    h('div', { class: 'sh-meter__head' }, h('span', {}, label), h('span', { class: 'meter-pct' }, `${v}%`)),
    h('div', { class: 'sh-meter__track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': v, 'aria-label': label },
      h('div', { class: 'sh-meter__fill', style: `width:${v}%` })));
}

function Tabs(items, value, onChange) {
  const el = h('div', { class: 'sh-tabs', role: 'tablist' });
  for (const [id, label] of items) {
    const tab = h('button', {
      class: 'sh-tab', type: 'button', role: 'tab', 'aria-selected': String(id === value),
      onclick: () => {
        for (const t of el.children) t.setAttribute('aria-selected', String(t === tab));
        onChange(id);
      },
    }, label);
    el.append(tab);
  }
  return el;
}

const TONE_MARK = { 1: 'ˉ', 2: 'ˊ', 3: 'ˇ', 4: 'ˋ', 5: '·' };
const TONE_CHARS = {
  1: 'āēīōūǖ', 2: 'áéíóúǘ', 3: 'ǎěǐǒǔǚ', 4: 'àèìòùǜ',
};
/** Tom da primeira sílaba do pinyin (5 = neutro). */
function toneOf(pinyin) {
  for (const ch of pinyin.split('/')[0]) {
    for (const [tone, chars] of Object.entries(TONE_CHARS)) if (chars.includes(ch)) return Number(tone);
  }
  return 5;
}
function ToneChip(tone) {
  return h('span', { class: `sh-tone sh-tone--${tone}` },
    h('span', { 'aria-hidden': 'true' }, TONE_MARK[tone]), tone === 5 ? 'neutro' : `tom ${tone}`);
}

// Ilustração decorativa: os cinco tons (motivo da capa do design system).
function ToneArt() {
  const wrap = h('div', { 'aria-hidden': 'true' });
  wrap.innerHTML = `<svg viewBox="480 8 480 272" width="220" fill="none">
    <rect x="496" y="24" width="176" height="240" rx="28" style="fill:var(--lilac)"/>
    <rect x="688" y="24" width="144" height="112" rx="28" style="fill:var(--moss)"/>
    <circle cx="896" cy="72" r="48" style="fill:var(--gold)"/>
    <rect x="688" y="152" width="144" height="112" rx="28" style="fill:var(--sage)"/>
    <rect x="848" y="152" width="96" height="112" rx="28" style="fill:var(--ember)"/>
    <g style="stroke:var(--canvas)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
      <path d="M532 144 H636"/><path d="M720 108 L800 52"/><path d="M720 196 L752 232 L800 184"/><path d="M876 48 L916 96"/>
    </g>
    <circle cx="896" cy="208" r="8" style="fill:var(--canvas)"/></svg>`;
  return wrap;
}

// Enter só "vale" para atalhos globais quando o foco não está num controle que usa Enter.
const isIdleFocus = () => {
  const el = document.activeElement;
  return !el || el === document.body || el.matches('.nav a, .wordmark');
};

// ---------------------------------------------------------------------- roteador

let cleanup = null; // desfaz listeners globais da tela atual

function route() {
  cleanup?.();
  cleanup = null;
  const view = location.hash.startsWith('#/caracteres') ? 'caracteres' : 'revisar';
  for (const link of document.querySelectorAll('.nav a')) {
    if (link.id === `tab-${view}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  app.replaceChildren();
  (view === 'caracteres' ? renderLibrary : renderHome)().catch((err) => {
    app.replaceChildren(h('div', { class: 'sh-card empty-panel stack' },
      h('h1', { class: 'page-title' }, 'Algo deu errado'), h('p', { class: 'lead' }, err.message),
      h('div', {}, Button({ onclick: route }, 'Tentar de novo'))));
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
      h('section', { class: 'sh-card empty-panel hero' },
        h('div', { class: 'stack' },
          h('h1', { class: 'page-title' }, 'Escolha o que você já estudou'),
          h('p', { class: 'lead', style: 'margin:0' }, 'A revisão usa só os caracteres que você viu em aula. Marque-os e eles viram flashcards aqui.'),
          h('div', {}, Button({ href: '#/caracteres' }, 'Escolher caracteres')),
        ),
        ToneArt(),
      ),
    );
    return;
  }

  const startable = categories.filter((c) => c.learned > 0);
  const categorySelect = h('select', { id: 'category' },
    h('option', { value: '' }, 'Todas'),
    startable.map((c) => h('option', { value: c.name }, `${c.name} (${c.learned})`)),
  );
  const limitSelect = h('select', { id: 'limit' },
    [10, 20, 50, 200].map((n) => h('option', { value: n, selected: n === 20 }, n === 200 ? 'Todos' : n)),
  );
  const start = (all) => startSession({ category: categorySelect.value, limit: Number(limitSelect.value), all });

  const toneHelp = (on) => (on
    ? 'Ligado: o pīnyīn só conta como certo com o tom correto.'
    : 'Desligado: vale a sílaba certa, mesmo com o tom errado ou sem tom.');
  const toneSwitch = Switch('Diferenciar tons', settings.strictTones, (on) => {
    setStrictTones(on);
    toneSwitch.querySelector('.switch-help').textContent = toneHelp(on);
  }, { id: 'strict-tones', help: toneHelp(settings.strictTones) });

  // O que treinar: os itens ligados são respondidos; o que sobra vira dica no cartão.
  const labelOf = Object.fromEntries(TRAIN_ITEMS);
  const trainHelp = h('p', { class: 'train-help', 'aria-live': 'polite' });
  const refreshTrain = () => {
    const asked = settings.train.map((id) => labelOf[id]);
    const shown = TRAIN_ITEMS.map(([id]) => id).filter((id) => !settings.train.includes(id)).map((id) => labelOf[id]);
    trainHelp.textContent = `No cartão aparece: ${shown.join(' e ')}. Você responde: ${asked.join(' e ')}.`;
    toneSwitch.hidden = !settings.train.includes('pinyin');
  };
  const trainSwitches = TRAIN_ITEMS.map(([id, label]) => Switch(label, settings.train.includes(id), (on, input) => {
    const next = on ? [...settings.train, id] : settings.train.filter((f) => f !== id);
    if (next.length < 1) { input.checked = true; return toast('Treine ao menos um item.'); }
    if (next.length > 2) { input.checked = false; return toast('Deixe um item desligado: ele aparece como dica no cartão.'); }
    setTrain(next);
    refreshTrain();
  }, { id: `train-${id}` }));
  refreshTrain();

  const upToDate = stats.due === 0;
  const pct = stats.total ? (stats.learned / stats.total) * 100 : 0;

  app.replaceChildren(
    h('section', { class: 'hero' },
      h('div', {},
        h('h1', { class: 'page-title' }, upToDate ? 'Tudo em dia' : `Revise ${plural(stats.due, 'caractere', 'caracteres')} hoje`),
        h('p', { class: 'lead' }, upToDate
          ? 'Nada vencido agora. Pratique mais um pouco ou marque os caracteres da última aula.'
          : 'Responda, aperte Enter e o cartão vira.')),
      ToneArt(),
    ),
    h('section', { class: 'section stats' },
      StatCard('Para revisar', stats.due),
      StatCard('Estudados', stats.learned),
      StatCard('Dominados', stats.mastered),
      StatCard('Acertos hoje', stats.reviewedToday ? `${stats.correctToday}/${stats.reviewedToday}` : '–'),
    ),
    h('section', { class: 'section sh-card stack' },
      h('div', {}, h('h2', { class: 'heading' }, 'O que treinar'), trainHelp),
      h('div', { class: 'train-switches', role: 'group', 'aria-label': 'O que treinar' }, trainSwitches),
      toneSwitch,
    ),
    h('section', { class: 'section sh-card stack' },
      ProgressMeter(`Caracteres estudados (${stats.learned} de ${stats.total})`, pct),
      h('div', { class: 'actions-row' },
        Button({ onclick: () => start(upToDate) }, upToDate ? 'Praticar mesmo assim' : 'Praticar agora', h('kbd', {}, 'Enter')),
        Button({ variant: 'secondary', href: '#/caracteres' }, 'Meus caracteres'),
        !upToDate && Button({ variant: 'quiet', onclick: () => start(true) }, 'Praticar todos, não só os vencidos'),
      ),
      h('div', { class: 'options' },
        h('div', { class: 'field-row' }, h('label', { for: 'category' }, 'Categoria'), categorySelect),
        h('div', { class: 'field-row' }, h('label', { for: 'limit' }, 'Cartões por sessão'), limitSelect),
      ),
    ),
  );

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.repeat && isIdleFocus()) start(upToDate);
  };
  document.addEventListener('keydown', onKey);
  cleanup = () => document.removeEventListener('keydown', onKey);
}

async function startSession({ category, limit, all }) {
  const params = new URLSearchParams({ limit, train: settings.train.join(',') });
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
  let phase = 'answering'; // answering | checking | revealed | done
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

  const nextLabel = () => (session.queue.length > 1 ? 'Próximo' : 'Concluir');

  const FIELDS = {
    hanzi: { label: 'Caractere', placeholder: 'ex.: 你', lang: 'zh-Hans', enterkeyhint: 'next' },
    pinyin: { label: 'Pīnyīn', placeholder: 'ex.: nǐ ou ni3', lang: 'zh-Latn-pinyin', enterkeyhint: 'next' },
    meaning: { label: 'Significado em português', placeholder: 'ex.: você', lang: 'pt-BR', enterkeyhint: 'done' },
  };
  const train = [...settings.train];
  const fields = TRAIN_ITEMS.map(([id]) => id).filter((id) => train.includes(id)); // ordem: caractere, pīnyīn, significado

  /** A dica do cartão: só o que não está sendo treinado. */
  function promptFace(prompt) {
    const big = !prompt.hanzi; // sem hanzi, a dica de texto ganha destaque
    return [
      prompt.hanzi && h('p', { class: 'hanzi-display', lang: 'zh-Hans' }, prompt.hanzi),
      prompt.pinyin && h('p', { class: cx('answer-pinyin', big && 'big') }, prompt.pinyin.replace('/', '  ·  '), ToneChip(toneOf(prompt.pinyin))),
      prompt.meanings && h('p', { class: cx('answer-meaning', big && 'big') }, prompt.meanings.join(' · ')),
    ];
  }

  function showCard() {
    current = session.queue[0];
    phase = 'answering';
    lastResult = null;

    const inputs = fields.map((id, i) => {
      const f = FIELDS[id];
      const input = h('input', {
        id, class: cx('input', id === 'hanzi' && 'input--hanzi'), type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
        lang: f.lang, placeholder: f.placeholder, enterkeyhint: i === fields.length - 1 ? 'done' : 'next',
      });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return; // 229: Enter de teclado chinês (IME)
        e.preventDefault();
        // 1º Enter vai para o próximo campo; com ele já preenchido (ou campo vazio) vira o cartão
        const following = inputs[i + 1];
        if (input.value.trim() && following && !following.value.trim()) following.focus();
        else if (phase === 'answering') reveal(inputs);
      });
      return input;
    });

    const done = session.finished.size;
    const front = h('div', { id: 'front', class: 'sh-card face front' },
      h('span', { class: 'corner left' },
        current.retry ? Badge('neutral', 'De novo') : current.isNew ? Badge('info', 'Novo') : Badge('neutral', current.category)),
      promptFace(current.prompt),
    );
    const back = h('div', { id: 'back', class: 'sh-card face back', 'aria-hidden': 'true' });

    const hint = [
      train.includes('pinyin') && (settings.strictTones ? 'Os tons contam: use acentos (nǐ) ou números (ni3). ' : 'Os tons não contam nesta sessão; basta a sílaba, sem acento nem número. '),
      train.includes('hanzi') && 'Digite o caractere com o teclado chinês. ',
      'Aperte ',
    ];
    app.replaceChildren(
      h('div', { class: 'session-head' },
        Button({ variant: 'secondary', size: 'sm', onclick: goHome }, 'Sair'),
        ProgressMeter('Progresso da sessão', (done / session.total) * 100),
        h('span', { class: 'session-count' }, `${done} de ${session.total}`),
      ),
      h('div', { class: 'card-scene' }, h('div', { id: 'card', class: 'review-card' }, front, back)),
      h('form', { class: 'answer-form', onsubmit: (e) => e.preventDefault() },
        fields.map((id, i) => h('div', {},
          h('label', { class: 'field-label', for: id }, h('span', {}, FIELDS[id].label), h('span', { id: `${id}-status` })),
          inputs[i])),
        h('p', { class: 'hint', id: 'hint' }, ...hint, h('kbd', {}, 'Enter'), ' para virar o cartão.'),
      ),
      h('p', { class: 'feedback', id: 'feedback', 'aria-live': 'polite' }),
      h('div', { class: 'after', id: 'after' }),
    );
    inputs[0].focus();
  }

  async function reveal(inputs) {
    phase = 'checking';
    const values = Object.fromEntries(fields.map((id, i) => [id, inputs[i].value]));
    let result;
    try {
      result = await api(`/review/${current.id}/answer`, {
        method: 'POST',
        body: { ...values, strictTones: settings.strictTones, train },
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
      h('span', { class: 'corner right', id: 'verdict' }, verdictBadge(result.correct)),
      h('p', { class: 'hanzi-display', lang: 'zh-Hans' }, answer.hanzi),
      h('p', { class: 'answer-pinyin' }, answer.pinyin.replace('/', '  ·  '), ToneChip(toneOf(answer.pinyin))),
      h('p', { class: 'answer-meaning' }, answer.meanings.join(' · ')),
    );
    // O cartão vira (animação em CSS; some com "reduzir movimento" ligado no sistema).
    document.getElementById('front').setAttribute('aria-hidden', 'true');
    back.removeAttribute('aria-hidden');
    document.getElementById('card').classList.add('flipped');

    const mark = (input, statusEl, status) => {
      input.disabled = true;
      const kind = status === 'correct' ? 'ok' : status === 'tone' || status === 'typo' ? 'warn' : 'bad';
      input.classList.add(`is-${kind}`);
      const label = { correct: 'Certo', tone: 'Tom errado', typo: 'Grafia', wrong: 'Errado', empty: 'Em branco' }[status];
      statusEl.replaceChildren(Badge({ ok: 'success', warn: 'warning', bad: 'danger' }[kind], label));
    };
    fields.forEach((id, i) => mark(inputs[i], document.getElementById(`${id}-status`), result[id]));

    const feedback = document.getElementById('feedback');
    const say = (kind, text) => {
      feedback.className = `feedback ${kind}`;
      feedback.replaceChildren(h('span', { 'aria-hidden': 'true' }, BADGE_GLYPH[{ ok: 'success', warn: 'warning', bad: 'danger' }[kind]]), text);
    };
    if (result.pinyin === 'tone') {
      say('warn', result.correct
        ? 'Certo, sem contar o tom. Confira o tom certo no cartão.'
        : 'Quase: a sílaba está certa, mas o tom não.');
    } else if (result.correct && result.meaning === 'typo') say('warn', 'Certo. Só confira a grafia.');
    else if (result.correct) say('ok', 'Resposta certa.');
    else say('bad', fields.every((id) => result[id] === 'empty') ? 'Sem resposta. Agora você viu o cartão: repita na próxima.' : 'Compare com a resposta no cartão.');
    document.getElementById('hint').hidden = true;

    const overrideBtn = Button({ variant: 'secondary', size: 'sm', onclick: () => override(overrideBtn) },
      result.correct ? 'Marcar como erro' : 'Marcar como acerto');
    document.getElementById('after').replaceChildren(
      overrideBtn,
      Button({ onclick: next }, h('span', { id: 'next-label' }, nextLabel()), h('kbd', {}, 'Enter')),
    );

    document.activeElement?.blur();
    revealedAt = Date.now();
    phase = 'revealed';
  }

  const verdictBadge = (correct) => (correct ? Badge('success', 'Acertou') : Badge('danger', 'Errou'));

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
    document.getElementById('verdict').replaceChildren(verdictBadge(correct));
    button.textContent = correct ? 'Marcar como erro' : 'Marcar como acerto';
    button.disabled = false;
    document.getElementById('next-label').textContent = nextLabel();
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
      h('section', { class: 'stack' },
        h('div', {},
          h('h1', { class: 'page-title' }, 'Sessão concluída'),
          h('p', { class: 'lead' }, pct >= 80
            ? `Boa revisão: ${hits} de ${plural(total, 'cartão', 'cartões')} de primeira.`
            : `Você acertou ${hits} de ${plural(total, 'cartão', 'cartões')} de primeira. Repita amanhã para fixar.`)),
        h('div', { class: 'stats' }, StatCard('Acerto', `${pct}%`), StatCard('Certos', hits), StatCard('Para rever', total - hits)),
        h('div', { class: 'actions-row' },
          Button({ onclick: goHome }, 'Voltar ao início', h('kbd', {}, 'Enter')),
          Button({ variant: 'secondary', href: '#/caracteres' }, 'Meus caracteres')),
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
  const tiles = new Map(); // id -> botão

  const meterSlot = h('div', {});
  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Buscar por hanzi, pīnyīn ou significado', 'aria-label': 'Buscar',
    autocomplete: 'off', spellcheck: 'false',
    oninput: (e) => { state.search = e.target.value; renderList(); },
  });
  const filter = Tabs(
    [['all', 'Todos'], ['learned', 'Estudados'], ['pending', 'Pendentes']],
    state.filter,
    (id) => { state.filter = id; renderList(); },
  );
  const list = h('div', {});
  app.replaceChildren(
    h('div', {},
      h('h1', { class: 'page-title' }, 'Meus caracteres'),
      h('p', { class: 'lead' }, 'Marque o que você já viu em aula. Só esses caracteres entram na revisão.')),
    h('div', { class: 'section sh-card' }, meterSlot),
    h('div', { class: 'toolbar' }, search, filter),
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
    meterSlot.replaceChildren(ProgressMeter(`Caracteres estudados (${learned} de ${characters.length})`, (learned / characters.length) * 100));
    for (const cat of categories) {
      const mine = characters.filter((c) => c.category === cat.name);
      const el = list.querySelector(`[data-cat="${CSS.escape(cat.name)}"] .count`);
      if (el) el.textContent = `${mine.filter((c) => c.learned).length} de ${mine.length}`;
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
          h('span', { class: 'z', lang: 'zh-Hans' }, c.hanzi),
          h('span', { class: 'p' }, c.pinyin.split('/')[0]),
          h('span', { class: 'm' }, c.meanings[0]),
        );
        tiles.set(c.id, tile);
        return tile;
      }));
      const details = h('details', { class: 'sh-card category', dataset: { cat: cat.name } },
        h('summary', {},
          h('h2', { class: 'heading' }, cat.name),
          h('span', { class: 'count' }),
          h('span', { class: 'cat-actions', onclick: (e) => e.preventDefault() },
            Button({ variant: 'secondary', size: 'sm', onclick: () => setLearned(visible, true) }, 'Marcar todos'),
            Button({ variant: 'secondary', size: 'sm', onclick: () => setLearned(visible, false) }, 'Desmarcar todos'),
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
