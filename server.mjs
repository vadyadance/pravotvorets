/**
 * Мини-сервер для сайта юридической практики Дмитрия Рытикова.
 * Без внешних зависимостей: только встроенные модули Node.js (>= 18).
 *
 *   npm start        — запуск на http://127.0.0.1:4173
 *   PORT=8080 npm start
 *   HOST=0.0.0.0 npm start — доступ из локальной сети
 */
import { createServer } from 'node:http';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const DATA_DIR = join(ROOT, 'data');
const LEADS_FILE = join(DATA_DIR, 'leads.jsonl');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 4173;

const MAX_BODY_BYTES = 32 * 1024;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 5;
const MAX_MESSAGE_LENGTH = 1500;

const ALLOWED_TOPICS = new Set([
  '',
  'arbitration',
  'bankruptcy',
  'realty',
  'family',
  'inheritance',
  'tax',
  'other',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
};

/* --------------------------------------------------------------------------
   Вспомогательные функции
   -------------------------------------------------------------------------- */

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function sendNotFound(res, isApi = false) {
  if (isApi) {
    sendJson(res, 404, { ok: false, error: 'Метод не найден.' });
    return;
  }
  const body = '<!doctype html><html lang="ru"><meta charset="utf-8"><title>404 — страница не найдена</title><body style="font-family:Georgia,serif;background:#f2ede4;color:#14231d;padding:48px"><h1>404</h1><p>Страница не найдена. <a href="/" style="color:#7d5a28">На главную</a></p></body></html>';
  res.writeHead(404, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function resolvePublicFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;

  if (decoded === '/' || decoded === '/index.html') return join(ROOT, 'index.html');
  if (decoded === '/favicon.svg') return join(ROOT, 'favicon.svg');
  if (decoded === '/robots.txt') return join(ROOT, 'robots.txt');

  if (!decoded.startsWith('/assets/')) return null;

  const target = resolve(ROOT, `.${decoded}`);
  const assetsRoot = join(ROOT, 'assets') + sep;
  if (!target.startsWith(assetsRoot)) return null;

  // Никаких скрытых файлов и вложенных служебных директив.
  const relative = target.slice(assetsRoot.length);
  if (relative.split(sep).some((part) => part.startsWith('.'))) return null;

  return target;
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/plain; charset=utf-8',
      Allow: 'GET, HEAD',
    });
    res.end('Method Not Allowed');
    return;
  }

  const filePath = resolvePublicFile(pathname);
  if (!filePath) {
    sendNotFound(res);
    return;
  }

  let file;
  try {
    file = await readFile(filePath);
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'EISDIR')) {
      sendNotFound(res);
      return;
    }
    console.error('Ошибка чтения файла:', error.message);
    sendJson(res, 500, { ok: false, error: 'Внутренняя ошибка сервера.' });
    return;
  }

  const ext = extname(filePath).toLowerCase();
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Content-Length': file.length,
    'Cache-Control': ext === '.html' || ext === '.css' || ext === '.js' ? 'no-cache' : 'public, max-age=3600',
  });
  res.end(req.method === 'HEAD' ? undefined : file);
}

/* --------------------------------------------------------------------------
   Ограничение частоты заявок (в памяти процесса)
   -------------------------------------------------------------------------- */

const rateBuckets = new Map();

function getClientKey(req) {
  return req.socket.remoteAddress || 'unknown';
}

function isRateLimited(key) {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter((time) => now - time < RATE_LIMIT_WINDOW_MS);

  // Периодически подчищаем память, чтобы карта не росла бесконечно.
  if (rateBuckets.size > 500) {
    for (const [bucketKey, bucketTimes] of rateBuckets) {
      if (!bucketTimes.some((time) => now - time < RATE_LIMIT_WINDOW_MS)) rateBuckets.delete(bucketKey);
    }
  }

  if (timestamps.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(key, timestamps);
    return true;
  }

  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return false;
}

/* --------------------------------------------------------------------------
   Валидация и сохранение заявки
   -------------------------------------------------------------------------- */

function readJsonBody(req) {
  return new Promise((resolvePromise, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) {
        reject({ status: 413, message: 'Слишком большой объём данных.' });
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolvePromise(raw ? JSON.parse(raw) : null);
      } catch {
        reject({ status: 400, message: 'Некорректный формат запроса.' });
      }
    });

    req.on('error', () => {
      reject({ status: 400, message: 'Не удалось прочитать запрос.' });
    });
  });
}

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

