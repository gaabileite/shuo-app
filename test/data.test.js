import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseCharacterFile } from '../src/db.js';
import { parsePinyin } from '../src/checker.js';

const file = fileURLToPath(new URL('../data/characters.psv', import.meta.url));
const rows = parseCharacterFile(readFileSync(file, 'utf8'));

test('base de caracteres: tamanho razoável e sem duplicatas', () => {
  assert.ok(rows.length >= 400, `só ${rows.length} caracteres`);
  const seen = new Set();
  for (const r of rows) {
    assert.ok(!seen.has(r.hanzi), `duplicado: ${r.hanzi}`);
    seen.add(r.hanzi);
  }
});

test('base de caracteres: cada hanzi é um único caractere CJK', () => {
  for (const r of rows) {
    assert.equal([...r.hanzi].length, 1, `"${r.hanzi}" deve ter 1 caractere`);
    assert.match(r.hanzi, /\p{Script=Han}/u, `"${r.hanzi}" não é hanzi`);
  }
});

test('base de caracteres: pinyin válido (letras latinas, com tom)', () => {
  for (const r of rows) {
    for (const option of r.pinyin.split('/')) {
      assert.match(option, /^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+$/, `pinyin inválido em ${r.hanzi}: ${option}`);
      assert.equal(parsePinyin(option).length, 1, `${r.hanzi}: esperado uma sílaba`);
    }
  }
});

test('base de caracteres: todo caractere tem significado e categoria', () => {
  for (const r of rows) {
    assert.ok(r.meanings.length > 0, r.hanzi);
    assert.ok(r.category, r.hanzi);
  }
});
