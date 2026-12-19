'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { sendOrderMail, loadConfig } = require('./order-mail.cjs');
const cities = new Set(require('./cities.js'));

const root = fs.realpathSync(__dirname);
const port = Number(process.env.PORT) || 3088;

const maxBodyBytes = 32 * 1024;
const windowMs = 60_000;
const maxOrdersPerWindow = 60;
let windowStart = performance.now();
let orderAttempts = 0;
const processed = new Map(); // id -> mailed

const files = new Set([
  'index.html', 'catalog.html', 'privacy.html', 'terms.html',
  'styles.css', 'filters.css', 'app.js', 'filters.js', 'cities.js',
  'assets/hero.png', 'assets/catalog.png',
]);

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
};

function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function reject(res, status, error) {
  json(res, status, { error });
}

async function readBody(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBodyBytes) return undefined;
    chunks.push(chunk);
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  return JSON.parse(decoder.decode(Buffer.concat(chunks)));
}

function text(value, maxLength, allowNewlines = false) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const singleLine = allowNewlines ? trimmed.replace(/\r?\n/g, '') : trimmed;
  if (trimmed.length > maxLength || /\p{Cc}/u.test(singleLine)) return null;
  return trimmed;
}

function validateOrder(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Укажите данные заявки.' };
  }

  const id = text(input.id, 36)?.toLowerCase();
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    return { error: 'Не удалось определить номер заявки.' };
  }
  if (input.consent !== true) {
    return { error: 'Подтвердите согласие на обработку персональных данных.' };
  }

  const name = text(input.name, 120);
  if (!name) return { error: 'Укажите имя длиной до 120 символов.' };

  const phone = text(input.phone, 40);
  if (!phone || !/^\+?[\d\s()-]+$/.test(phone) || !/^\d{10,15}$/.test(phone.replace(/\D/g, ''))) {
    return { error: 'Укажите телефон с 10–15 цифрами.' };
  }

  const city = text(input.city, 120);
  if (!cities.has(city)) return { error: 'Выберите город из списка.' };

  const ribbon = text(input.ribbon ?? '', 180, true);
  if (ribbon === null) return { error: 'Текст на ленте — до 180 символов.' };

  const note = text(input.note ?? '', 500, true);
  if (note === null) return { error: 'Пожелания — до 500 символов.' };

  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 60) {
    return { error: 'Добавьте в заявку от одной до 60 позиций.' };
  }
  const address = text(input.address ?? '', 300);
  const contactMethod = text(input.contactMethod, 40);
  const messenger = text(input.messenger ?? '', 160);
  const email = text(input.email ?? '', 254);
  if (!address || address.length < 3 || !contactMethod || messenger === null || email === null ||
      (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return { error: 'Проверьте адрес и контактные данные.' };
  }

  const items = [];
  const ids = new Set();
  for (const item of input.items) {
    if (!item || typeof item.id !== 'string' || !/^[a-z0-9_-]{1,32}$/i.test(item.id) ||
        !Number.isInteger(item.size) || item.size < 90 || item.size > 180 || item.size % 10 !== 0 ||
        ids.has(item.id + ':' + item.size) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      return { error: 'Проверьте позиции и количество товаров в заявке.' };
    }
    ids.add(item.id + ':' + item.size);
    items.push({ id: item.id, quantity: item.quantity, size: item.size });
  }
  items.sort((a, b) => String(a.id).localeCompare(String(b.id)) || a.size - b.size);

  return {
    id,
    payload: JSON.stringify({
      name, phone, city, ribbon, note, address,
      contactMethod, messenger, email, consent: true, items,
    }),
  };
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0].trim();
    return originHost === hostHeader;
  } catch {
    return false;
  }
}

