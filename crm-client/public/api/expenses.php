<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_auth();

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function normalize_expense(array $row): array
{
    return [
        'id' => (int)$row['id'],
        'userId' => isset($row['user_id']) ? (int)$row['user_id'] : null,
        'date' => $row['expense_date'],
        'title' => $row['title'],
        'category' => $row['category'],
        'amount' => (float)$row['amount'],
        'amountLabel' => number_format((float)$row['amount'], 2, ',', ' ') . ' грн',
        'status' => $row['status'] ?: 'unpaid',
        'statusLabel' => ($row['status'] ?? 'unpaid') === 'paid' ? 'Оплачено' : 'Не оплачено',
        'payee' => $row['payee'] ?? '',
        'userLogin' => $row['user_login'] ?? '',
        'note' => $row['note'] ?? '',
    ];
}

if ($method === 'GET') {
    $rows = $pdo->query('
        SELECT e.*, u.login AS user_login
        FROM expenses e
        LEFT JOIN users u ON u.id = e.user_id
        ORDER BY COALESCE(e.expense_date, e.created_at) DESC, e.id DESC
    ')->fetchAll();
    json_response(array_map('normalize_expense', $rows));
}

$data = input_json();
$userId = (int)($data['userId'] ?? 0) ?: null;
$payee = trim((string)($data['payee'] ?? ''));
$status = ($data['status'] ?? 'unpaid') === 'paid' ? 'paid' : 'unpaid';

if ($method === 'POST') {
    $stmt = $pdo->prepare('INSERT INTO expenses (user_id, expense_date, title, category, amount, status, payee, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([
        $userId,
        date_or_null($data['date'] ?? ''),
        trim((string)($data['title'] ?? '')),
        trim((string)($data['category'] ?? '')),
        money_value($data['amount'] ?? 0),
        $status,
        $payee,
        trim((string)($data['note'] ?? '')),
    ]);
    $id = (int)$pdo->lastInsertId();
    $row = $pdo->query("SELECT e.*, u.login AS user_login FROM expenses e LEFT JOIN users u ON u.id = e.user_id WHERE e.id = $id")->fetch();
    json_response(normalize_expense($row), 201);
}

if ($method === 'PUT') {
    $id = (int)($data['id'] ?? 0);
    if ($id < 1) json_response(['error' => 'Expense id required'], 400);

    $stmt = $pdo->prepare('UPDATE expenses SET user_id = ?, expense_date = ?, title = ?, category = ?, amount = ?, status = ?, payee = ?, note = ? WHERE id = ?');
    $stmt->execute([
        $userId,
        date_or_null($data['date'] ?? ''),
        trim((string)($data['title'] ?? '')),
        trim((string)($data['category'] ?? '')),
        money_value($data['amount'] ?? 0),
        $status,
        $payee,
        trim((string)($data['note'] ?? '')),
        $id,
    ]);
    $stmt = $pdo->prepare('SELECT e.*, u.login AS user_login FROM expenses e LEFT JOIN users u ON u.id = e.user_id WHERE e.id = ?');
    $stmt->execute([$id]);
    json_response(normalize_expense($stmt->fetch()));
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? $data['id'] ?? 0);
    if ($id < 1) json_response(['error' => 'Expense id required'], 400);
    $stmt = $pdo->prepare('DELETE FROM expenses WHERE id = ?');
    $stmt->execute([$id]);
    json_response(['success' => true]);
}

json_response(['error' => 'Method not allowed'], 405);
