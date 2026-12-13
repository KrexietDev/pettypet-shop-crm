<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    json_response(['error' => 'Method not allowed'], 405);
}

$pdo = db();
$rows = $pdo->query('SELECT * FROM bundles WHERE is_published = 1 ORDER BY sort_order ASC, id DESC')->fetchAll();

$bundles = [];
foreach ($rows as $row) {
    if (!window_is_active($row['starts_at'], $row['ends_at'])) {
        continue;
    }
    $bundle = describe_bundle($pdo, $row);
    if (!$bundle['items']) {
        continue;
    }
    $bundles[] = [
        'id' => $bundle['id'],
        'name' => $bundle['name'],
        'nameEn' => $bundle['nameEn'],
        'description' => $bundle['description'],
        'descriptionEn' => $bundle['descriptionEn'],
        'imageUrl' => $bundle['imageUrl'],
        'items' => $bundle['items'],
        'price' => $bundle['price'],
        'oldPrice' => $bundle['oldPrice'],
        'savings' => $bundle['savings'],
        'endsAt' => $bundle['endsAtIso'],
    ];
}

json_response($bundles);
