<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

$rows = db()->query('
    SELECT id, author_name, author_role, rating, text, image_url, sort_order
    FROM reviews
    WHERE is_published = 1
    ORDER BY sort_order ASC, id DESC
')->fetchAll();

$data = array_map(static function (array $row): array {
    return [
        'id' => (int)$row['id'],
        'authorName' => $row['author_name'],
        'authorRole' => $row['author_role'] ?? '',
        'rating' => (int)($row['rating'] ?? 5),
        'text' => $row['text'] ?? '',
        'imageUrl' => $row['image_url'] ?? '',
        'sortOrder' => (int)($row['sort_order'] ?? 0),
    ];
}, $rows);

json_response($data);
