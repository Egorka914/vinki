<?php
declare(strict_types=1);

function smtp_expect($socket, int $code): bool {
  for ($line = 0; $line < 40; $line++) {
    $reply = fgets($socket, 1024);
    if ($reply === false || substr($reply, 0, 3) !== (string)$code) return false;
    if (($reply[3] ?? '') === ' ') return true;
    if (($reply[3] ?? '') !== '-') return false;
  }
  return false;
}

function smtp_write_all($socket, string $data): bool {
  $written = 0;
  $len = strlen($data);
  while ($written < $len) {
    $n = @fwrite($socket, substr($data, $written));
    if ($n === false || $n === 0) return false;
    $written += $n;
  }
  return true;
}

function format_price_php(float $n): string {
  return number_format(round($n), 0, ',', ' ') . ' ₽';
}

function encode_header(string $value): string {
  // RFC 2047 для кириллицы в заголовках
  if (preg_match('/^[\x20-\x7E]*$/', $value)) return $value;
  return '=?UTF-8?B?' . base64_encode($value) . '?=';
}

function send_order_mail(string $id, array $payload): bool {
  $recipient = defined('MAIL_TO') ? MAIL_TO : 'samoilin.e@mail.ru';
  $user = defined('SMTP_USER') ? SMTP_USER : $recipient;
  $fromName = defined('MAIL_FROM_NAME') ? MAIL_FROM_NAME : 'Сайт';

  $password = '';
  if (defined('SMTP_PASSWORD') && SMTP_PASSWORD !== '' && !str_contains(SMTP_PASSWORD, 'ВСТАВЬТЕ')) {
    $password = SMTP_PASSWORD;
  } else {
    $env = getenv('VENKI_SMTP_PASSWORD');
    if ($env) $password = $env;
  }
  if (!$password || !filter_var($user, FILTER_VALIDATE_EMAIL)) {
    error_log('[mail] Пароль SMTP не задан в api/config.php');
    return false;
  }
  if (!extension_loaded('openssl')) {
    error_log('[mail] Расширение openssl не загружено — TLS недоступен');
    return false;
  }

  $socket = @stream_socket_client('tls://smtp.mail.ru:465', $errno, $error, 8);
  if ($socket === false) {
    error_log('[mail] Не удалось подключиться к smtp.mail.ru: ' . $error);
    return false;
  }
  stream_set_timeout($socket, 8);
  stream_set_blocking($socket, true);

  try {
    if (!smtp_expect($socket, 220)) { error_log('[mail] GREET failed'); return false; }
    $steps = [
      ['EHLO localhost', 250],
      ['AUTH LOGIN', 334],
      [base64_encode($user), 334],
      [base64_encode($password), 235],
      ['MAIL FROM:<' . $user . '>', 250],
      ['RCPT TO:<' . $recipient . '>', 250],
      ['DATA', 354],
    ];
    foreach ($steps as [$line, $code]) {
      if (!smtp_write_all($socket, $line . "\r\n") || !smtp_expect($socket, $code)) {
        error_log('[mail] SMTP step failed at: ' . preg_replace('/\s+/', ' ', substr($line, 0, 40)));
        return false;
      }
    }

    $products = read_json(products_file());
    $lines = ['Заказ № ' . $id, ''];
    $total = 0;
    $hasUnpriced = false;
    foreach ($payload['items'] as $item) {
      $product = null;
      foreach ($products as $p) {
        if (($p['id'] ?? '') === $item['id']) { $product = $p; break; }
      }
      $base = 120;
      if ($product && preg_match('/(\d+)/', (string)($product['height'] ?? ''), $m)) {
        $base = (int)$m[1] ?: 120;
      }
      $price = 0;
      if ($product && isset($product['price'])) {
        $price = round((float)$product['price'] * $item['size'] / $base / 100) * 100;
      } else {
        $hasUnpriced = true;
      }
      $sum = $price * $item['quantity'];
      $total += $sum;
      $name = $product['name'] ?? ('Товар #' . $item['id']);
      $line = $name . ' · ' . $item['size'] . ' см × ' . $item['quantity'];
      if ($price > 0) {
        $line .= ' — ' . format_price_php($price) . ' (итого ' . format_price_php($sum) . ')';
      } else {
        $line .= ' — цена по запросу';
      }
      $lines[] = $line;
    }
    $lines[] = '';
    if ($hasUnpriced) {
      $lines[] = '⚠️ Часть позиций не найдена в каталоге на сервере — цены уточните вручную.';
    }
    $lines[] = 'Итого по каталогу: ' . ($total > 0 ? format_price_php($total) : '—');
    $lines[] = '';
    foreach (['name'=>'Покупатель', 'phone'=>'Телефон', 'contactMethod'=>'Связь', 'messenger'=>'Контакт',
              'email'=>'Почта', 'city'=>'Город', 'address'=>'Адрес', 'ribbon'=>'Лента', 'note'=>'Пожелания'] as $field=>$label) {
      if (($payload[$field] ?? '') !== '') $lines[] = $label . ': ' . $payload[$field];
    }
    $lines[] = '';
    $lines[] = '—';
    $lines[] = 'Способ связи выбран покупателем: ' . ($payload['contactMethod'] ?? '—');
    $lines[] = 'Чтобы ответить покупателю, просто нажмите «Ответить» в этом письме.';
    $body = implode("\r\n", $lines);

    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $message = implode("\r\n", [
      'From: ' . encode_header($fromName) . ' <' . $user . '>',
      'To: <' . $recipient . '>',
      'Reply-To: <' . $recipient . '>',
      'Message-ID: <' . $id . '@' . $host . '>',
      'Date: ' . gmdate(DATE_RFC2822),
      'Subject: ' . encode_header('Заказ с сайта № ' . substr($id, 0, 8)),
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
    ]) . "\r\n" . chunk_split(base64_encode($body), 76, "\r\n") . ".\r\n";

    if (!smtp_write_all($socket, $message) || !smtp_expect($socket, 250)) {
      error_log('[mail] DATA failed');
      return false;
    }
    @smtp_write_all($socket, "QUIT\r\n");
    return true;
  } catch (Throwable $error) {
    error_log('[mail] Exception: ' . $error->getMessage());
    return false;
  } finally {
    if (is_resource($socket)) fclose($socket);
  }
}