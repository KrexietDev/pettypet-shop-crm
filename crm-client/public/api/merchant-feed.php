<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

function merchant_xml_escape(string $value): string
{
    return htmlspecialchars($value, ENT_XML1 | ENT_COMPAT, 'UTF-8');
}

function merchant_feed_plain_text(string $value): string
{
    $value = preg_replace('/<script\b[^>]*>.*?<\/script>/is', ' ', $value) ?? $value;
    $value = preg_replace('/<style\b[^>]*>.*?<\/style>/is', ' ', $value) ?? $value;
    $value = preg_replace('/<br\s*\/?>/i', ' ', $value) ?? $value;
    $value = strip_tags($value);
    $value = html_entity_decode($value, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $value = preg_replace('/\s+/u', ' ', $value) ?? $value;
    return trim($value);
}

function merchant_feed_product_variants(array $row): array
{
    $decoded = json_decode((string)($row['variants_json'] ?? '[]'), true);
    if (!is_array($decoded)) {
        return [];
    }

    $variants = [];
    foreach ($decoded as $index => $variant) {
        if (!is_array($variant)) {
            continue;
        }

        $label = trim((string)($variant['label'] ?? ''));
        $price = money_value($variant['price'] ?? 0);
        $quantity = (int)($variant['quantity'] ?? 0);
        $sku = trim((string)($variant['sku'] ?? ''));

        if ($label === '' || $price <= 0) {
            continue;
        }

        $salePrice = money_value($variant['salePrice'] ?? 0);
        $variants[] = [
            'label' => $label,
            'price' => $price,
            'salePrice' => $salePrice > 0 && $salePrice < $price ? $salePrice : 0,
            'quantity' => $quantity,
            'sku' => $sku !== '' ? $sku : ((string)($row['id'] ?? '0') . '-' . ($index + 1)),
        ];
    }

    if ($variants) {
        return $variants;
    }

    $fallbackPrice = (float)($row['price'] ?? 0);
    if ($fallbackPrice <= 0) {
        return [];
    }

    return [[
        'label' => '',
        'price' => $fallbackPrice,
        'quantity' => (int)($row['quantity'] ?? 0),
        'sku' => (string)($row['id'] ?? '0'),
    ]];
}

function merchant_feed_product_image(array $row): string
{
    $gallery = json_decode((string)($row['image_gallery'] ?? '[]'), true);
    if (is_array($gallery)) {
        foreach ($gallery as $item) {
            $url = trim((string)$item);
            if ($url !== '') {
                return $url;
            }
        }
    }

    return trim((string)($row['image_url'] ?? ''));
}

function generate_merchant_feed_xml(PDO $pdo): string
{
    $rows = $pdo->query("
        SELECT id, name, slug, category, description, image_url, image_gallery, variants_json, merchant_title, merchant_description, price, quantity, sale_enabled, sale_starts_at, sale_ends_at
        FROM products
        WHERE is_published = 1
        ORDER BY sort_order ASC, id DESC
    ")->fetchAll();

    $siteUrl = rtrim(defined('SITE_URL') ? SITE_URL : '', '/');
    $brand = defined('MERCHANT_BRAND') ? MERCHANT_BRAND : 'Petty Pet';
    $googleCategory = defined('MERCHANT_GOOGLE_CATEGORY') ? MERCHANT_GOOGLE_CATEGORY : 'Animals & Pet Supplies > Pet Supplies > Pet Grooming Supplies';

    $xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n";
    $xml .= "<rss version=\"2.0\" xmlns:g=\"http://base.google.com/ns/1.0\">\n";
    $xml .= "  <channel>\n";
    $xml .= "    <title>Petty Pet Products</title>\n";
    $xml .= "    <link>" . merchant_xml_escape($siteUrl ?: '') . "</link>\n";
    $xml .= "    <description>Fid tovariv Petty Pet dlia Google Merchant Center</description>\n";

    foreach ($rows as $row) {
        $imageUrl = merchant_feed_product_image($row);
        if ($imageUrl === '') {
            continue;
        }

        $slug = trim((string)($row['slug'] ?? ''));
        $productUrl = $siteUrl !== '' && $slug !== '' ? $siteUrl . '/products/' . rawurlencode($slug) . '/' : ($siteUrl !== '' ? $siteUrl . '/#products' : '');
        $titleBase = trim((string)($row['merchant_title'] ?? '')) ?: trim((string)$row['name']);
        $description = merchant_feed_plain_text(trim((string)($row['merchant_description'] ?? '')) ?: trim((string)($row['description'] ?? '')));

        $saleOpen = !empty($row['sale_enabled']) && (empty($row['sale_ends_at']) || $row['sale_ends_at'] >= date('Y-m-d H:i:s'));
        $saleWindow = $saleOpen && !empty($row['sale_ends_at'])
            ? iso_datetime($row['sale_starts_at'] ?: date('Y-m-d H:i:s')) . '/' . iso_datetime($row['sale_ends_at'])
            : '';

        foreach (merchant_feed_product_variants($row) as $variant) {
            $title = $titleBase . ($variant['label'] !== '' ? ' - ' . $variant['label'] : '');
            $availability = $variant['quantity'] > 0 ? 'in_stock' : 'out_of_stock';

            $xml .= "    <item>\n";
            $xml .= "      <g:id>" . merchant_xml_escape((string)$variant['sku']) . "</g:id>\n";
            $xml .= "      <title>" . merchant_xml_escape($title) . "</title>\n";
            $xml .= "      <description>" . merchant_xml_escape($description) . "</description>\n";
            $xml .= "      <link>" . merchant_xml_escape($productUrl) . "</link>\n";
            $xml .= "      <g:image_link>" . merchant_xml_escape($imageUrl) . "</g:image_link>\n";
            $xml .= "      <g:availability>{$availability}</g:availability>\n";
            $xml .= "      <g:condition>new</g:condition>\n";
            $xml .= "      <g:price>" . merchant_xml_escape(number_format((float)$variant['price'], 2, '.', '')) . " UAH</g:price>\n";
            if ($saleOpen && ($variant['salePrice'] ?? 0) > 0) {
                $xml .= "      <g:sale_price>" . number_format((float)$variant['salePrice'], 2, '.', '') . " UAH</g:sale_price>\n";
                if ($saleWindow !== '') {
                    $xml .= "      <g:sale_price_effective_date>" . merchant_xml_escape($saleWindow) . "</g:sale_price_effective_date>\n";
                }
            }
            $xml .= "      <g:brand>" . merchant_xml_escape($brand) . "</g:brand>\n";
            $xml .= "      <g:google_product_category>" . merchant_xml_escape($googleCategory) . "</g:google_product_category>\n";
            $xml .= "    </item>\n";
        }
    }

    $xml .= "  </channel>\n";
    $xml .= "</rss>\n";

    return $xml;
}

if (basename((string)($_SERVER['SCRIPT_FILENAME'] ?? '')) === basename(__FILE__)) {
    $pdo = db();

    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        json_response(['error' => 'Method not allowed'], 405);
    }

    header('Content-Type: application/xml; charset=utf-8');
    echo generate_merchant_feed_xml($pdo);
}
