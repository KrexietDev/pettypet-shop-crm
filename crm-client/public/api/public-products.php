<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') {
    json_response(['error' => 'Method not allowed'], 405);
}

$rows = $pdo->query("SELECT id, name, slug, category, description, name_en, category_en, description_en, image_url, image_gallery, variants_json, merchant_title, merchant_description, merchant_title_en, merchant_description_en, price, quantity, is_published, sort_order, sale_enabled, sale_starts_at, sale_ends_at FROM products WHERE is_published = 1 ORDER BY sort_order ASC, quantity > 0 DESC, id DESC")->fetchAll();

$payload = array_map(static function (array $row): array {
    $price = (float)($row['price'] ?? 0);
    $quantity = (int)($row['quantity'] ?? 0);
    $gallery = json_decode((string)($row['image_gallery'] ?? '[]'), true);
    $gallery = is_array($gallery) ? array_values(array_filter(array_map(static fn ($item) => trim((string)$item), $gallery))) : [];
    $variantsRaw = json_decode((string)($row['variants_json'] ?? '[]'), true);
    $variants = [];
    $saleActive = product_sale_active($row);
    if (is_array($variantsRaw)) {
        foreach ($variantsRaw as $item) {
            if (!is_array($item)) {
                continue;
            }

            $label = trim((string)($item['label'] ?? ''));
            $variantPrice = money_value($item['price'] ?? 0);
            if ($label === '' || $variantPrice <= 0) {
                continue;
            }

            $prices = variant_prices($item, $saleActive);
            $variants[] = [
                'id' => variant_id($item),
                'label' => $label,
                'price' => $prices['price'],
                'priceLabel' => number_format($prices['price'], 2, ',', ' ') . ' грн',
                'oldPrice' => $prices['oldPrice'],
                'oldPriceLabel' => $prices['oldPrice'] !== null ? number_format($prices['oldPrice'], 2, ',', ' ') . ' грн' : null,
                'discountPercent' => $prices['percent'],
                'quantity' => max(0, (int)($item['quantity'] ?? 0)),
                'sku' => trim((string)($item['sku'] ?? '')),
            ];
        }
    }
    $primaryImage = trim((string)($row['image_url'] ?? ''));

    if ($primaryImage !== '' && !in_array($primaryImage, $gallery, true)) {
        array_unshift($gallery, $primaryImage);
    }

    $primaryImage = $gallery[0] ?? $primaryImage;

    $cheapest = null;
    foreach ($variants as $variant) {
        if ($cheapest === null || $variant['price'] < $cheapest['price']) {
            $cheapest = $variant;
        }
    }
    if ($cheapest) {
        $price = $cheapest['price'];
    }
    $discountPercent = $variants ? max(array_column($variants, 'discountPercent')) : 0;

    return [
        'id' => (int)$row['id'],
        'name' => trim((string)$row['name']),
        'slug' => trim((string)($row['slug'] ?? '')),
        'category' => trim((string)($row['category'] ?? '')),
        'description' => trim((string)($row['description'] ?? '')),
        'nameEn' => trim((string)($row['name_en'] ?? '')),
        'categoryEn' => trim((string)($row['category_en'] ?? '')),
        'descriptionEn' => trim((string)($row['description_en'] ?? '')),
        'merchantTitle' => trim((string)($row['merchant_title'] ?? '')),
        'merchantDescription' => trim((string)($row['merchant_description'] ?? '')),
        'merchantTitleEn' => trim((string)($row['merchant_title_en'] ?? '')),
        'merchantDescriptionEn' => trim((string)($row['merchant_description_en'] ?? '')),
        'imageUrl' => $primaryImage,
        'imageGallery' => $gallery,
        'price' => $price,
        'priceLabel' => number_format($price, 2, ',', ' ') . ' грн',
        'quantity' => $quantity,
        'variants' => $variants,
        'oldPrice' => $cheapest['oldPrice'] ?? null,
        'oldPriceLabel' => $cheapest['oldPriceLabel'] ?? null,
        'sale' => $discountPercent > 0 ? [
            'discountPercent' => $discountPercent,
            'endsAt' => iso_datetime($row['sale_ends_at'] ?? null),
        ] : null,
        'inStock' => $quantity > 0,
        'sortOrder' => (int)($row['sort_order'] ?? 0),
    ];
}, $rows);

json_response($payload);
