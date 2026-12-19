'use strict';

const tls = require('node:tls');
const fs = require('node:fs');
const path = require('node:path');

const smtpHost = 'smtp.mail.ru';
const smtpPort = 465;

function loadConfig() {
  let cfg = {};
  try { cfg = require('./config.cjs'); } catch { /* нет файла — берём env */ }
  return {
    user: (process.env.VENKI_SMTP_USER || cfg.smtpUser || '').trim(),
    pass: (process.env.VENKI_SMTP_PASSWORD || cfg.smtpPass || '').trim(),
    recipient: (process.env.VENKI_MAIL_TO || cfg.recipient || cfg.smtpUser || '').trim(),
  };
}

function loadProducts() {
  const candidates = [
    path.join(__dirname, 'products.json'),
    path.join(__dirname, 'data', 'products.json'),
  ];
  for (const file of candidates) {
    try {
      const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
      const data = JSON.parse(raw);
      if (Array.isArray(data)) return data;
    } catch { /* пробуем следующий */ }
  }
  return [];
}

function formatOrder(id, payload) {
  const order = JSON.parse(payload);
  const products = loadProducts();
  const fmt = (n) => new Intl.NumberFormat('ru-RU').format(Math.round(n)) + ' ₽';
  let total = 0;

  const items = order.items.map((item) => {
    const product = products.find((p) => p.id === item.id);
    const base = parseInt(product?.height, 10) || 120;
    const price = product?.price
      ? Math.round((product.price * item.size) / base / 100) * 100
      : 0;
    const sum = price * item.quantity;
    total += sum;
    return (
      (product?.name || item.id) + ' · ' + item.size + ' см × ' + item.quantity +
      (price ? ' — ' + fmt(price) + ' (итого ' + fmt(sum) + ')' : '')
    );
  });

  return [
    'Заявка № ' + id,
    ...items,
    'Итого по каталогу: ' + (total ? fmt(total) : '—'),
    '',
    'Покупатель: ' + order.name,
    'Телефон: ' + order.phone,
    'Связь: ' + order.contactMethod + ' ' + (order.messenger || '—'),
    'Почта: ' + (order.email || '—'),
    'Доставка: ' + order.city + ', ' + order.address,
    'Лента: ' + (order.ribbon || '—'),
    'Пожелания: ' + (order.note || '—'),
  ].join('\r\n');
}

function buildMessage(id, payload) {
  const { user, recipient } = loadConfig();
  const text = formatOrder(id, payload);
  const encoded = Buffer.from(text, 'utf8').toString('base64').match(/.{1,76}/g).join('\r\n');
  return [
    'From: ' + user,
    'To: ' + recipient,
    'Date: ' + new Date().toUTCString(),
    'Subject: Venki order ' + id,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encoded,
    '',
  ].join('\r\n');
}

function smtpSend({ user, password, recipient, message }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok, reason) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve({ ok, reason });
    };

    const socket = tls.connect({
      host: smtpHost,
      port: smtpPort,
      servername: smtpHost,
      rejectUnauthorized: true,
    });

    socket.setTimeout(15000, () => finish(false, 'timeout 15s'));
    socket.on('error', (err) => finish(false, 'TLS: ' + err.message));
    socket.on('close', () => finish(false, 'closed before completion'));

    let buffer = '';
    let step = 'greet';
    const send = (line) => socket.write(line + '\r\n');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      while (true) {
        const lines = buffer.split(/\r?\n/);
        let endIdx = -1;
        for (let i = 0; i < lines.length - 1; i++) {
          if (/^\d{3} /.test(lines[i])) { endIdx = i; break; }
        }
        if (endIdx === -1) break;

        const responseLines = lines.slice(0, endIdx + 1);
        buffer = lines.slice(endIdx + 1).join('\r\n');
        const finalLine = responseLines[responseLines.length - 1];
        const code = Number(finalLine.slice(0, 3));
        const text = responseLines.join('\n');

        if (step === 'greet') {
          if (code !== 220) return finish(false, 'GREET: ' + text);
          step = 'ehlo';
          send('EHLO localhost');
        } else if (step === 'ehlo') {
          if (code !== 250) return finish(false, 'EHLO: ' + text);
          step = 'auth';
          const token = Buffer.from('\0' + user + '\0' + password, 'utf8').toString('base64');
          send('AUTH PLAIN ' + token);
        } else if (step === 'auth') {
          if (code !== 235) return finish(false, 'AUTH: ' + text);
          step = 'mail';
          send('MAIL FROM:<' + user + '>');
        } else if (step === 'mail') {
          if (code !== 250) return finish(false, 'MAIL FROM: ' + text);
          step = 'rcpt';
          send('RCPT TO:<' + recipient + '>');
        } else if (step === 'rcpt') {
          if (code !== 250 && code !== 251) return finish(false, 'RCPT TO: ' + text);
          step = 'data';
          send('DATA');
        } else if (step === 'data') {
          if (code !== 354) return finish(false, 'DATA: ' + text);
          step = 'body';
          const normalized = message.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
          socket.write(normalized + '\r\n.\r\n');
        } else if (step === 'body') {
          if (code !== 250) return finish(false, 'BODY: ' + text);
          step = 'quit';
          send('QUIT');
          finish(true, 'OK');
        } else {
          finish(true, 'OK');
        }
      }
    });
  });
}

async function sendOrderMail(id, payload) {
  const { user, pass, recipient } = loadConfig();

  if (!pass || pass.includes('ВСТАВЬТЕ')) {
    console.error('[mail] Пароль SMTP не задан. Вставьте новый пароль приложения в config.cjs');
    return false;
  }

  const message = buildMessage(id, payload);
  const result = await smtpSend({ user, password: pass, recipient, message });

  if (result.ok) {
    console.log('[mail] Заявка ' + id + ' отправлена на ' + recipient);
    return true;
  }

  console.error('[mail] Ошибка отправки ' + id + ': ' + result.reason);
  return false;
}

module.exports = { sendOrderMail, loadConfig };