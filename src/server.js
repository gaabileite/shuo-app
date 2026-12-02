import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize, extname, sep } from 'node:path';
import { openDb, seedCharacters } from './db.js';
import { createService, HttpError } from './service.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = join(ROOT, 'public');
const DATA_FILE = join(ROOT, 'data', 'characters.psv');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(data);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100_000) throw new HttpError(413, 'Corpo da requisição muito grande');
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'JSON inválido');
  }
}

const intParam = (value, name) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${name} inválido`);
  return n;
};

async function handleApi(service, req, res, url) {
  const { pathname, searchParams } = url;
  const method = req.method;
  let m;

  if (method === 'GET' && pathname === '/api/characters') {
    return sendJson(res, 200, service.listCharacters({
      category: searchParams.get('category') || undefined,
      learned: searchParams.get('learned') ?? undefined,
      search: searchParams.get('q') || undefined,
    }));
  }
  if (method === 'GET' && pathname === '/api/categories') {
    return sendJson(res, 200, service.listCategories());
  }
  if (method === 'POST' && pathname === '/api/characters/learned') {
    return sendJson(res, 200, service.bulkSetLearned(await readBody(req)));
  }
  if (method === 'PUT' && (m = pathname.match(/^\/api\/characters\/(\d+)\/learned$/))) {
    const { learned } = await readBody(req);
    if (typeof learned !== 'boolean') throw new HttpError(400, '"learned" deve ser true ou false');
    service.setLearned([intParam(m[1], 'id')], learned);
    return sendJson(res, 200, { id: Number(m[1]), learned });
  }
  if (method === 'GET' && pathname === '/api/review/queue') {
    const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 20, 1), 200);
    return sendJson(res, 200, service.reviewQueue({
      limit,
      category: searchParams.get('category') || undefined,
      all: searchParams.get('all') === '1',
      train: searchParams.get('train') || undefined,
    }));
  }
  if (method === 'POST' && (m = pathname.match(/^\/api\/review\/(\d+)\/answer$/))) {
    return sendJson(res, 200, service.answer(intParam(m[1], 'id'), await readBody(req)));
  }
  if (method === 'POST' && (m = pathname.match(/^\/api\/review\/(\d+)\/override$/))) {
    const { correct } = await readBody(req);
    return sendJson(res, 200, service.override(intParam(m[1], 'id'), correct));
  }
  if (method === 'GET' && pathname === '/api/stats') {
    return sendJson(res, 200, service.stats());
  }
  throw new HttpError(404, 'Rota não encontrada');
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Método não permitido');
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = normalize(join(PUBLIC_DIR, rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + sep)) throw new HttpError(403, 'Acesso negado');
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    throw new HttpError(404, 'Arquivo não encontrado');
  }
}

export function createServer({ dbPath = process.env.DB_PATH || join(ROOT, 'data', 'shuo.db') } = {}) {
  const db = openDb(dbPath);
  seedCharacters(db, DATA_FILE);
  const service = createService(db);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await handleApi(service, req, res, url);
      else await serveStatic(req, res, url.pathname);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      if (res.headersSent) return res.end();
      if ((req.url ?? '').startsWith('/api/')) {
        sendJson(res, status, { error: status === 500 ? 'Erro interno' : err.message });
      } else {
        res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(status === 500 ? 'Erro interno' : err.message);
      }
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, () => {
    console.log(`Shuō (说) rodando em http://localhost:${port}`);
  });
}
