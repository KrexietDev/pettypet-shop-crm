<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function website_order_status(string $value): string
{
    return in_array($value, ['new', 'processing', 'approved', 'rejected'], true) ? $value : 'new';
}

function money_from_text(mixed $value): float
{
    return money_value($value);
}

function contact_to_phone(string $contact): string
{
    return str_contains($contact, '@') ? '' : $contact;
}

function contact_to_email(string $contact): string
{
    return str_contains($contact, '@') ? $contact : '';
}

function normalize_website_order_items_input(array $data): array
{
    $rawItems = $data['items'] ?? [];
    if (!is_array($rawItems) || !$rawItems) {
        $rawItems = [[
            'productId' => $data['productId'] ?? null,
            'variantId' => $data['variantId'] ?? '',
            'quantity' => $data['quantity'] ?? 1,
        ]];
    }

    $items = [];
    foreach (array_slice($rawItems, 0, 50) as $item) {
        if (!is_array($item)) {
            continue;
        }

        $productId = (int)($item['productId'] ?? 0);
        $variantId = trim((string)($item['variantId'] ?? ''));
        $quantity = min(999, max(1, (int)($item['quantity'] ?? $item['qty'] ?? 1)));
        $bundleId = (int)($item['bundleId'] ?? 0);
        if ($bundleId > 0) {
            $items[] = ['bundleId' => $bundleId, 'quantity' => $quantity];
            continue;
        }
        if ($productId < 1 || $variantId === '') {
            continue;
        }

        $items[] = [
            'productId' => $productId,
            'variantId' => $variantId,
            'quantity' => $quantity,
        ];
    }

    return $items;
}

function website_order_item_key(array $item): string
{
    return !empty($item['bundleId']) ? 'bundle:' . (int)$item['bundleId'] : (int)($item['productId'] ?? 0) . '|' . (string)($item['variantId'] ?? '');
}

function resolve_website_order_items(PDO $pdo, array $items, array $known = []): array
{
    $knownByKey = [];
    foreach ($known as $line) {
        if (is_array($line)) {
            $knownByKey[website_order_item_key($line)] = $line;
        }
    }

    $resolved = [];

    foreach ($items as $item) {
        $quantity = max(1, (int)($item['quantity'] ?? 1));
        $existing = $knownByKey[website_order_item_key($item)] ?? null;
        if ($existing) {
            $price = (float)($existing['price'] ?? 0);
            $resolved[] = ['qty' => $quantity, 'total' => round($quantity * $price, 2)] + $existing;
            continue;
        }

        if (!empty($item['bundleId'])) {
            $bundle = load_bundle($pdo, (int)$item['bundleId']);
            if (!$bundle || !$bundle['items']) {
                json_response(['error' => 'Bundle is no longer available'], 400);
            }
            $resolved[] = [
                'bundleId' => $bundle['id'],
                'productId' => null,
                'variantId' => 'bundle-' . $bundle['id'],
                'name' => mb_stripos($bundle['name'], 'набір') === false ? 'Набір «' . $bundle['name'] . '»' : $bundle['name'],
                'volume' => '',
                'bundleItems' => normalize_bundle_items($bundle['items']),
                'qty' => $quantity,
                'price' => $bundle['price'],
                'total' => round($quantity * $bundle['price'], 2),
            ];
            continue;
        }

        $variant = find_product_variant($pdo, (int)$item['productId'], (string)$item['variantId']);
        $price = (float)$variant['price'];

        $resolved[] = [
            'productId' => (int)$variant['productId'],
            'variantId' => (string)$variant['variantId'],
            'name' => (string)$variant['productName'],
            'volume' => (string)$variant['label'],
            'qty' => $quantity,
            'price' => $price,
            'total' => round($quantity * $price, 2),
        ];
    }

    return $resolved;
}

function website_order_items_label(array $items): string
{
    $parts = array_map(static function (array $item): string {
        $label = trim((string)($item['name'] ?? ''));
        $volume = trim((string)($item['volume'] ?? ''));
        $qty = max(1, (int)($item['qty'] ?? $item['quantity'] ?? 1));

        if ($volume !== '') {
            $label .= ' / ' . $volume;
        }
        if ($qty > 1) {
            $label .= ' x ' . $qty;
        }

        return $label;
    }, $items);

    return mb_substr(implode(', ', array_filter($parts)), 0, 255);
}