async function submitOrder(req, res) {
  if (!sameOrigin(req) || req.headers['sec-fetch-site'] === 'cross-site') {
    return reject(res, 403, 'Отправьте заявку со страницы сайта.');
  }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    return reject(res, 415, 'Требуется формат JSON.');
  }

  const now = performance.now();
  if (now - windowStart >= windowMs) {
    windowStart = now;
    orderAttempts = 0;
  }
  if (orderAttempts >= maxOrdersPerWindow) {
    res.setHeader('Retry-After', String(Math.ceil((windowMs - (now - windowStart)) / 1000)));
    return reject(res, 429, 'Слишком много попыток. Попробуйте через минуту.');
  }
  orderAttempts += 1;

  if (Number(req.headers['content-length']) > maxBodyBytes) {
    res.setHeader('Connection', 'close');
    return reject(res, 413, 'Размер заявки слишком велик.');
  }
  let input;
  try {
    input = await readBody(req);
  } catch {
    return reject(res, 400, 'Не удалось прочитать данные заявки.');
  }
  if (input === undefined) {
    res.setHeader('Connection', 'close');
    return reject(res, 413, 'Размер заявки слишком велик.');
  }

  const order = validateOrder(input);
  if (order.error) return reject(res, 400, order.error);

  if (processed.has(order.id)) {
    return json(res, 200, { ok: true, mailed: processed.get(order.id) });
  }

  const mailed = await sendOrderMail(order.id, order.payload);
  processed.set(order.id, mailed);
  if (processed.size > 1000) {
    const firstKey = processed.keys().next().value;
    processed.delete(firstKey);
  }
  return json(res, mailed ? 201 : 200, { ok: true, mailed });
}

async function staticFile(req, res, file) {
  const expected = path.join(root, file);
  let absolute;
  let stats;
  try {
    absolute = await fs.promises.realpath(expected);
    stats = await fs.promises.stat(absolute);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return reject(res, 404, 'Страница не найдена.');
  }
  if (absolute !== expected || !stats.isFile()) return reject(res, 404, 'Страница не найдена.');
  res.writeHead(200, {
    'Content-Type': contentTypes[path.extname(file)],
    'Content-Length': stats.size,
  });
  if (req.method === 'HEAD') return res.end();
  await pipeline(fs.createReadStream(absolute), res);
}

async function route(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const pathname = req.url.split('?', 1)[0];
  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    return res.end();
  }
  if (['/api/status', '/api/status.php'].includes(pathname) && req.method === 'GET') {
    return json(res, 200, { ready: true });
  }
  if (pathname === '/api/products.php' && req.method === 'GET') {
    const candidates = [
      path.join(root, 'products.json'),
      path.join(root, 'data', 'products.json'),
    ];
    let lastError = 'файл не найден';
    for (const file of candidates) {
      try {
        const raw = await fs.promises.readFile(file, 'utf8');
        const products = JSON.parse(raw.replace(/^\uFEFF/, ''));
        return json(res, 200, { products });
      } catch (err) {
        lastError = file + ': ' + err.message;
      }
    }
    console.error('[products] ' + lastError);
    return reject(res, 500, 'Каталог недоступен: ' + lastError);
  }
  if (['/api/orders', '/api/orders.php'].includes(pathname) && req.method === 'POST') {
    return submitOrder(req, res);
  }

  const file = pathname === '/' ? 'index.html' : pathname.startsWith('/') && pathname.slice(1);
  if (files.has(file) && (req.method === 'GET' || req.method === 'HEAD')) return staticFile(req, res, file);
  return reject(res, 404, 'Страница не найдена.');
}

const server = http.createServer({ headersTimeout: 10_000, requestTimeout: 15_000 }, (req, res) => {
  route(req, res).catch(() => {
    if (res.destroyed) return;
    if (res.headersSent) return res.destroy();
    reject(res, 500, 'Не удалось обработать запрос.');
  });
});

server.on('error', (err) => {
  console.error('Сервер не запустился: ' + err.message);
  process.exitCode = 1;
});

server.listen(port, '0.0.0.0', () => {
  console.log('Сайт доступен на порту ' + port);
  const cfg = loadConfig();
  if (!cfg.pass || cfg.pass.includes('ВСТАВЬТЕ')) {
    console.warn('⚠️  В config.cjs не указан пароль приложения Mail.ru.');
    console.warn('   Вставьте новый пароль и перезапустите сервер.');
  } else {
    console.log('✓ Почта настроена: ' + cfg.user + ' → ' + cfg.recipient);
  }
});

function stop() {
  server.close(() => process.exit(0));
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);