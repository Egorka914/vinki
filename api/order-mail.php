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

function format_price_php(float $n): string {
  return number_format(round($n), 0, ',', ' ') . ' ₽';
}

function send_order_mail(string $id, array $payload): bool {
  $recipient = defined('MAIL_TO') ? MAIL_TO : 'samoilin.e@mail.ru';
  $user = defined('SMTP_USER') ? SMTP_USER : $recipient;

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

  $socket = @stream_socket_client('tls://smtp.mail.ru:465', $errno, $error, 8);
  if ($socket === false) {
    error_log('[mail] Не удалось подключиться к smtp.mail.ru: ' . $error);
    return false;
  }
  stream_set_timeout($socket, 8);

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
      $command = $line . "\r\n";
      if (@fwrite($socket, $command) !== strlen($command) || !smtp_expect($socket, $code)) {
        error_log('[mail] SMTP step failed at: ' . preg_replace('/\s+/', ' ', substr($line, 0, 40)));
        return false;
      }
    }

    $products = read_json(products_file());
    $lines = ['Заказ № ' . $id, ''];
    $total = 0;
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
      }
      $sum = $price * $item['quantity'];
      $total += $sum;
      $name = $product['name'] ?? $item['id'];
      $line = $name . ' · ' . $item['size'] . ' см × ' . $item['quantity'];
      if ($price > 0) {
        $line .= ' — ' . format_price_php($price) . ' (итого ' . format_price_php($sum) . ')';
      }
      $lines[] = $line;
    }
    $lines[] = '';
    $lines[] = 'Итого по каталогу: ' . ($total > 0 ? format_price_php($total) : '—');
    $lines[] = '';
    foreach (['name'=>'Покупатель', 'phone'=>'Телефон', 'contactMethod'=>'Связь', 'messenger'=>'Контакт',
              'email'=>'Почта', 'city'=>'Город', 'address'=>'Адрес', 'ribbon'=>'Лента', 'note'=>'Пожелания'] as $field=>$label) {
      if (($payload[$field] ?? '') !== '') $lines[] = $label . ': ' . $payload[$field];
    }
    $body = implode("\r\n", $lines);

    $message = implode("\r\n", [
      'From: ' . $user,
      'To: ' . $recipient,
      'Date: ' . gmdate(DATE_RFC2822),
      'Subject: =?UTF-8?B?' . base64_encode('Заказ с сайта № ' . substr($id, 0, 8)) . '?=',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
    ]) . "\r\n" . chunk_split(base64_encode($body), 76, "\r\n") . ".\r\n";

    if (@fwrite($socket, $message) !== strlen($message) || !smtp_expect($socket, 250)) {
      error_log('[mail] DATA failed');
      return false;
    }
    @fwrite($socket, "QUIT\r\n");
    return true;
  } catch (Throwable $error) {
    error_log('[mail] Exception: ' . $error->getMessage());
    return false;
  } finally {
    fclose($socket);
  }
}