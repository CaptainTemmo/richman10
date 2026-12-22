import { createServer as httpServer } from 'node:http';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { check, GameError } from './game.mjs';
import { Rooms } from './rooms.mjs';

const routes = new Set(['/api/create', '/api/join', '/api/action', '/api/state']);
const types = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
}));

async function parseBody(req) {
  check(/^application\/json\s*(;|$)/i.test(req.headers['content-type'] || ''), '请使用 JSON 格式', 415);
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    check(length <= 4096, '请求过大', 413);
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new GameError('JSON 格式错误');
  }
  check(body && typeof body === 'object' && !Array.isArray(body), '需要 JSON 对象');
  return body;
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function sendFile(root, path, req, res) {
  check(req.method === 'GET' || req.method === 'HEAD', '不支持该方法', 405);
  let file;
  try {
    file = path === '/' ? 'index.html' : decodeURIComponent(path.slice(1));
  } catch {
    throw new GameError('无效的文件路径');
  }
  const type = types.get(extname(file).toLowerCase());
  check(path.startsWith('/') && type && !/[\\:\0]/.test(file) &&
    file.split('/').every(part => part && !part.startsWith('.')), '找不到文件', 404);
  // Resolve symlinks as well as textual traversal attempts, including Windows paths.
  const [base, target] = await Promise.all([realpath(root), realpath(join(root, file))]);
  const local = relative(base, target);
  check(local && !isAbsolute(local) && !local.startsWith('..'), '找不到文件', 404);
  const content = await readFile(target);
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': content.length, 'Cache-Control': 'no-cache' });
  res.end(req.method === 'HEAD' ? undefined : content);
}

export function createServer({ webRoot = fileURLToPath(new URL('../web/', import.meta.url)) } = {}) {
  const rooms = new Rooms();
  const server = httpServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const path = req.url.split('?')[0];
      if (!path.startsWith('/api/')) return await sendFile(webRoot, path, req, res);
      // Clients authenticate explicitly with per-seat JSON tokens, never cookies.
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') return res.writeHead(204).end();
      if (path === '/api/health' && req.method === 'GET') return json(res, 200, { ok: true });
      check(routes.has(path), '接口不存在', 404);
      check(req.method === 'POST', '请使用 POST 请求', 405);
      const body = await parseBody(req);
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      const data = await rooms.request(path, body, controller.signal);
      if (!res.destroyed) json(res, 200, data);
    } catch (error) {
      if (res.destroyed) return;
      if (error instanceof GameError) return json(res, error.status, { error: error.message });
      if (['ENOENT', 'EISDIR', 'ENOTDIR', 'EPERM', 'EACCES'].includes(error.code)) {
        return json(res, 404, { error: '找不到文件' });
      }
      console.error(error);
      json(res, 500, { error: '服务器暂时无法处理请求' });
    }
  });
  let timer;
  server.on('listening', () => { timer = setInterval(() => rooms.tick(), 250).unref(); });
  server.on('close', () => clearInterval(timer));
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createServer();
  server.listen(Number(process.env.PORT ?? 3000), process.env.HOST || '0.0.0.0', () => {
    console.log(`潮汐大亨 · http://localhost:${server.address().port}`);
  });
}
