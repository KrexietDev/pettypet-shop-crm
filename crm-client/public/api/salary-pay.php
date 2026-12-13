<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_auth();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(['error' => 'Method not allowed'], 405);
}

$ids = array_values(array_unique(array_filter(
    array_map('intval', (array)(input_json()['orderIds'] ?? [])),
    static fn ($id) => $id > 0
)));
if (!$ids) {
    json_response(['error' => 'Order ids required'], 400);
}

$stmt = db()->prepare("UPDATE orders SET salary_status = 'paid' WHERE id IN (" . implode(', ', array_fill(0, count($ids), '?')) . ')');
$stmt->execute($ids);

json_response(['success' => true, 'updated' => $stmt->rowCount()]);
