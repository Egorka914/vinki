<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

// ======== НАСТРОЙКА ПОЧТЫ ========
// Вставьте сюда НОВЫЙ пароль приложения Mail.ru (старый удалите в Mail.ru!)
const SMTP_USER = 'samoilin.e@mail.ru';
const SMTP_PASSWORD = 'ВСТАВЬТЕ_НОВЫЙ_ПАРОЛЬ_ПРИЛОЖЕНИЯ';
const MAIL_TO = 'samoilin.e@mail.ru';
// =================================

const DATA_DIR = __DIR__ . '/../data';
const ORDERS_FILE = DATA_DIR . '/orders.json';
const MAX_BODY_BYTES = 16384;
const RATE_LIMIT_WINDOW = 60;
const RATE_LIMIT_MAX = 30;

// Создаём папку data при первом запуске
if (!is_dir(DATA_DIR)) {
  @mkdir(DATA_DIR, 0755, true);
}

function json_out(int $status, array $payload): void {
  http_response_code($status);
  echo json_encode($payload, JSON_UNESCAPED_UNICODE);
  exit;
}

function reject(int $status, string $error): void {
  json_out($status, ['error' => $error]);
}

function read_body(): ?array {
  $raw = file_get_contents('php://input', false, null, 0, MAX_BODY_BYTES + 1);
  if ($raw === false) return null;
  if (strlen($raw) > MAX_BODY_BYTES) return null;
  $data = json_decode($raw, true);
  return is_array($data) ? $data : null;
}

function read_json(string $file): array {
  if (!is_file($file)) return [];
  $raw = file_get_contents($file);
  if ($raw === false || trim($raw) === '') return [];
  $raw = preg_replace('/^\xEF\xBB\xBF/', '', $raw); // снимаем BOM
  $data = json_decode($raw, true);
  return is_array($data) ? $data : [];
}

function products_file(): string {
  $inData = DATA_DIR . '/products.json';
  if (is_file($inData)) return $inData;
  return __DIR__ . '/../products.json';
}

function write_json_atomic(string $file, array $data): bool {
  $dir = dirname($file);
  if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) return false;
  $tmp = tempnam($dir, 'tmp');
  if ($tmp === false) return false;
  $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
  if ($json === false) { @unlink($tmp); return false; }
  if (file_put_contents($tmp, $json, LOCK_EX) === false) { @unlink($tmp); return false; }
  return rename($tmp, $file);
}

function read_cities(): array {
  static $cache = null;
  if ($cache !== null) return $cache;
  $file = __DIR__ . '/../cities.js';
  if (!is_file($file)) return $cache = [];
  $raw = file_get_contents($file);
  if ($raw === false) return $cache = [];
  preg_match_all('/"([^"]+)"/u', $raw, $m);
  return $cache = array_values(array_unique($m[1] ?? []));
}

function rate_limit_ok(): bool {
  $file = DATA_DIR . '/.rate.json';
  $now = time();
  $bucket = read_json($file);
  if (!$bucket || ($now - (int)($bucket['window'] ?? 0)) >= RATE_LIMIT_WINDOW) {
    $bucket = ['window' => $now, 'count' => 0];
  }
  if (($bucket['count'] ?? 0) >= RATE_LIMIT_MAX) return false;
  $bucket['count'] = ($bucket['count'] ?? 0) + 1;
  write_json_atomic($file, $bucket);
  return true;
}

function validate_order(array $input): array {
  $id = strtolower(trim((string)($input['id'] ?? '')));
  if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/', $id)) {
    return ['error' => 'Не удалось определить номер заказа.'];
  }
  if (($input['consent'] ?? null) !== true) {
    return ['error' => 'Подтвердите согласие на обработку персональных данных.'];
  }
  $name = trim((string)($input['name'] ?? ''));
  if ($name === '' || mb_strlen($name) > 120) {
    return ['error' => 'Укажите имя длиной до 120 символов.'];
  }
  $phone = trim((string)($input['phone'] ?? ''));
  if (!preg_match('/^\+?[\d\s()\-]+$/', $phone) || !preg_match('/^\d{10,15}$/', preg_replace('/\D/', '', $phone))) {
    return ['error' => 'Укажите телефон с 10–15 цифрами.'];
  }
  $city = trim((string)($input['city'] ?? ''));
  if (!in_array($city, read_cities(), true)) {
    return ['error' => 'Выберите город из списка.'];
  }
  $ribbon = trim((string)($input['ribbon'] ?? ''));
  if (mb_strlen($ribbon) > 180) return ['error' => 'Текст на ленте — до 180 символов.'];
  $note = trim((string)($input['note'] ?? ''));
  if (mb_strlen($note) > 500) return ['error' => 'Пожелания — до 500 символов.'];

  $address = $input['address'] ?? '';
  $method = $input['contactMethod'] ?? '';
  $messenger = $input['messenger'] ?? '';
  $email = $input['email'] ?? '';
  foreach ([[$address, 300], [$method, 40], [$messenger, 160], [$email, 254]] as [$field, $limit]) {
    if (!is_string($field) || mb_strlen($field) > $limit || preg_match('/\p{Cc}/u', $field)) {
      return ['error' => 'Проверьте адрес и контактные данные.'];
    }
  }
  if (mb_strlen(trim($address)) < 3 || trim($method) === '' || ($email !== '' && !filter_var(trim($email), FILTER_VALIDATE_EMAIL))) {
    return ['error' => 'Проверьте способ связи и электронную почту.'];
  }

  $items = $input['items'] ?? null;
  if (!is_array($items) || count($items) < 1 || count($items) > 60) {
    return ['error' => 'Добавьте в заказ от одной до 60 позиций.'];
  }
  $cleanItems = [];
  $seen = [];
  foreach ($items as $item) {
    if (!is_array($item)) return ['error' => 'Проверьте позиции и количество товаров в заказе.'];
    $itemId = $item['id'] ?? null;
    $size = $item['size'] ?? null;
    $qty = $item['quantity'] ?? null;
    if (!is_string($itemId) || !preg_match('/^[1-6]$/', $itemId) || !is_int($size) || $size < 90 || $size > 180 || $size % 10 !== 0 || isset($seen[$itemId . ':' . $size])) {
      return ['error' => 'Проверьте позиции и количество товаров в заказе.'];
    }
    if (!is_int($qty) || $qty < 1 || $qty > 99) {
      return ['error' => 'Проверьте позиции и количество товаров в заказе.'];
    }
    $seen[$itemId . ':' . $size] = true;
    $cleanItems[] = ['id' => $itemId, 'quantity' => $qty, 'size' => $size];
  }
  usort($cleanItems, fn($a, $b) => (int)$a['id'] - (int)$b['id'] ?: $a['size'] <=> $b['size']);

  return [
    'id' => $id,
    'payload' => [
      'name' => $name,
      'phone' => $phone,
      'city' => $city,
      'ribbon' => $ribbon,
      'note' => $note,
      'address' => trim($address),
      'contactMethod' => trim($method),
      'messenger' => trim($messenger),
      'email' => trim($email),
      'consent' => true,
      'items' => $cleanItems,
    ],
  ];
}