function website_order_items_count(array $items): int
{
    return array_reduce($items, static fn (int $sum, array $item): int => $sum + max(1, (int)($item['qty'] ?? $item['quantity'] ?? 1)), 0);
}

function website_order_items_total(array $items): float
{
    return round(array_reduce($items, static fn (float $sum, array $item): float => $sum + (float)($item['total'] ?? 0), 0), 2);
}

function website_order_payload(array $data): array
{
    $items = normalize_website_order_items_input($data);
    $product = trim((string)($data['product'] ?? ''));
    $quantity = max(1, (int)($data['quantity'] ?? 1));

    if ($items) {
        $product = website_order_items_label($items);
        $quantity = website_order_items_count($items);
    }

    return [
        'source' => mb_substr(trim((string)($data['source'] ?? 'site')), 0, 40) ?: 'site',
        'customerName' => mb_substr(trim((string)($data['customerName'] ?? '')), 0, 255),
        'contact' => mb_substr(trim((string)($data['contact'] ?? '')), 0, 160),
        'product' => $product,
        'productId' => (int)($data['productId'] ?? 0) ?: null,
        'volume' => trim((string)($data['volume'] ?? '')),
        'variantId' => trim((string)($data['variantId'] ?? '')),
        'quantity' => $quantity,
        'unitPrice' => money_from_text($data['unitPrice'] ?? $data['price'] ?? 0),
        'totalPrice' => 0,
        'items' => $items,
        'itemsJson' => trim((string)($data['itemsJson'] ?? '')),
        'notes' => mb_substr(trim((string)($data['notes'] ?? '')), 0, 2000),
        'locale' => mb_substr(trim((string)($data['locale'] ?? '')), 0, 10),
        'status' => website_order_status((string)($data['status'] ?? 'new')),
    ];
}

function find_product_variant(PDO $pdo, ?int $productId, string $variantId): array
{
    if (!$productId || $variantId === '') {
        json_response(['error' => 'Product and size are required'], 400);
    }

    $stmt = $pdo->prepare('SELECT id, name, variants_json, is_published, sale_enabled, sale_starts_at, sale_ends_at FROM products WHERE id = ? LIMIT 1');
    $stmt->execute([$productId]);
    $product = $stmt->fetch();
    if (!$product || (int)($product['is_published'] ?? 0) !== 1) {
        json_response(['error' => 'Product not found'], 400);
    }

    $variants = json_decode((string)($product['variants_json'] ?? '[]'), true);
    if (!is_array($variants)) {
        $variants = [];
    }

    foreach ($variants as $variant) {
        if (!is_array($variant)) {
            continue;
        }
        $currentId = variant_id($variant);
        if ($currentId !== $variantId) {
            continue;
        }

        $label = trim((string)($variant['label'] ?? ''));
        $price = variant_prices($variant, product_sale_active($product))['price'];
        if ($label === '' || $price <= 0) {
            break;
        }

        return [
            'productId' => (int)$product['id'],
            'productName' => trim((string)$product['name']),
            'variantId' => $currentId,
            'label' => $label,
            'price' => $price,
        ];
    }

    json_response(['error' => 'Selected size not found'], 400);
}

function normalize_website_order(array $row): array
{
    $items = json_decode((string)($row['items_json'] ?? '[]'), true);
    if (!is_array($items)) {
        $items = [];
    }

    if (!$items && !empty($row['product'])) {
        $items = [[
            'productId' => isset($row['product_id']) ? (int)$row['product_id'] : null,
            'variantId' => $row['variant_id'] ?? '',
            'name' => $row['product'] ?? '',
            'volume' => $row['volume'] ?? '',
            'qty' => (int)($row['quantity'] ?? 1),
            'price' => (float)($row['unit_price'] ?? 0),
            'total' => (float)($row['total_price'] ?? 0),
        ]];
    }

    return [
        'id' => (int)$row['id'],
        'source' => $row['source'] ?? 'site',
        'customerName' => $row['customer_name'],
        'contact' => $row['contact'] ?? '',
        'product' => $row['product'] ?? '',
        'productId' => isset($row['product_id']) ? (int)$row['product_id'] : null,
        'volume' => $row['volume'] ?? '',
        'variantId' => $row['variant_id'] ?? '',
        'quantity' => (int)($row['quantity'] ?? 1),
        'unitPrice' => (float)($row['unit_price'] ?? 0),
        'totalPrice' => (float)($row['total_price'] ?? 0),
        'items' => $items,
        'notes' => $row['notes'] ?? '',
        'locale' => $row['locale'] ?? '',
        'status' => $row['status'] ?? 'new',
        'clientId' => isset($row['client_id']) ? (int)$row['client_id'] : null,
        'linkedOrderId' => isset($row['linked_order_id']) ? (int)$row['linked_order_id'] : null,
        'processedByUserId' => isset($row['processed_by_user_id']) ? (int)$row['processed_by_user_id'] : null,
        'processedByLogin' => $row['processed_by_login'] ?? '',
        'processedAt' => $row['processed_at'] ?? null,
        'createdAt' => $row['created_at'] ?? null,
        'updatedAt' => $row['updated_at'] ?? null,
        'priceLabel' => number_format((float)($row['unit_price'] ?? 0), 2, ',', ' ') . ' грн',
        'totalLabel' => number_format((float)($row['total_price'] ?? 0), 2, ',', ' ') . ' грн',
    ];
}

