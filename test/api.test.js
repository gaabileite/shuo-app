import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';

let server;
let base;

before(async () => {
  server = createServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

test('começa sem nada estudado e a fila de revisão vem vazia', async () => {
  const chars = (await api('/api/characters')).body;
  assert.ok(chars.length >= 400);
  assert.ok(chars.every((c) => c.learned === false));
  const queue = (await api('/api/review/queue')).body;
  assert.deepEqual(queue.cards, []);
  assert.equal(queue.learned, 0);
});

test('só os caracteres marcados como estudados entram na revisão', async () => {
  const chars = (await api('/api/characters')).body;
  const ni = chars.find((c) => c.hanzi === '你');
  const wo = chars.find((c) => c.hanzi === '我');

  let r = await api(`/api/characters/${ni.id}/learned`, { method: 'PUT', body: { learned: true } });
  assert.equal(r.status, 200);
  r = await api('/api/characters/learned', { method: 'POST', body: { ids: [wo.id], learned: true } });
  assert.equal(r.body.updated, 1);

  const queue = (await api('/api/review/queue')).body;
  assert.deepEqual(queue.cards.map((c) => c.prompt.hanzi).sort(), ['你', '我'].sort());
  // a resposta nunca vai junto com a carta: no treino padrão a dica é só o hanzi
  assert.ok(queue.cards.every((c) => Object.keys(c.prompt).join() === 'hanzi'));
});

test('responder: acerto sobe de caixa e some da fila; erro volta já', async () => {
  const ni = (await api('/api/characters?q=你')).body[0];
  const wo = (await api('/api/characters?q=我')).body[0];

  const ok = (await api(`/api/review/${ni.id}/answer`, { method: 'POST', body: { pinyin: 'ni3', meaning: 'você' } })).body;
  assert.equal(ok.correct, true);
  assert.equal(ok.box, 1);
  assert.equal(ok.answer.pinyin, 'nǐ');
  assert.deepEqual(ok.answer.meanings, ['você', 'tu']);

  const bad = (await api(`/api/review/${wo.id}/answer`, { method: 'POST', body: { pinyin: 'wo2', meaning: 'eu' } })).body;
  assert.equal(bad.correct, false);
  assert.equal(bad.pinyin, 'tone');
  assert.equal(bad.meaning, 'correct');
  assert.equal(bad.box, 0);

  const queue = (await api('/api/review/queue')).body;
  assert.deepEqual(queue.cards.map((c) => c.prompt.hanzi), ['我']);
  const all = (await api('/api/review/queue?all=1')).body;
  assert.equal(all.cards.length, 2);
});

test('override: o usuário corrige a nota automática', async () => {
  const wo = (await api('/api/characters?q=我')).body[0];
  const r = (await api(`/api/review/${wo.id}/override`, { method: 'POST', body: { correct: true } })).body;
  assert.equal(r.correct, true);
  assert.equal(r.box, 1);
  const stats = (await api('/api/stats')).body;
  assert.equal(stats.learned, 2);
  assert.equal(stats.due, 0);
  assert.equal(stats.reviewedToday, 2);
  assert.equal(stats.correctToday, 2);
});

test('strictTones=false aceita tom errado', async () => {
  const ni = (await api('/api/characters?q=你')).body[0];
  const r = (await api(`/api/review/${ni.id}/answer`, { method: 'POST', body: { pinyin: 'ni2', meaning: 'você', strictTones: false } })).body;
  assert.equal(r.pinyin, 'tone');
  assert.equal(r.correct, true);
});

test('marcar categoria inteira e desmarcar', async () => {
  const cats = (await api('/api/categories')).body;
  const numeros = cats.find((c) => c.name === 'Números');
  assert.equal(numeros.learned, 0);
  await api('/api/characters/learned', { method: 'POST', body: { category: 'Números', learned: true } });
  const after = (await api('/api/categories')).body.find((c) => c.name === 'Números');
  assert.equal(after.learned, after.total);
  await api('/api/characters/learned', { method: 'POST', body: { category: 'Números', learned: false } });
  const back = (await api('/api/categories')).body.find((c) => c.name === 'Números');
  assert.equal(back.learned, 0);
});

test('validações e erros', async () => {
  assert.equal((await api('/api/characters/999999/learned', { method: 'PUT', body: { learned: true } })).status, 404);
  assert.equal((await api('/api/characters/1/learned', { method: 'PUT', body: { learned: 'sim' } })).status, 400);
  assert.equal((await api('/api/characters/learned', { method: 'POST', body: { learned: true } })).status, 400);
  assert.equal((await api('/api/rota-inexistente')).status, 404);
  const res = await fetch(base + '/../../etc/passwd');
  assert.notEqual(res.status, 200);
});

test('serve o frontend', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
});

test('modos de treino: a fila só entrega o que não é treinado', async () => {
  const prompts = async (train) => (await api(`/api/review/queue?all=1&limit=1&train=${train}`)).body.cards[0].prompt;
  assert.deepEqual(Object.keys(await prompts('pinyin,meaning')), ['hanzi']);
  assert.deepEqual(Object.keys(await prompts('pinyin')).sort(), ['hanzi', 'meanings']);
  assert.deepEqual(Object.keys(await prompts('meaning')).sort(), ['hanzi', 'pinyin']);
  assert.deepEqual(Object.keys(await prompts('hanzi')).sort(), ['meanings', 'pinyin']);
  assert.deepEqual(Object.keys(await prompts('hanzi,meaning')), ['pinyin']);
  assert.equal((await api('/api/review/queue?train=hanzi,pinyin,meaning')).status, 400);
  assert.equal((await api('/api/review/queue?train=cor')).status, 400);
});

test('treinar o caractere: corrige o hanzi digitado', async () => {
  const wo = (await api('/api/characters?q=我')).body[0];
  const train = ['hanzi'];
  const ok = (await api(`/api/review/${wo.id}/answer`, { method: 'POST', body: { hanzi: ' 我 ', train } })).body;
  assert.equal(ok.hanzi, 'correct');
  assert.equal(ok.pinyin, 'skipped');
  assert.equal(ok.correct, true);
  const bad = (await api(`/api/review/${wo.id}/answer`, { method: 'POST', body: { hanzi: '你', train } })).body;
  assert.equal(bad.correct, false);
  const both = (await api(`/api/review/${wo.id}/answer`, { method: 'POST', body: { hanzi: '我', pinyin: 'wo2', train: ['hanzi', 'pinyin'] } })).body;
  assert.equal(both.pinyin, 'tone');
  assert.equal(both.correct, false);
  assert.equal((await api(`/api/review/${wo.id}/answer`, { method: 'POST', body: { train: ['hanzi', 'pinyin', 'meaning'] } })).status, 400);
});
