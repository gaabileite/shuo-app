import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS characters (
  id        INTEGER PRIMARY KEY,
  hanzi     TEXT NOT NULL UNIQUE,
  pinyin    TEXT NOT NULL,
  meanings  TEXT NOT NULL,          -- significados separados por ";"
  category  TEXT NOT NULL,
  position  INTEGER NOT NULL        -- ordem no arquivo de dados
);

CREATE TABLE IF NOT EXISTS progress (
  character_id     INTEGER PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  learned          INTEGER NOT NULL DEFAULT 0,   -- o usuário já viu em aula?
  learned_at       TEXT,
  box              INTEGER NOT NULL DEFAULT 0,
  due_at           TEXT,                          -- NULL = nunca revisado
  reviews          INTEGER NOT NULL DEFAULT 0,
  correct          INTEGER NOT NULL DEFAULT 0,
  last_reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS review_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id   INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  answered_at    TEXT NOT NULL,
  pinyin_answer  TEXT,
  meaning_answer TEXT,
  pinyin_status  TEXT,
  meaning_status TEXT,
  correct        INTEGER NOT NULL,
  overridden     INTEGER NOT NULL DEFAULT 0,
  prev_box       INTEGER NOT NULL,
  prev_due_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_log_char ON review_log(character_id, id);
CREATE INDEX IF NOT EXISTS idx_progress_due ON progress(learned, due_at);
`;

export function openDb(path = ':memory:') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return db;
}

/** Lê o arquivo .psv (hanzi|pinyin|significados|categoria). */
export function parseCharacterFile(text) {
  const rows = [];
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('|').map((p) => p.trim());
    if (parts.length !== 4 || parts.some((p) => !p)) {
      throw new Error(`Linha ${i + 1} inválida no arquivo de caracteres: "${raw}"`);
    }
    const [hanzi, pinyin, meanings, category] = parts;
    rows.push({
      hanzi,
      pinyin,
      meanings: meanings.split(';').map((m) => m.trim()).filter(Boolean),
      category,
    });
  }
  return rows;
}

/**
 * Insere/atualiza os caracteres sem tocar no progresso do usuário.
 * Pode ser rodado a cada inicialização do servidor.
 */
export function seedCharacters(db, filePath) {
  const rows = parseCharacterFile(readFileSync(filePath, 'utf8'));
  const upsert = db.prepare(`
    INSERT INTO characters (hanzi, pinyin, meanings, category, position)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(hanzi) DO UPDATE SET
      pinyin = excluded.pinyin, meanings = excluded.meanings,
      category = excluded.category, position = excluded.position`);
  const ensureProgress = db.prepare(
    'INSERT OR IGNORE INTO progress (character_id) SELECT id FROM characters WHERE hanzi = ?',
  );
  db.exec('BEGIN');
  try {
    rows.forEach((r, i) => {
      upsert.run(r.hanzi, r.pinyin, r.meanings.join('; '), r.category, i);
      ensureProgress.run(r.hanzi);
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return rows.length;
}

export function toCharacter(row) {
  return {
    id: row.id,
    hanzi: row.hanzi,
    pinyin: row.pinyin,
    meanings: row.meanings.split(';').map((m) => m.trim()),
    category: row.category,
  };
}
