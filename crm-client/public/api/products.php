<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_auth();

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function normalize_gallery_input(mixed $value): array
{
    if (is_string($value)) {
        $decoded = json_decode($value, true);
        if (is_array($decoded)) {
            $value = $decoded;
        } else {
            $value = preg_split('/\r\n|\r|\n/', $value) ?: [];
        }
    }

    if (!is_array($value)) {
        return [];
    }

    $urls = [];
    foreach ($value as $item) {
        $url = trim((string)$item);
        if ($url !== '') {
            $urls[] = $url;
        }
    }

    return array_values(array_unique($urls));
}

function slugify_text(string $value): string
{
    $value = trim(mb_strtolower($value));
    $map = [
        'а' => 'a', 'б' => 'b', 'в' => 'v', 'г' => 'h', 'ґ' => 'g', 'д' => 'd', 'е' => 'e', 'є' => 'ye',
        'ж' => 'zh', 'з' => 'z', 'и' => 'y', 'і' => 'i', 'ї' => 'yi', 'й' => 'y', 'к' => 'k', 'л' => 'l',
        'м' => 'm', 'н' => 'n', 'о' => 'o', 'п' => 'p', 'р' => 'r', 'с' => 's', 'т' => 't', 'у' => 'u',
        'ф' => 'f', 'х' => 'kh', 'ц' => 'ts', 'ч' => 'ch', 'ш' => 'sh', 'щ' => 'shch', 'ь' => '', 'ю' => 'yu',
        'я' => 'ya',
    ];
    $value = strtr($value, $map);
    $value = preg_replace('/[^a-z0-9]+/u', '-', $value) ?? '';
    return trim($value, '-');
}

function normalize_variants_input(mixed $value): array
{
    if (!is_array($value)) {
        return [];
    }

    $variants = [];
    foreach ($value as $variant) {
        if (!is_array($variant)) {
            continue;
        }

        $label = trim((string)($variant['label'] ?? $variant['volume'] ?? ''));
        $price = money_value($variant['price'] ?? 0);
        $quantity = max(0, (int)($variant['quantity'] ?? 0));
        $sku = trim((string)($variant['sku'] ?? ''));
        $id = trim((string)($variant['id'] ?? $variant['variantId'] ?? ''));
        $salePercent = sale_percent($variant['salePercent'] ?? 0);
        $salePrice = $salePercent > 0 ? round($price * (100 - $salePercent) / 100, 2) : money_value($variant['salePrice'] ?? 0);

        if ($label === '' || $price <= 0) {
            continue;
        }

        if ($id === '') {
            $seed = $sku !== '' ? $sku : $label . '|' . $price;
            $id = substr(sha1($seed), 0, 12);
        }

        $variants[] = [
            'id' => $id,
            'label' => $label,
            'price' => $price,
            'quantity' => $quantity,
            'sku' => $sku,
            'salePrice' => $salePrice > 0 && $salePrice < $price ? $salePrice : 0,
            'salePercent' => $salePercent,
        ];
    }

    return array_values($variants);
}

function product_payload(array $data): array
{
    $imageUrl = trim((string)($data['image_url'] ?? $data['imageUrl'] ?? ''));
    $gallery = normalize_gallery_input($data['image_gallery'] ?? $data['imageGallery'] ?? []);
    $variants = normalize_variants_input($data['variants'] ?? $data['variants_json'] ?? []);

    if ($imageUrl !== '' && !in_array($imageUrl, $gallery, true)) {
        array_unshift($gallery, $imageUrl);
    }

    $primaryImage = $gallery[0] ?? $imageUrl;
    $price = $variants ? min(array_map(static fn ($item) => (float)$item['price'], $variants)) : money_value($data['price'] ?? 0);
    $quantity = $variants ? array_sum(array_map(static fn ($item) => (int)$item['quantity'], $variants)) : (int)($data['quantity'] ?? 0);
    $slug = trim((string)($data['slug'] ?? ''));
    if ($slug === '') {
        $slug = slugify_text(trim((string)($data['name'] ?? '')));
    }

    return [
        'name' => trim((string)($data['name'] ?? '')),
        'slug' => $slug,
        'category' => trim((string)($data['category'] ?? '')),
        'description' => clean_description_html((string)($data['description'] ?? '')),
        'name_en' => trim((string)($data['name_en'] ?? $data['nameEn'] ?? '')),
        'category_en' => trim((string)($data['category_en'] ?? $data['categoryEn'] ?? '')),
        'description_en' => clean_description_html((string)($data['description_en'] ?? $data['descriptionEn'] ?? '')),
        'image_url' => $primaryImage,
        'image_gallery' => $gallery,
        'variants' => $variants,
        'merchant_title' => trim((string)($data['merchant_title'] ?? $data['merchantTitle'] ?? '')),
        'merchant_description' => trim((string)($data['merchant_description'] ?? $data['merchantDescription'] ?? '')),
        'merchant_title_en' => trim((string)($data['merchant_title_en'] ?? $data['merchantTitleEn'] ?? '')),
        'merchant_description_en' => trim((string)($data['merchant_description_en'] ?? $data['merchantDescriptionEn'] ?? '')),
        'price' => $price,
        'quantity' => $quantity,
        'is_published' => !empty($data['is_published'] ?? $data['isPublished'] ?? 0) ? 1 : 0,
        'sort_order' => (int)($data['sort_order'] ?? $data['sortOrder'] ?? 0),
        'sale_enabled' => !empty($data['sale_enabled'] ?? $data['saleEnabled'] ?? 0) ? 1 : 0,
        'sale_starts_at' => datetime_or_null($data['sale_starts_at'] ?? $data['saleStartsAt'] ?? ''),
        'sale_ends_at' => datetime_or_null($data['sale_ends_at'] ?? $data['saleEndsAt'] ?? ''),
    ];
}

