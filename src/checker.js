// Correção das respostas do usuário: pinyin (com tons) e significado em português.

const TONE_MARKS = {
  ā: ['a', 1], á: ['a', 2], ǎ: ['a', 3], à: ['a', 4],
  ē: ['e', 1], é: ['e', 2], ě: ['e', 3], è: ['e', 4],
  ī: ['i', 1], í: ['i', 2], ǐ: ['i', 3], ì: ['i', 4],
  ō: ['o', 1], ó: ['o', 2], ǒ: ['o', 3], ò: ['o', 4],
  ū: ['u', 1], ú: ['u', 2], ǔ: ['u', 3], ù: ['u', 4],
  ǖ: ['ü', 1], ǘ: ['ü', 2], ǚ: ['ü', 3], ǜ: ['ü', 4],
};

/**
 * Converte uma sílaba para { base, tone }.
 * Aceita acento ("nǐ"), número ("ni3", "ni5"/"ni0" = tom neutro) ou nada.
 * tone = null quando o usuário não informou tom algum.
 */
function parseSyllable(raw) {
  let s = raw.normalize('NFC').toLowerCase().replace(/u:/g, 'ü').replace(/v/g, 'ü');
  let tone = null;
  let base = '';
  for (const ch of s) {
    const mark = TONE_MARKS[ch];
    if (mark) {
      base += mark[0];
      tone = mark[1];
    } else {
      base += ch;
    }
  }
  const digit = base.match(/([0-5])$/);
  if (digit) {
    base = base.slice(0, -1);
    if (tone === null) tone = digit[1] === '5' ? 0 : Number(digit[1]);
  }
  return { base: base.replace(/[^a-zü]/g, ''), tone };
}

export function parsePinyin(text) {
  return String(text ?? '')
    .split(/[\s'’\-·.]+/)
    .filter(Boolean)
    .map(parseSyllable)
    .filter((s) => s.base);
}

/** Pinyin esperado (data) -> sílabas; sem marca de tom = tom neutro (0). */
function parseExpected(text) {
  return parsePinyin(text).map((s) => ({ base: s.base, tone: s.tone ?? 0 }));
}

/**
 * @param {string} expected  ex.: "shéi/shuí"
 * @param {string} given     o que o usuário digitou
 * @returns {'correct'|'tone'|'wrong'|'empty'}
 */
export function gradePinyin(expected, given) {
  const user = parsePinyin(given);
  if (user.length === 0) return 'empty';
  let sawBaseMatch = false;
  for (const option of String(expected).split('/')) {
    const exp = parseExpected(option);
    if (exp.length !== user.length) continue;
    let exact = true;
    let baseOk = true;
    exp.forEach((e, i) => {
      const u = user[i];
      if (u.base !== e.base) baseOk = false;
      // tom omitido só é aceito quando o tom esperado é o neutro
      const toneOk = u.tone === e.tone || (u.tone === null && e.tone === 0);
      if (!toneOk) exact = false;
    });
    if (baseOk && exact) return 'correct';
    if (baseOk) sawBaseMatch = true;
  }
  return sawBaseMatch ? 'tone' : 'wrong';
}

// ---------------------------------------------------------------------------
// Significado

const ARTICLES = new Set(['o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas']);

export function normalizeText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
}

function stripArticle(norm) {
  const words = norm.split(' ');
  if (words.length > 1 && ARTICLES.has(words[0])) words.shift();
  return words.join(' ');
}

function editDistanceAtMostOne(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1); // troca
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.slice(i) === long.slice(i + 1); // inserção/remoção
}

function containsWords(haystack, needle) {
  return ` ${haystack} `.includes(` ${needle} `);
}

/**
 * @param {string[]} expectedMeanings
 * @param {string} given  pode conter vários significados separados por , ; / ou "ou"
 * @returns {'correct'|'typo'|'wrong'|'empty'}
 */
export function gradeMeaning(expectedMeanings, given) {
  const candidates = String(given ?? '')
    .split(/[,;/]| ou /i)
    .map((p) => stripArticle(normalizeText(p)))
    .filter(Boolean);
  if (candidates.length === 0) return 'empty';

  const expected = expectedMeanings.map((m) => stripArticle(normalizeText(m))).filter(Boolean);
  let typo = false;
  for (const c of candidates) {
    for (const e of expected) {
      if (c === e) return 'correct';
      // "classificador" para "classificador geral" (mínimo 4 letras, palavras inteiras)
      if (c.length >= 4 && containsWords(e, c)) return 'correct';
      if (c.length >= 5 && editDistanceAtMostOne(c, e)) typo = true;
    }
  }
  return typo ? 'typo' : 'wrong';
}

/** @returns {'correct'|'wrong'|'empty'} — o caractere precisa ser exatamente o esperado. */
export function gradeHanzi(expected, given) {
  const g = String(given ?? '').normalize('NFC').replace(/\s+/g, '');
  if (!g) return 'empty';
  return g === expected ? 'correct' : 'wrong';
}

export const TRAIN_FIELDS = ['hanzi', 'pinyin', 'meaning'];

/**
 * Nota final da carta: todos os campos treinados precisam estar certos; os demais ficam 'skipped'.
 * Com strictTones (padrão), erro de tom conta como erro; sem ele, só a sílaba importa.
 */
export function gradeAnswer(
  character,
  { pinyin, meaning, hanzi },
  { strictTones = true, train = ['pinyin', 'meaning'] } = {},
) {
  const result = { hanzi: 'skipped', pinyin: 'skipped', meaning: 'skipped' };
  const ok = [];
  if (train.includes('hanzi')) {
    result.hanzi = gradeHanzi(character.hanzi, hanzi);
    ok.push(result.hanzi === 'correct');
  }
  if (train.includes('pinyin')) {
    result.pinyin = gradePinyin(character.pinyin, pinyin);
    ok.push(result.pinyin === 'correct' || (!strictTones && result.pinyin === 'tone'));
  }
  if (train.includes('meaning')) {
    result.meaning = gradeMeaning(character.meanings, meaning);
    ok.push(result.meaning === 'correct' || result.meaning === 'typo');
  }
  return { ...result, correct: ok.length > 0 && ok.every(Boolean) };
}
