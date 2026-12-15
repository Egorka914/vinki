'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { DatabaseSync } = require('node:sqlite');
const cities = new Set(require('./cities.js'));

const root = fs.realpathSync(__dirname);
const host = '127.0.0.1';
const port = 3080;
const localHosts = new Set([`${host}:${port}`, `localhost:${port}`]);
const maxBodyBytes = 16 * 1024;
const windowMs = 60_000;
const maxOrdersPerWindow = 30;
let windowStart = performance.now();
let orderAttempts = 0;

const files = new Set([
  'index.html', 'catalog.html', 'privacy.html', 'styles.css', 'filters.css',
  'app.js', 'filters.js', 'cities.js', 'assets/hero.png', 'assets/catalog.png',
]);
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
};

function isInSite(file) {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function openDatabase() {
  const file = path.resolve(process.env.DARK_ORDERS_DB || path.join(root, '..', '.dark-data', 'orders.sqlite'));
  if (isInSite(file)) throw new Error('DARK_ORDERS_DB должен указывать на файл вне папки сайта.');

  const directory = path.dirname(file);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (isInSite(fs.realpathSync(directory))) throw new Error('Папка базы данных должна находиться вне папки сайта.');

  try {
    fs.closeSync(fs.openSync(file, 'wx', 0o600));
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if (!fs.lstatSync(file).isFile()) throw new Error('База данных должна быть обычным файлом.');

  const database = new DatabaseSync(file);
  database.exec(`
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY NOT NULL,
      created_at TEXT NOT NULL,
      payload TEXT NOT NULL
    ) STRICT;
  `);
  return database;
}

const db = openDatabase();
const insertOrder = db.prepare('INSERT INTO orders (id, created_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING');
const findOrder = db.prepare('SELECT payload FROM orders WHERE id = ?');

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
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Укажите данные заказа.' };

  const id = text(input.id, 36)?.toLowerCase();
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    return { error: 'Не удалось определить номер заказа.' };
  }
  if (input.consent !== true) return { error: 'Подтвердите согласие на обработку персональных данных.' };

  const name = text(input.name, 120);
  if (!name) return { error: 'Укажите имя длиной до 120 символов.' };
  const phone = text(input.phone, 40);
  if (!phone || !/^\+?[\d\s()-]+$/.test(phone) || !/^\d{10,15}$/.test(phone.replace(/\D/g, ''))) {
    return { error: 'Укажите телефон с 10–15 цифрами.' };
  }
  const email = text(input.email ?? '', 254);
  if (email === null || (email && !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email))) {
    return { error: 'Проверьте адрес электронной почты.' };
  }
  const city = text(input.city, 120);
  if (!cities.has(city)) return { error: 'Выберите город из списка.' };
  const address = text(input.address, 300);
  if (!address || address.length < 3) return { error: 'Укажите адрес длиной от 3 до 300 символов.' };

  const date = text(input.date ?? '', 10);
  if (date === null || (date && !isCalendarDate(date))) return { error: 'Проверьте желаемую дату.' };
  const ribbon = text(input.ribbon ?? '', 180, true);
  if (ribbon === null) return { error: 'Укажите текст на ленте длиной до 180 символов.' };

  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 6) {
    return { error: 'Добавьте в заказ от одной до шести позиций.' };
  }
  const items = [];
  const ids = new Set();
  for (const item of input.items) {
    if (!item || typeof item.id !== 'string' || !/^[1-6]$/.test(item.id) || ids.has(item.id) ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      return { error: 'Проверьте позиции и количество товаров в заказе.' };
    }
    ids.add(item.id);
    items.push({ id: item.id, quantity: item.quantity });
  }
  items.sort((first, second) => Number(first.id) - Number(second.id));
  return { id, payload: JSON.stringify({ name, phone, email, city, address, date, ribbon, consent: true, items }) };
}

function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

async function submitOrder(req, res) {
  if (req.headers.origin !== `http://${req.headers.host}` || req.headers['sec-fetch-site'] === 'cross-site') {
    return reject(res, 403, 'Отправьте заказ со страницы сайта.');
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
    return reject(res, 413, 'Размер заказа слишком велик.');
  }
  let input;
  try {
    input = await readBody(req);
  } catch {
    return reject(res, 400, 'Не удалось прочитать данные заказа.');
  }
  if (input === undefined) {
    res.setHeader('Connection', 'close');
    return reject(res, 413, 'Размер заказа слишком велик.');
  }

  const order = validateOrder(input);
  if (order.error) return reject(res, 400, order.error);
  const result = insertOrder.run(order.id, new Date().toISOString(), order.payload);
  if (!result.changes && findOrder.get(order.id)?.payload !== order.payload) {
    return reject(res, 409, 'Номер уже относится к заказу с другими данными.');
  }
  return json(res, result.changes ? 201 : 200, { ok: true });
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
  res.writeHead(200, { 'Content-Type': contentTypes[path.extname(file)], 'Content-Length': stats.size });
  if (req.method === 'HEAD') return res.end();
  await pipeline(fs.createReadStream(absolute), res);
}

async function route(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (!localHosts.has(req.headers.host)) return reject(res, 403, 'Недопустимый адрес сайта.');
  const pathname = req.url.split('?', 1)[0];
  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    return res.end();
  }
  if (pathname === '/api/status' && req.method === 'GET') return json(res, 200, { ready: true });
  if (pathname === '/api/orders' && req.method === 'POST') return submitOrder(req, res);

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

server.on('error', () => {
  db.close();
  console.error('Не удалось запустить локальный сервер на порту 3080.');
  process.exitCode = 1;
});
server.listen(port, host, () => console.log(`Сайт доступен по адресу http://${host}:${port}`));

function stop() {
  server.close(() => db.close());
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
