<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function normalize_review(array $row): array
{
    return [
        'id' => (int)$row['id'],
        'authorName' => $row['author_name'],
        'authorRole' => $row['author_role'] ?? '',
        'rating' => (int)($row['rating'] ?? 5),
        'text' => $row['text'] ?? '',
        'imageUrl' => $row['image_url'] ?? '',
        'sortOrder' => (int)($row['sort_order'] ?? 0),
        'isPublished' => (int)($row['is_published'] ?? 1),
        'createdAt' => $row['created_at'] ?? null,
        'updatedAt' => $row['updated_at'] ?? null,
    ];
}

function review_payload(array $data): array
{
    return [
        'authorName' => trim((string)($data['authorName'] ?? '')),
        'authorRole' => trim((string)($data['authorRole'] ?? '')),
        'rating' => max(1, min(5, (int)($data['rating'] ?? 5))),
        'text' => trim((string)($data['text'] ?? '')),
        'imageUrl' => trim((string)($data['imageUrl'] ?? '')),
        'sortOrder' => (int)($data['sortOrder'] ?? 0),
        'isPublished' => !empty($data['isPublished']) ? 1 : 0,
    ];
}

require_auth();

if ($method === 'GET') {
    $rows = $pdo->query('SELECT * FROM reviews ORDER BY sort_order ASC, id DESC')->fetchAll();
    json_response(array_map('normalize_review', $rows));
}

if ($method === 'POST') {
    $payload = review_payload(input_json());
    if ($payload['authorName'] === '' || $payload['text'] === '') {
        json_response(['error' => 'Author name and review text are required'], 400);
    }

    $stmt = $pdo->prepare('
        INSERT INTO reviews (author_name, author_role, rating, text, image_url, sort_order, is_published)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->execute([
        $payload['authorName'],
        $payload['authorRole'],
        $payload['rating'],
        $payload['text'],
        $payload['imageUrl'],
        $payload['sortOrder'],
        $payload['isPublished'],
    ]);

    $id = (int)$pdo->lastInsertId();
    $row = $pdo->query("SELECT * FROM reviews WHERE id = {$id} LIMIT 1")->fetch();
    json_response(normalize_review($row), 201);
}

if ($method === 'PUT') {
    $data = input_json();
    $id = (int)($data['id'] ?? 0);
    if ($id < 1) json_response(['error' => 'Review id required'], 400);

    $payload = review_payload($data);
    if ($payload['authorName'] === '' || $payload['text'] === '') {
        json_response(['error' => 'Author name and review text are required'], 400);
    }

    $stmt = $pdo->prepare('
        UPDATE reviews
        SET author_name = ?, author_role = ?, rating = ?, text = ?, image_url = ?, sort_order = ?, is_published = ?
        WHERE id = ?
    ');
    $stmt->execute([
        $payload['authorName'],
        $payload['authorRole'],
        $payload['rating'],
        $payload['text'],
        $payload['imageUrl'],
        $payload['sortOrder'],
        $payload['isPublished'],
        $id,
    ]);

    $row = $pdo->query("SELECT * FROM reviews WHERE id = {$id} LIMIT 1")->fetch();
    if (!$row) json_response(['error' => 'Review not found'], 404);
    json_response(normalize_review($row));
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? 0);
    if ($id < 1) json_response(['error' => 'Review id required'], 400);

    $stmt = $pdo->prepare('DELETE FROM reviews WHERE id = ?');
    $stmt->execute([$id]);
    json_response(['ok' => true]);
}

json_response(['error' => 'Method not allowed'], 405);