function normalizePhone(value) {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 11 && digits[0] === '8') digits = `7${digits.slice(1)}`;
  if (digits.length !== 11 || digits[0] !== '7') return null;
  return `+7 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9, 11)}`;
}

function validateLead(body) {
  const name = cleanText(body.name);
  if (name.length < 2) return { error: 'Пожалуйста, укажите имя (минимум 2 символа).' };
  if (name.length > 100) return { error: 'Имя слишком длинное (максимум 100 символов).' };

  const phoneRaw = cleanText(body.phone);
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { error: 'Укажите корректный номер телефона в формате +7 (999) 123-45-67.' };

  const email = cleanText(body.email);
  if (email) {
    if (email.length > 254) return { error: 'Адрес электронной почты слишком длинный.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: 'Укажите корректный email или оставьте поле пустым.' };
  }

  const topic = cleanText(body.topic);
  if (!ALLOWED_TOPICS.has(topic)) return { error: 'Неизвестная тема обращения.' };

  const message = cleanText(body.message);
  if (message.length > MAX_MESSAGE_LENGTH) {
    return { error: `Описание ситуации слишком длинное (максимум ${MAX_MESSAGE_LENGTH} символов).` };
  }

  if (body.consent !== true) {
    return { error: 'Нужно согласие на обработку персональных данных.' };
  }

  return { name, phone, email, topic, message };
}

async function handleContact(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Метод не поддерживается.' }, { Allow: 'POST' });
    return;
  }

  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    sendJson(res, 415, { ok: false, error: 'Ожидается запрос в формате JSON.' });
    return;
  }

  const clientKey = getClientKey(req);
  if (isRateLimited(clientKey)) {
    sendJson(res, 429, { ok: false, error: 'Слишком много заявок подряд. Попробуйте через несколько минут.' });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message || 'Некорректный запрос.' });
    return;
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendJson(res, 400, { ok: false, error: 'Некорректный формат заявки.' });
    return;
  }

  // Скрытое поле-ловушка для ботов: отвечаем «успехом», но ничего не сохраняем.
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    sendJson(res, 201, { ok: true, id: randomUUID() });
    return;
  }

  const validated = validateLead(body);
  if (validated.error) {
    sendJson(res, 400, { ok: false, error: validated.error });
    return;
  }

  const lead = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    source: 'website',
    ...validated,
  };

  try {
    await mkdir(DATA_DIR, { recursive: true });
    await appendFile(LEADS_FILE, `${JSON.stringify(lead)}\n`, 'utf8');
  } catch (error) {
    console.error('Не удалось сохранить заявку:', error.message);
    sendJson(res, 500, { ok: false, error: 'Не удалось сохранить заявку. Попробуйте позже или позвоните по телефону.' });
    return;
  }

  console.log(`[${new Date().toISOString()}] Новая заявка ${lead.id} · тема: ${lead.topic || 'не выбрана'}`);
  sendJson(res, 201, { ok: true, id: lead.id });
}

/* --------------------------------------------------------------------------
   HTTP-сервер
   -------------------------------------------------------------------------- */

const server = createServer(async (req, res) => {
  try {
    let url;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      sendJson(res, 400, { ok: false, error: 'Некорректный адрес запроса.' });
      return;
    }

    const { pathname } = url;

    if (pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/contact') {
      await handleContact(req, res);
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendNotFound(res, true);
      return;
    }

    await serveStatic(req, res, pathname);
  } catch (error) {
    console.error('Необработанная ошибка сервера:', error);
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: 'Внутренняя ошибка сервера.' });
    } else {
      res.end();
    }
  }
});

server.listen(PORT, HOST, () => {
  const displayHost = HOST === '0.0.0.0' || HOST === '::' ? 'localhost' : HOST;
  console.log(`Сайт «Дмитрий Рытиков» запущен: http://${displayHost}:${PORT}`);
  console.log(`Заявки сохраняются в: ${LEADS_FILE}`);
  console.log('Остановить сервер: Ctrl+C');
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Порт ${PORT} уже занят. Запустите с другим портом: PORT=${PORT + 1} npm start`);
  } else {
    console.error('Ошибка сервера:', error.message);
  }
  process.exitCode = 1;
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
