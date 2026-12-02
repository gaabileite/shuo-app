import { toCharacter } from './db.js';
import { gradeAnswer, TRAIN_FIELDS } from './checker.js';
import { nextSchedule } from './srs.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** "pinyin,meaning" ou array -> lista validada. Precisa treinar 1 ou 2 campos (o resto vira dica). */
export function parseTrain(train) {
  if (train == null || train === '') return ['pinyin', 'meaning'];
  const list = [...new Set(Array.isArray(train) ? train : String(train).split(','))];
  if (!list.every((f) => TRAIN_FIELDS.includes(f))) throw new HttpError(400, 'Campo de treino inválido');
  if (list.length < 1 || list.length > 2) throw new HttpError(400, 'Treine 1 ou 2 itens e deixe o outro como dica');
  return list;
}

export function createService(db) {
  const q = {
    char: db.prepare('SELECT * FROM characters WHERE id = ?'),
    progress: db.prepare('SELECT * FROM progress WHERE character_id = ?'),
    setLearned: db.prepare(
      `UPDATE progress SET learned = ?, learned_at = CASE WHEN ? = 1 THEN COALESCE(learned_at, ?) ELSE learned_at END
       WHERE character_id = ?`,
    ),
    updateProgress: db.prepare(
      `UPDATE progress SET box = ?, due_at = ?, reviews = ?, correct = ?, last_reviewed_at = ?
       WHERE character_id = ?`,
    ),
    insertLog: db.prepare(
      `INSERT INTO review_log (character_id, answered_at, pinyin_answer, meaning_answer,
         pinyin_status, meaning_status, correct, prev_box, prev_due_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    lastLog: db.prepare('SELECT * FROM review_log WHERE character_id = ? ORDER BY id DESC LIMIT 1'),
    updateLog: db.prepare('UPDATE review_log SET correct = ?, overridden = 1 WHERE id = ?'),
  };

  function transaction(fn) {
    db.exec('BEGIN');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function requireChar(id) {
    const row = q.char.get(id);
    if (!row) throw new HttpError(404, 'Caractere não encontrado');
    return row;
  }

  // ---------------------------------------------------------------- biblioteca

  function listCharacters({ category, learned, search } = {}) {
    const where = [];
    const params = [];
    if (category) {
      where.push('c.category = ?');
      params.push(category);
    }
    if (learned === '1' || learned === '0') {
      where.push('p.learned = ?');
      params.push(Number(learned));
    }
    if (search) {
      where.push('(c.hanzi LIKE ? OR c.pinyin LIKE ? OR c.meanings LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    const sql = `SELECT c.*, p.learned FROM characters c JOIN progress p ON p.character_id = c.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.position`;
    return db.prepare(sql).all(...params).map((r) => ({ ...toCharacter(r), learned: !!r.learned }));
  }

  function listCategories() {
    return db
      .prepare(
        `SELECT c.category AS name, COUNT(*) AS total, SUM(p.learned) AS learned, MIN(c.position) AS pos
         FROM characters c JOIN progress p ON p.character_id = c.id
         GROUP BY c.category ORDER BY pos`,
      )
      .all()
      .map((r) => ({ name: r.name, total: r.total, learned: r.learned ?? 0 }));
  }

  function setLearned(ids, learned) {
    const now = new Date().toISOString();
    return transaction(() => {
      let changed = 0;
      for (const id of ids) {
        requireChar(id);
        q.setLearned.run(learned ? 1 : 0, learned ? 1 : 0, now, id);
        changed++;
      }
      return changed;
    });
  }

  /** Marca/desmarca vários de uma vez: por ids, por categoria ou todos. */
  function bulkSetLearned({ ids, category, all, learned }) {
    if (typeof learned !== 'boolean') throw new HttpError(400, '"learned" deve ser true ou false');
    let target;
    if (Array.isArray(ids)) {
      if (!ids.every(Number.isInteger)) throw new HttpError(400, '"ids" deve conter inteiros');
      target = ids;
    } else if (category) {
      target = db.prepare('SELECT id FROM characters WHERE category = ?').all(category).map((r) => r.id);
      if (target.length === 0) throw new HttpError(404, 'Categoria não encontrada');
    } else if (all === true) {
      target = db.prepare('SELECT id FROM characters').all().map((r) => r.id);
    } else {
      throw new HttpError(400, 'Informe "ids", "category" ou "all": true');
    }
    return { updated: setLearned(target, learned) };
  }

  // ------------------------------------------------------------------- revisão

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /** Cartas para revisar: só as já estudadas. A resposta nunca é enviada junto. */
  function reviewQueue({ limit = 20, category, all = false, train } = {}, now = new Date()) {
    const trained = parseTrain(train);
    const params = [];
    let sql = `SELECT c.id, c.hanzi, c.pinyin, c.meanings, c.category, p.box, p.due_at, p.reviews
               FROM characters c JOIN progress p ON p.character_id = c.id WHERE p.learned = 1`;
    if (category) {
      sql += ' AND c.category = ?';
      params.push(category);
    }
    const rows = db.prepare(sql).all(...params);
    const due = rows.filter((r) => r.due_at === null || r.due_at <= now.toISOString());
    const pool = all ? rows : due;
    // mais fracas primeiro (caixa menor), embaralhando dentro da mesma caixa
    const byBox = new Map();
    for (const r of pool) byBox.set(r.box, [...(byBox.get(r.box) ?? []), r]);
    const ordered = [...byBox.keys()].sort((a, b) => a - b).flatMap((b) => shuffle(byBox.get(b)));
    // "prompt" traz só o que NÃO está sendo treinado (a dica); o treinado nunca sai daqui.
    const promptOf = (r) => {
      const prompt = {};
      if (!trained.includes('hanzi')) prompt.hanzi = r.hanzi;
      if (!trained.includes('pinyin')) prompt.pinyin = r.pinyin;
      if (!trained.includes('meaning')) prompt.meanings = r.meanings.split(';').map((m) => m.trim());
      return prompt;
    };
    const cards = ordered.slice(0, limit).map((r) => ({
      id: r.id,
      category: r.category,
      isNew: r.reviews === 0,
      prompt: promptOf(r),
    }));
    return { cards, due: due.length, learned: rows.length };
  }

  function answer(id, { pinyin = '', meaning = '', hanzi = '', strictTones = true, train } = {}, now = new Date()) {
    const trained = parseTrain(train);
    const row = requireChar(id);
    const character = toCharacter(row);
    const grade = gradeAnswer(
      character,
      { pinyin: String(pinyin), meaning: String(meaning), hanzi: String(hanzi) },
      { strictTones: strictTones !== false, train: trained },
    );
    return transaction(() => {
      const prog = q.progress.get(id);
      const next = nextSchedule(prog.box, grade.correct, now);
      q.insertLog.run(
        id, now.toISOString(), String(pinyin).slice(0, 200), String(meaning).slice(0, 200),
        grade.pinyin, grade.meaning, grade.correct ? 1 : 0, prog.box, prog.due_at,
      );
      q.updateProgress.run(
        next.box, next.dueAt, prog.reviews + 1, prog.correct + (grade.correct ? 1 : 0), now.toISOString(), id,
      );
      return { ...grade, answer: character, nextReviewAt: next.dueAt, box: next.box };
    });
  }

  /** O usuário discorda da correção automática ("na verdade eu acertei"). */
  function override(id, correct, now = new Date()) {
    if (typeof correct !== 'boolean') throw new HttpError(400, '"correct" deve ser true ou false');
    requireChar(id);
    const log = q.lastLog.get(id);
    if (!log) throw new HttpError(409, 'Nenhuma resposta para corrigir');
    if (!!log.correct === correct) return { correct, box: q.progress.get(id).box };
    return transaction(() => {
      const prog = q.progress.get(id);
      const next = nextSchedule(log.prev_box, correct, new Date(log.answered_at));
      q.updateProgress.run(
        next.box, next.dueAt, prog.reviews, prog.correct + (correct ? 1 : -1), prog.last_reviewed_at, id,
      );
      q.updateLog.run(correct ? 1 : 0, log.id);
      return { correct, box: next.box, nextReviewAt: next.dueAt };
    });
  }

  function stats(now = new Date()) {
    const totals = db
      .prepare('SELECT COUNT(*) AS total, SUM(learned) AS learned FROM progress')
      .get();
    const due = db
      .prepare('SELECT COUNT(*) AS n FROM progress WHERE learned = 1 AND (due_at IS NULL OR due_at <= ?)')
      .get(now.toISOString()).n;
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const today = db
      .prepare('SELECT COUNT(*) AS n, COALESCE(SUM(correct), 0) AS ok FROM review_log WHERE answered_at >= ?')
      .get(startOfDay.toISOString());
    const mastered = db
      .prepare('SELECT COUNT(*) AS n FROM progress WHERE learned = 1 AND box >= 4')
      .get().n;
    return {
      total: totals.total,
      learned: totals.learned ?? 0,
      due,
      mastered,
      reviewedToday: today.n,
      correctToday: today.ok,
    };
  }

  return { listCharacters, listCategories, setLearned, bulkSetLearned, reviewQueue, answer, override, stats };
}
