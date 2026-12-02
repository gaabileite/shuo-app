import test from 'node:test';
import assert from 'node:assert/strict';
import { gradePinyin, gradeMeaning, gradeAnswer, gradeHanzi } from '../src/checker.js';

test('pinyin: aceita acento, número e rejeita tom errado', () => {
  assert.equal(gradePinyin('nǐ', 'nǐ'), 'correct');
  assert.equal(gradePinyin('nǐ', 'ni3'), 'correct');
  assert.equal(gradePinyin('nǐ', ' NI3 '), 'correct');
  assert.equal(gradePinyin('nǐ', 'ni2'), 'tone');
  assert.equal(gradePinyin('nǐ', 'ni'), 'tone');
  assert.equal(gradePinyin('nǐ', 'nǐn'), 'wrong');
  assert.equal(gradePinyin('nǐ', ''), 'empty');
});

test('pinyin: ü, tom neutro e alternativas', () => {
  assert.equal(gradePinyin('nǚ', 'nü3'), 'correct');
  assert.equal(gradePinyin('nǚ', 'nv3'), 'correct');
  assert.equal(gradePinyin('lǜ', 'lu:4'), 'correct');
  assert.equal(gradePinyin('ma', 'ma'), 'correct');
  assert.equal(gradePinyin('ma', 'ma5'), 'correct');
  assert.equal(gradePinyin('ma', 'ma1'), 'tone');
  assert.equal(gradePinyin('shéi/shuí', 'shui2'), 'correct');
  assert.equal(gradePinyin('shéi/shuí', 'shéi'), 'correct');
  assert.equal(gradePinyin('le/liǎo', 'liao3'), 'correct');
});

test('significado: ignora acento, caixa, artigo e parênteses', () => {
  const m = ['cachorro', 'cão'];
  assert.equal(gradeMeaning(m, 'Cachorro'), 'correct');
  assert.equal(gradeMeaning(m, 'o cachorro'), 'correct');
  assert.equal(gradeMeaning(m, 'cao'), 'correct');
  assert.equal(gradeMeaning(m, 'gato'), 'wrong');
  assert.equal(gradeMeaning(m, ''), 'empty');
  assert.equal(gradeMeaning(['mestre; professor'.split(';')[1].trim()], 'professor'), 'correct');
});

test('significado: vários itens, parcial e erro de digitação', () => {
  assert.equal(gradeMeaning(['ser', 'é'], 'ser, estar'), 'correct');
  assert.equal(gradeMeaning(['classificador geral'], 'classificador'), 'correct');
  assert.equal(gradeMeaning(['o senhor', 'a senhora'], 'senhora'), 'correct');
  assert.equal(gradeMeaning(['cachorro'], 'cachoro'), 'typo');
  assert.equal(gradeMeaning(['cachorro'], 'ca'), 'wrong');
  assert.equal(gradeMeaning(['o quê (em 什么)'.replace(/\(.*\)/, '').trim()], 'o que'), 'correct');
});

test('nota final: ambos precisam estar certos', () => {
  const ch = { pinyin: 'hǎo/hào', meanings: ['bom', 'bem'] };
  assert.equal(gradeAnswer(ch, { pinyin: 'hao3', meaning: 'bom' }).correct, true);
  assert.equal(gradeAnswer(ch, { pinyin: 'hao4', meaning: 'bom' }).correct, true); // alternativa válida
  assert.equal(gradeAnswer(ch, { pinyin: 'hao2', meaning: 'bom' }).correct, false);
  assert.equal(gradeAnswer(ch, { pinyin: 'hao3', meaning: 'ruim' }).correct, false);
});

test('sem exigir tons: sílaba certa com tom errado ou ausente vale', () => {
  const ch = { pinyin: 'nǐ', meanings: ['você'] };
  const loose = { strictTones: false };
  assert.equal(gradeAnswer(ch, { pinyin: 'ni2', meaning: 'você' }, loose).correct, true);
  assert.equal(gradeAnswer(ch, { pinyin: 'ni', meaning: 'você' }, loose).correct, true);
  assert.equal(gradeAnswer(ch, { pinyin: 'ni2', meaning: 'você' }, loose).pinyin, 'tone'); // ainda sinalizado
  assert.equal(gradeAnswer(ch, { pinyin: 'ma3', meaning: 'você' }, loose).correct, false);
  assert.equal(gradeAnswer(ch, { pinyin: 'ni2', meaning: 'você' }).correct, false);
});

test('hanzi: igualdade exata, ignora espaços', () => {
  assert.equal(gradeHanzi('你', '你'), 'correct');
  assert.equal(gradeHanzi('你', ' 你 '), 'correct');
  assert.equal(gradeHanzi('你', '您'), 'wrong');
  assert.equal(gradeHanzi('你', '你好'), 'wrong');
  assert.equal(gradeHanzi('你', ''), 'empty');
});

test('treino parcial: só os campos treinados contam', () => {
  const ch = { hanzi: '你', pinyin: 'nǐ', meanings: ['você'] };
  const onlyMeaning = { train: ['meaning'] };
  assert.equal(gradeAnswer(ch, { meaning: 'você' }, onlyMeaning).correct, true);
  assert.equal(gradeAnswer(ch, { meaning: 'você' }, onlyMeaning).pinyin, 'skipped');
  assert.equal(gradeAnswer(ch, { meaning: 'gato' }, onlyMeaning).correct, false);
  assert.equal(gradeAnswer(ch, { hanzi: '你', meaning: 'gato' }, { train: ['hanzi', 'meaning'] }).correct, false);
});
