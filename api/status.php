<?php
declare(strict_types=1);
require __DIR__ . '/config.php';

json_out(200, [
  'ready' => true,
  'storage' => storage_writable(),
  'smtp_configured' => smtp_configured(),
  'openssl' => extension_loaded('openssl'),
  'mbstring' => extension_loaded('mbstring'),
  'json' => extension_loaded('json'),
  'products_file' => is_file(products_file()),
  'cities_file' => is_file(__DIR__ . '/../cities.js'),
  'php' => PHP_VERSION,
  'now' => gmdate('Y-m-d\TH:i:s\Z'),
]);