function ensure_client_for_website_order(PDO $pdo, array $payload): int
{
    $contact = $payload['contact'];
    $phone = contact_to_phone($contact);
    $email = contact_to_email($contact);

    if ($phone !== '') {
        $stmt = $pdo->prepare('SELECT id FROM clients WHERE phone = ? ORDER BY id DESC LIMIT 1');
        $stmt->execute([$phone]);
        $existing = $stmt->fetchColumn();
        if ($existing) return (int)$existing;
    }

    if ($email !== '') {
        $stmt = $pdo->prepare('SELECT id FROM clients WHERE email = ? ORDER BY id DESC LIMIT 1');
        $stmt->execute([$email]);
        $existing = $stmt->fetchColumn();
        if ($existing) return (int)$existing;
    }

    $insert = $pdo->prepare('INSERT INTO clients (name, phone, email, city, instagram, notes, is_favorite) VALUES (?, ?, ?, ?, ?, ?, ?)');
    $insert->execute([
        $payload['customerName'],
        $phone,
        $email,
        '',
        '',
        $payload['notes'],
        0,
    ]);

    return (int)$pdo->lastInsertId();
}

function create_order_from_website_order(PDO $pdo, array $websiteOrder, int $clientId, int $userId): int
{
    $items = $websiteOrder['items'] ?? [];
    if (!is_array($items) || !$items) {
        $itemName = trim((string)($websiteOrder['product'] ?? ''));
        $qty = max(1, (int)($websiteOrder['quantity'] ?? 1));
        $unitPrice = (float)($websiteOrder['unitPrice'] ?? 0);
        $items = [[
            'productId' => (int)($websiteOrder['productId'] ?? 0) ?: null,
            'variantId' => trim((string)($websiteOrder['variantId'] ?? '')),
            'name' => $itemName,
            'volume' => trim((string)($websiteOrder['volume'] ?? '')),
            'qty' => $qty,
            'price' => $unitPrice,
            'total' => round($qty * $unitPrice, 2),
        ]];
    }

    $itemsJson = json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $sum = website_order_items_total($items);
    $productLabel = website_order_items_label($items);
    $phone = contact_to_phone($websiteOrder['contact']);
    $note = trim("Заявка з сайту #{$websiteOrder['id']}" . ($websiteOrder['notes'] !== '' ? "\n" . $websiteOrder['notes'] : ''));

    $stmt = $pdo->prepare('
        INSERT INTO orders (client_id, accepted_by_user_id, product_id, order_date, items_json, product, client, sum, status, payment_status, delivery_method, nova_post_branch, ukr_post_branch, pickup_point, shipping_phone, shipping_details, discount_client, rate, include_percent, percent_sum, order_salary, salary_status, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->execute([
        $clientId,
        $userId ?: null,
        (int)($items[0]['productId'] ?? 0) ?: null,
        date('Y-m-d'),
        $itemsJson,
        $productLabel,
        $websiteOrder['customerName'],
        $sum,
        'Прийнято',
        'unpaid',
        'nova_post',
        '',
        '',
        '',
        $phone,
        '',
        '0%',
        '10%',
        'Так',
        round($sum * 0.1, 2),
        round($sum * 0.1, 2),
        'unpaid',
        $note,
    ]);
    $orderId = (int)$pdo->lastInsertId();
    save_order_items($pdo, $orderId, $items);

    return $orderId;
}

if ($method === 'POST') {
    $customer = 'website-order|' . substr(preg_replace('/[^0-9a-fA-F:.]/', '', (string)($_SERVER['HTTP_X_CLIENT_IP'] ?? '')), 0, 45);
    $retryAfter = max(rate_limit_retry_after($customer, 10, 3600), rate_limit_retry_after('website-order-all', 200, 3600));
    if ($retryAfter > 0) {
        header('Retry-After: ' . $retryAfter);
        json_response(['error' => 'Too many requests. Please try again later.'], 429);
    }
    rate_limit_register($customer, 3600);
    rate_limit_register('website-order-all', 3600);

    $data = input_json();
    $payload = website_order_payload($data);

    if ($payload['customerName'] === '' || mb_strlen($payload['customerName']) < 2) {
        json_response(['error' => 'Please enter your name'], 400);
    }
    if ($payload['contact'] === '' || mb_strlen($payload['contact']) < 5) {
        json_response(['error' => 'Please enter a contact method'], 400);
    }
    if (!$payload['items']) {
        json_response(['error' => 'Add at least one product'], 400);
    }

    $resolvedItems = resolve_website_order_items($pdo, $payload['items']);
    $payload['items'] = $resolvedItems;
    $payload['itemsJson'] = json_encode($resolvedItems, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $payload['productId'] = (int)($resolvedItems[0]['productId'] ?? 0) ?: null;
    $payload['product'] = website_order_items_label($resolvedItems);
    $payload['volume'] = count($resolvedItems) === 1 ? (string)($resolvedItems[0]['volume'] ?? '') : 'cart';
    $payload['variantId'] = count($resolvedItems) === 1 ? (string)($resolvedItems[0]['variantId'] ?? '') : 'cart';
    $payload['quantity'] = website_order_items_count($resolvedItems);
    $payload['unitPrice'] = count($resolvedItems) === 1 ? (float)($resolvedItems[0]['price'] ?? 0) : 0;
    $payload['totalPrice'] = website_order_items_total($resolvedItems);

    $stmt = $pdo->prepare('
        INSERT INTO website_orders (source, customer_name, contact, product, product_id, volume, variant_id, quantity, unit_price, total_price, items_json, notes, locale, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->execute([
        $payload['source'],
        $payload['customerName'],
        $payload['contact'],
        $payload['product'],
        $payload['productId'],
        $payload['volume'],
        $payload['variantId'],
        $payload['quantity'],
        $payload['unitPrice'],
        $payload['totalPrice'],
        $payload['itemsJson'],
        $payload['notes'],
        $payload['locale'],
        'new',
    ]);

    json_response(['ok' => true, 'id' => (int)$pdo->lastInsertId()], 201);
}

$auth = require_auth();

if ($method === 'GET') {
    $rows = $pdo->query('
        SELECT website_orders.*, users.login AS processed_by_login
        FROM website_orders
        LEFT JOIN users ON users.id = website_orders.processed_by_user_id
        ORDER BY FIELD(status, "new", "processing", "approved", "rejected"), website_orders.id DESC
    ')->fetchAll();
    json_response(array_map('normalize_website_order', $rows));
}

if ($method === 'PUT') {
    $data = input_json();
    $id = (int)($data['id'] ?? 0);
    if ($id < 1) json_response(['error' => 'Website order id required'], 400);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT * FROM website_orders WHERE id = ? LIMIT 1 FOR UPDATE');
        $stmt->execute([$id]);
        $current = $stmt->fetch();
        if (!$current) json_response(['error' => 'Website order not found'], 404);

        $payload = website_order_payload([
            'source' => $current['source'],
            'customerName' => $data['customerName'] ?? $current['customer_name'],
            'contact' => $data['contact'] ?? $current['contact'],
            'product' => $data['product'] ?? $current['product'],
            'productId' => $data['productId'] ?? $current['product_id'],
            'volume' => $data['volume'] ?? $current['volume'],
            'variantId' => $data['variantId'] ?? $current['variant_id'],
            'quantity' => $data['quantity'] ?? $current['quantity'],
            'unitPrice' => $data['unitPrice'] ?? $current['unit_price'],
            'items' => $data['items'] ?? json_decode((string)($current['items_json'] ?? '[]'), true),
            'notes' => $data['notes'] ?? $current['notes'],
            'locale' => $data['locale'] ?? $current['locale'],
            'status' => $data['status'] ?? $current['status'],
        ]);

        if ($payload['items']) {
            $resolvedItems = resolve_website_order_items($pdo, $payload['items'], (array)(json_decode((string)($current['items_json'] ?? '[]'), true) ?: []));
            $payload['items'] = $resolvedItems;
            $payload['itemsJson'] = json_encode($resolvedItems, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $payload['productId'] = (int)($resolvedItems[0]['productId'] ?? 0) ?: null;
            $payload['product'] = website_order_items_label($resolvedItems);
            $payload['volume'] = count($resolvedItems) === 1 ? (string)($resolvedItems[0]['volume'] ?? '') : 'cart';
            $payload['variantId'] = count($resolvedItems) === 1 ? (string)($resolvedItems[0]['variantId'] ?? '') : 'cart';
            $payload['quantity'] = website_order_items_count($resolvedItems);
            $payload['unitPrice'] = count($resolvedItems) === 1 ? (float)($resolvedItems[0]['price'] ?? 0) : 0;
            $payload['totalPrice'] = website_order_items_total($resolvedItems);
        } elseif ($payload['productId'] && $payload['variantId'] !== '') {
            $resolved = find_product_variant($pdo, $payload['productId'], $payload['variantId']);
            $payload['productId'] = $resolved['productId'];
            $payload['product'] = $resolved['productName'];
            $payload['volume'] = $resolved['label'];
            $payload['variantId'] = $resolved['variantId'];
            $payload['unitPrice'] = $resolved['price'];
            $payload['totalPrice'] = round($payload['quantity'] * $payload['unitPrice'], 2);
            $payload['items'] = [[
                'productId' => $resolved['productId'],
                'variantId' => $resolved['variantId'],
                'name' => $resolved['productName'],
                'volume' => $resolved['label'],
                'qty' => $payload['quantity'],
                'price' => $resolved['price'],
                'total' => round($payload['quantity'] * $resolved['price'], 2),
            ]];
            $payload['itemsJson'] = json_encode($payload['items'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }

        $action = trim((string)($data['action'] ?? 'save'));
        $userId = (int)($auth['id'] ?? 0);
        $linkedOrderId = isset($current['linked_order_id']) ? (int)$current['linked_order_id'] : null;
        $clientId = isset($current['client_id']) ? (int)$current['client_id'] : null;
        $status = $payload['status'];

        if ($action === 'approve') {
            if ($linkedOrderId) {
                $status = 'approved';
            } else {
                $clientId = ensure_client_for_website_order($pdo, $payload);
                $linkedOrderId = create_order_from_website_order($pdo, ['id' => $id] + $payload, $clientId, $userId);
                $status = 'approved';
            }
        }

        $update = $pdo->prepare('
            UPDATE website_orders
            SET customer_name = ?, contact = ?, product = ?, product_id = ?, volume = ?, variant_id = ?, quantity = ?, unit_price = ?, total_price = ?, items_json = ?, notes = ?, locale = ?, status = ?, client_id = ?, linked_order_id = ?, processed_by_user_id = ?, processed_at = NOW()
            WHERE id = ?
        ');
        $update->execute([
            $payload['customerName'],
            $payload['contact'],
            $payload['product'],
            $payload['productId'],
            $payload['volume'],
            $payload['variantId'],
            $payload['quantity'],
            $payload['unitPrice'],
            $payload['totalPrice'],
            $payload['itemsJson'],
            $payload['notes'],
            $payload['locale'],
            $status,
            $clientId ?: null,
            $linkedOrderId ?: null,
            $userId ?: null,
            $id,
        ]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        error_log('Website order save failed: ' . $e->getMessage());
        json_response(['error' => 'Не вдалося зберегти заявку. Спробуйте ще раз.'], 500);
    }

    $stmt = $pdo->prepare('
        SELECT website_orders.*, users.login AS processed_by_login
        FROM website_orders
        LEFT JOIN users ON users.id = website_orders.processed_by_user_id
        WHERE website_orders.id = ?
        LIMIT 1
    ');
    $stmt->execute([$id]);
    json_response(normalize_website_order($stmt->fetch()));
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? 0);
    if ($id < 1) {
        json_response(['error' => 'Website order id required'], 400);
    }

    $stmt = $pdo->prepare('DELETE FROM website_orders WHERE id = ?');
    $stmt->execute([$id]);
    json_response(['ok' => true]);
}

json_response(['error' => 'Method not allowed'], 405);
