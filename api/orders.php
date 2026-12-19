<?php
require __DIR__ . '/config.php';
require __DIR__ . '/order-mail.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
  json_out(405, ['error' => 'Метод не поддерживается.']);
}

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = $_SERVER['HTTP_HOST'] ?? '';
if ($origin !== '' && $origin !== 'http://' . $host && $origin !== 'https://' . $host) {
  reject(403, 'Недопустимый источник запроса.');
}

$contentType = $_SERVER['CONTENT_TYPE'] ?? '';
if (!preg_match('~^application/json(\s*;|$)~i', $contentType)) {
  reject(415, 'Требуется формат JSON.');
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

$lock = fopen(ORDERS_FILE . '.lock', 'c');
if ($lock === false || !flock($lock, LOCK_EX)) reject(500, 'Не удалось сохранить заказ.');
$orders = read_json(ORDERS_FILE);
foreach ($orders as $order) {
  if (($order['id'] ?? '') === $id) {
    if (($order['payload'] ?? null) === $payload) {
      fclose($lock);
      json_out(200, ['ok' => true, 'mailed' => (bool)($order['mailed'] ?? false)]);
    }
    fclose($lock);
    reject(409, 'Номер уже относится к заказу с другими данными.');
  }
}

$orders[] = [
  'id' => $id,
  'created_at' => gmdate('Y-m-d\TH:i:s\Z'),
  'payload' => $payload,
];

if (!write_json_atomic(ORDERS_FILE, $orders)) {
  fclose($lock);
  reject(500, 'Не удалось сохранить заказ.');
}

$mailed = send_order_mail($id, $payload);
if ($mailed) {
  $orders[array_key_last($orders)]['mailed'] = true;
  write_json_atomic(ORDERS_FILE, $orders);
}
fclose($lock);
json_out(201, ['ok' => true, 'mailed' => $mailed]);