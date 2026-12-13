<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
$auth = require_auth();

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];
$currentUserId = (int)($auth['id'] ?? 0);
$currentLogin = (string)($auth['login'] ?? '');
$isAdmin = $currentLogin === 'admin';

if ($method === 'GET') {
    $rows = $pdo->query('SELECT id, login, created_at FROM users ORDER BY id ASC')->fetchAll();
    json_response($rows);
}

$data = input_json();

if (!$isAdmin) {
    json_response(['error' => 'Доступ лише для admin'], 403);
}

if ($method === 'POST') {
    $login = trim((string)($data['login'] ?? ''));
    $password = (string)($data['password'] ?? '');

    if ($login === '' || strlen($password) < 8) {
        json_response(['error' => 'Вкажіть логін і пароль від 8 символів'], 400);
    }

    try {
        $stmt = $pdo->prepare('INSERT INTO users (login, password_hash) VALUES (?, ?)');
        $stmt->execute([$login, password_hash($password, PASSWORD_DEFAULT)]);
    } catch (Throwable) {
        json_response(['error' => 'Такий логін вже існує'], 409);
    }

    json_response(['id' => (int)$pdo->lastInsertId(), 'login' => $login], 201);
}

if ($method === 'PUT') {
    $id = (int)($data['id'] ?? 0);
    $password = (string)($data['password'] ?? '');

    if ($id < 1 || strlen($password) < 8) {
        json_response(['error' => 'Вкажіть користувача і пароль від 8 символів'], 400);
    }

    $stmt = $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
    $stmt->execute([password_hash($password, PASSWORD_DEFAULT), $id]);
    json_response(['success' => true]);
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? $data['id'] ?? 0);
    if ($id < 1) json_response(['error' => 'User id required'], 400);

    $count = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
    if ($count <= 1) json_response(['error' => 'Не можна видалити останній акаунт'], 400);
    if ($id === $currentUserId) json_response(['error' => 'Не можна видалити поточний акаунт'], 400);

    $stmt = $pdo->prepare('DELETE FROM users WHERE id = ?');
    $stmt->execute([$id]);
    json_response(['success' => true]);
}

json_response(['error' => 'Method not allowed'], 405);
