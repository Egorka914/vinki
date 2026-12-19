<?php
declare(strict_types=1);
require __DIR__ . '/config.php';
require __DIR__ . '/order-mail.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
  json_out(405, ['error' => 'Метод не поддерживается.']);
}

// CSRF / same-origin: проверяем Origin, а при его отсутствии — Sec-Fetch-Site
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = $_SERVER['HTTP_HOST'] ?? '';
$fetchSite = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
$allowedOrigins = ['http://' . $host, 'https://' . $host];

if ($origin !== '') {
  if (!in_array($origin, $allowedOrigins, true)) {
    reject(403, 'Недопустимый источник запроса.');
  }
} elseif ($fetchSite !== '' && !in_array($fetchSite, ['same-origin', 'same-site', 'none'], true)) {
  reject(403, 'Недопустимый источник запроса.');
}

$contentType = $_SERVER['CONTENT_TYPE'] ?? '';
if (!preg_match('~^application/json(\s*;|$)~i', $contentType)) {
  reject(415, 'Требуется формат JSON.');
}

if (!storage_writable()) {
  reject(500, 'Хранилище заказов недоступно. Сообщите продавцу: samoilin.e@mail.ru.');
}

if (!rate_limit_ok()) {
  header('Retry-After: ' . RATE_LIMIT_WINDOW);
  reject(429, 'Слишком много попыток. Попробуйте через минуту.');
}

$input = read_body();
if ($input === null) reject(400, 'Не удалось прочитать данные заказа.');

$result = validate_order($input);
if (isset($result['error'])) reject(400, $result['error']);

$id = $result['id'];
$payload = $result['payload'];

// 1) Сохраняем заказ под локом
$lock = fopen(ORDERS_FILE . '.lock', 'c');
if ($lock === false || !flock($lock, LOCK_EX)) reject(500, 'Не удалось сохранить заказ.');

$orders = read_json(ORDERS_FILE);
$existingIndex = null;
foreach ($orders as $i => $order) {
  if (($order['id'] ?? '') === $id) {
    if (($order['payload'] ?? null) === $payload) {
      $existingIndex = $i;
      break;
    }
    fclose($lock);
    reject(409, 'Номер уже относится к заказу с другими данными. Обновите корзину.');
  }
}

if ($existingIndex === null) {
  $orders[] = [
    'id' => $id,
    'created_at' => gmdate('Y-m-d\TH:i:s\Z'),
    'payload' => $payload,
    'mailed' => false,
  ];
  if (!write_json_atomic(ORDERS_FILE, $orders)) {
    fclose($lock);
    reject(500, 'Не удалось сохранить заказ.');
  }
  $existingIndex = count($orders) - 1;
} else {
  // идемпотентный повтор — заказ уже есть
  $alreadyMailed = (bool)($orders[$existingIndex]['mailed'] ?? false);
  fclose($lock);
  json_out(200, ['ok' => true, 'mailed' => $alreadyMailed, 'duplicate' => true]);
}

flock($lock, LOCK_UN);
fclose($lock);

// 2) Отправляем письмо ВНЕ лока, чтобы не блокировать других
// Если доступен PHP-FPM — отдаём ответ клиенту сразу и отправляем письмо после
$sendAfterResponse = function () use ($id, $payload) {
  $mailed = send_order_mail($id, $payload);

  // 3) Обновляем флаг mailed под коротким локом
  $lock2 = @fopen(ORDERS_FILE . '.lock', 'c');
  if ($lock2 !== false && flock($lock2, LOCK_EX)) {
    $fresh = read_json(ORDERS_FILE);
    foreach ($fresh as &$row) {
      if (($row['id'] ?? '') === $id) {
        $row['mailed'] = $mailed;
        $row['mailed_at'] = gmdate('Y-m-d\TH:i:s\Z');
        break;
      }
    }
    unset($row);
    write_json_atomic(ORDERS_FILE, $fresh);
    flock($lock2, LOCK_UN);
    fclose($lock2);
  }
  return $mailed;
};

if (function_exists('fastcgi_finish_request')) {
  // Отдаём ответ клиенту, затем отправляем письмо
  http_response_code(201);
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode(['ok' => true, 'mailed' => null, 'queued' => true], JSON_UNESCAPED_UNICODE);
  fastcgi_finish_request();
  $sendAfterResponse();
  exit;
}

// Fallback (mod_php / CGI): отправляем синхронно, но вне лока
$mailed = $sendAfterResponse();
json_out(201, ['ok' => true, 'mailed' => $mailed]);