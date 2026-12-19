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

function send_order_mail(string $id, array $payload): bool {
  $recipient = 'samoilin.e@mail.ru';
  $user = getenv('VENKI_SMTP_USER') ?: $recipient;
  $password = getenv('VENKI_SMTP_PASSWORD');
  if (!$password || !filter_var($user, FILTER_VALIDATE_EMAIL)) return false;
  $socket = @stream_socket_client('tls://smtp.mail.ru:465', $errno, $error, 5);
  if ($socket === false) return false;
  stream_set_timeout($socket, 5);
  try {
    if (!smtp_expect($socket, 220)) return false;
    $steps = [
      ['EHLO localhost', 250], ['AUTH LOGIN', 334], [base64_encode($user), 334],
      [base64_encode($password), 235], ['MAIL FROM:<' . $user . '>', 250],
      ['RCPT TO:<' . $recipient . '>', 250], ['DATA', 354],
    ];
    foreach ($steps as [$line, $code]) {
      $command = $line . "\r\n";
      if (@fwrite($socket, $command) !== strlen($command) || !smtp_expect($socket, $code)) return false;
    }
    $products = json_decode(file_get_contents(__DIR__ . '/../data/products.json'), true);
    $names = array_column($products, 'name', 'id');
    $lines = ['Заявка № ' . $id];
    foreach ($payload['items'] as $item) {
      $lines[] = ($names[$item['id']] ?? $item['id']) . ' · ' . $item['size'] . ' см × ' . $item['quantity'];
    }
    $lines[] = '';
    foreach (['name'=>'Покупатель', 'phone'=>'Телефон', 'contactMethod'=>'Связь', 'messenger'=>'Контакт',
              'email'=>'Почта', 'city'=>'Город', 'address'=>'Адрес', 'ribbon'=>'Лента', 'note'=>'Пожелания'] as $field=>$label) {
      if ($payload[$field] !== '') $lines[] = $label . ': ' . $payload[$field];
    }
    $body = implode("\r\n", $lines);
    $message = implode("\r\n", [
      'From: ' . $user, 'To: ' . $recipient, 'Date: ' . gmdate(DATE_RFC2822),
      'Subject: Venki order ' . $id, 'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    ]) . "\r\n" . chunk_split(base64_encode($body)) . ".\r\n";
    return @fwrite($socket, $message) === strlen($message) && smtp_expect($socket, 250);
  } catch (Throwable $error) {
    return false;
  } finally {
    fclose($socket);
  }
}