if ($method === 'GET') {
    $rows = $pdo->query('SELECT id, name, slug, category, description, name_en, category_en, description_en, image_url, image_gallery, variants_json, merchant_title, merchant_description, merchant_title_en, merchant_description_en, price, quantity, is_published, sort_order, sale_enabled, sale_starts_at, sale_ends_at FROM products ORDER BY sort_order ASC, id DESC')->fetchAll();
    foreach ($rows as &$row) {
        $gallery = normalize_gallery_input($row['image_gallery'] ?? []);
        if (!empty($row['image_url']) && !in_array($row['image_url'], $gallery, true)) {
            array_unshift($gallery, (string)$row['image_url']);
        }
        $row['variants'] = normalize_variants_input(json_decode((string)($row['variants_json'] ?? '[]'), true));
        $row['price'] = (float)$row['price'];
        $row['quantity'] = (int)$row['quantity'];
        $row['is_published'] = (int)($row['is_published'] ?? 1);
        $row['sort_order'] = (int)($row['sort_order'] ?? 0);
        $row['sale_enabled'] = (int)($row['sale_enabled'] ?? 0);
        $row['sale_active'] = product_sale_active($row);
        $row['image_gallery'] = $gallery;
        $row['image_url'] = $gallery[0] ?? (string)($row['image_url'] ?? '');
        unset($row['variants_json']);
    }
    json_response($rows);
}

$data = input_json();
$payload = product_payload($data);

if ($method === 'POST') {
    $stmt = $pdo->prepare('INSERT INTO products (name, slug, category, description, name_en, category_en, description_en, image_url, image_gallery, variants_json, merchant_title, merchant_description, merchant_title_en, merchant_description_en, price, quantity, is_published, sort_order, sale_enabled, sale_starts_at, sale_ends_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([
        $payload['name'],
        $payload['slug'],
        $payload['category'],
        $payload['description'],
        $payload['name_en'],
        $payload['category_en'],
        $payload['description_en'],
        $payload['image_url'],
        json_encode($payload['image_gallery'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        json_encode($payload['variants'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        $payload['merchant_title'],
        $payload['merchant_description'],
        $payload['merchant_title_en'],
        $payload['merchant_description_en'],
        $payload['price'],
        $payload['quantity'],
        $payload['is_published'],
        $payload['sort_order'],
        $payload['sale_enabled'],
        $payload['sale_starts_at'],
        $payload['sale_ends_at'],
    ]);
    json_response(['id' => (int)$pdo->lastInsertId(), ...$payload], 201);
}

if ($method === 'PUT') {
    $id = (int)($data['id'] ?? 0);
    $stmt = $pdo->prepare('UPDATE products SET name = ?, slug = ?, category = ?, description = ?, name_en = ?, category_en = ?, description_en = ?, image_url = ?, image_gallery = ?, variants_json = ?, merchant_title = ?, merchant_description = ?, merchant_title_en = ?, merchant_description_en = ?, price = ?, quantity = ?, is_published = ?, sort_order = ?, sale_enabled = ?, sale_starts_at = ?, sale_ends_at = ? WHERE id = ?');
    $stmt->execute([
        $payload['name'],
        $payload['slug'],
        $payload['category'],
        $payload['description'],
        $payload['name_en'],
        $payload['category_en'],
        $payload['description_en'],
        $payload['image_url'],
        json_encode($payload['image_gallery'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        json_encode($payload['variants'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        $payload['merchant_title'],
        $payload['merchant_description'],
        $payload['merchant_title_en'],
        $payload['merchant_description_en'],
        $payload['price'],
        $payload['quantity'],
        $payload['is_published'],
        $payload['sort_order'],
        $payload['sale_enabled'],
        $payload['sale_starts_at'],
        $payload['sale_ends_at'],
        $id
    ]);
    json_response(['id' => $id, ...$payload]);
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? $data['id'] ?? 0);
    $stmt = $pdo->prepare('DELETE FROM products WHERE id = ?');
    $stmt->execute([$id]);
    json_response(['success' => true]);
}

json_response(['error' => 'Method not allowed'], 405);
