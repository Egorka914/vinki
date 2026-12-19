<?php
require __DIR__ . '/config.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
  json_out(405, ['error' => 'Метод не поддерживается.']);
}

$products = read_json(products_file());
if (!$products) {
  json_out(500, ['error' => 'Каталог недоступен.']);
}
json_out(200, ['products' => $products]);