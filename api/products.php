<?php
declare(strict_types=1);
require __DIR__ . '/config.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
  json_out(405, ['error' => 'Метод не поддерживается.']);
}

$file = products_file();
if (!is_file($file)) {
  json_out(500, ['error' => 'Каталог недоступен.']);
}

$etag = '"' . md5_file($file) . '"';
if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) {
  http_response_code(304);
  header('ETag: ' . $etag);
  exit;
}
header('ETag: ' . $etag);
header('Cache-Control: public, max-age=60');

$products = read_json($file);
if (!$products) {
  json_out(500, ['error' => 'Каталог недоступен.']);
}
json_out(200, ['products' => $products]);