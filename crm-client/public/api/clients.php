<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_auth();

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $rows = $pdo->query('SELECT id, name, phone, email, city, instagram, notes, is_favorite FROM clients ORDER BY is_favorite DESC, id DESC')->fetchAll();
    json_response(array_map(static function (array $row): array {
        $row['is_favorite'] = (int)($row['is_favorite'] ?? 0);
        return $row;
    }, $rows));
}

$data = input_json();

function normalize_instagram(mixed $value): string
{
    $instagram = trim((string)$value);
    if ($instagram === '') {
        return '';
    }

    if (str_starts_with($instagram, 'https://') || str_starts_with($instagram, 'http://')) {
        $path = parse_url($instagram, PHP_URL_PATH);
        $instagram = is_string($path) ? $path : $instagram;
    }

    $instagram = trim($instagram, "/ \t\n\r\0\x0B");
    return ltrim($instagram, '@');
}

function client_payload(array $data): array
{
    return [
        trim((string)($data['name'] ?? '')),
        trim((string)($data['phone'] ?? '')),
        trim((string)($data['email'] ?? '')),
        trim((string)($data['city'] ?? '')),
        normalize_instagram($data['instagram'] ?? ''),
        trim((string)($data['notes'] ?? '')),
        !empty($data['is_favorite']) ? 1 : 0,
    ];
}

if ($method === 'POST') {
    $name = trim((string)($data['name'] ?? ''));
    if ($name === '') {
        json_response(['error' => 'Вкажіть імʼя клієнта'], 400);
    }

    $payload = client_payload($data);
    $stmt = $pdo->prepare('INSERT INTO clients (name, phone, email, city, instagram, notes, is_favorite) VALUES (?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute($payload);
    json_response([
        'id' => (int)$pdo->lastInsertId(),
        'name' => $payload[0],
        'phone' => $payload[1],
        'email' => $payload[2],
        'city' => $payload[3],
        'instagram' => $payload[4],
        'notes' => $payload[5],
        'is_favorite' => $payload[6],
    ], 201);
}

if ($method === 'PUT') {
    $id = (int)($data['id'] ?? 0);
    $payload = client_payload($data);
    $stmt = $pdo->prepare('UPDATE clients SET name = ?, phone = ?, email = ?, city = ?, instagram = ?, notes = ?, is_favorite = ? WHERE id = ?');
    $stmt->execute([...$payload, $id]);
    json_response([
        'id' => $id,
        'name' => $payload[0],
        'phone' => $payload[1],
        'email' => $payload[2],
        'city' => $payload[3],
        'instagram' => $payload[4],
        'notes' => $payload[5],
        'is_favorite' => $payload[6],
    ]);
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? $data['id'] ?? 0);
    $stmt = $pdo->prepare('DELETE FROM clients WHERE id = ?');
    $stmt->execute([$id]);
    json_response(['success' => true]);
}

json_response(['error' => 'Method not allowed'], 405);
