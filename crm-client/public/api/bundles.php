<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_auth();

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function bundle_payload(array $data): array
{
    $items = [];
    foreach (is_array($data['items'] ?? null) ? $data['items'] : [] as $item) {
        $productId = (int)($item['productId'] ?? 0);
        $variantId = trim((string)($item['variantId'] ?? ''));
        if ($productId > 0 && $variantId !== '') {
            $items[] = ['productId' => $productId, 'variantId' => $variantId, 'qty' => max(1, (int)($item['qty'] ?? 1))];
        }
    }

    return [
        'name' => trim((string)($data['name'] ?? '')),
        'name_en' => trim((string)($data['nameEn'] ?? '')),
        'description' => trim((string)($data['description'] ?? '')),
        'description_en' => trim((string)($data['descriptionEn'] ?? '')),
        'image_url' => trim((string)($data['imageUrl'] ?? '')),
        'items_json' => json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        'price' => money_value($data['price'] ?? 0),
        'is_published' => !empty($data['isPublished']) ? 1 : 0,
        'starts_at' => datetime_or_null($data['startsAt'] ?? ''),
        'ends_at' => datetime_or_null($data['endsAt'] ?? ''),
        'sort_order' => (int)($data['sortOrder'] ?? 0),
    ];
}

function fetch_bundle(PDO $pdo, int $id): array
{
    $stmt = $pdo->prepare('SELECT * FROM bundles WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) json_response(['error' => 'Набір не знайдено'], 404);
    return describe_bundle($pdo, $row);
}

if ($method === 'GET') {
    $rows = $pdo->query('SELECT * FROM bundles ORDER BY sort_order ASC, id DESC')->fetchAll();
    json_response(array_map(static fn ($row) => describe_bundle($pdo, $row), $rows));
}

$data = input_json();

if ($method === 'POST' || $method === 'PUT') {
    $payload = bundle_payload($data);
    if ($payload['name'] === '') json_response(['error' => 'Вкажіть назву набору'], 400);
    if ($payload['items_json'] === '[]') json_response(['error' => 'Додайте в набір хоча б один товар'], 400);
    if ($payload['price'] <= 0) json_response(['error' => 'Вкажіть ціну набору'], 400);

    $columns = array_keys($payload);
    if ($method === 'POST') {
        $stmt = $pdo->prepare('INSERT INTO bundles (' . implode(', ', $columns) . ') VALUES (' . implode(', ', array_fill(0, count($columns), '?')) . ')');
        $stmt->execute(array_values($payload));
        json_response(fetch_bundle($pdo, (int)$pdo->lastInsertId()), 201);
    }

    $id = (int)($data['id'] ?? 0);
    if ($id < 1) json_response(['error' => 'Bundle id required'], 400);
    $stmt = $pdo->prepare('UPDATE bundles SET ' . implode(', ', array_map(static fn ($c) => "$c = ?", $columns)) . ' WHERE id = ?');
    $stmt->execute([...array_values($payload), $id]);
    json_response(fetch_bundle($pdo, $id));
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? 0);
    if ($id < 1) json_response(['error' => 'Bundle id required'], 400);
    $pdo->prepare('DELETE FROM bundles WHERE id = ?')->execute([$id]);
    json_response(['success' => true]);
}

json_response(['error' => 'Method not allowed'], 405);
