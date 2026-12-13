<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(['error' => 'Method not allowed'], 405);
}

$retryAfter = rate_limit_retry_after('login', 10, 600);
if ($retryAfter > 0) {
    header('Retry-After: ' . $retryAfter);
    json_response(['error' => 'Забагато спроб входу. Спробуйте через ' . max(1, (int)ceil($retryAfter / 60)) . ' хв.'], 429);
}

$data = input_json();
$login = trim((string)($data['login'] ?? ''));
$password = (string)($data['password'] ?? '');
$turnstileToken = (string)($data['turnstileToken'] ?? '');

if ($login === '' || $password === '') {
    json_response(['error' => 'Введите логин и пароль'], 400);
}

if (!turnstile_verify($turnstileToken)) {
    rate_limit_register('login', 600);
    json_response(['error' => 'Не вдалося підтвердити, що ви не робот. Спробуйте ще раз.'], 400);
}

$stmt = db()->prepare('SELECT * FROM users WHERE login = ? LIMIT 1');
$stmt->execute([$login]);
$user = $stmt->fetch();

if (!$user || !password_verify($password, $user['password_hash'])) {
    rate_limit_register('login', 600);
    json_response(['error' => 'Неверный логин или пароль'], 401);
}

rate_limit_clear('login');

json_response([
    'token' => create_token([
        'id' => (int)$user['id'],
        'login' => $user['login'],
        'pw' => password_fingerprint((string)$user['password_hash']),
    ]),
    'weakPassword' => $password === '1234' || strlen($password) < 8,
]);
