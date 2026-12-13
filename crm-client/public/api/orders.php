<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
$auth = require_auth();

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

function normalize_items(array $data): array
{
    $items = $data['items'] ?? [];
    if (!is_array($items) || count($items) === 0) {
        $items = [[
            'productId' => $data['productId'] ?? null,
            'name' => $data['product'] ?? '',
            'volume' => $data['volume'] ?? '',
            'qty' => 1,
            'price' => $data['sum'] ?? 0,
        ]];
    }

    $clean = [];
    foreach ($items as $item) {
        $name = trim((string)($item['name'] ?? $item['product'] ?? ''));
        if ($name === '') {
            continue;
        }

        $volume = trim((string)($item['volume'] ?? $item['variantLabel'] ?? ''));
        $qty = max(1, (float)($item['qty'] ?? 1));
        $price = money_value($item['price'] ?? 0);
        $discount = trim((string)($item['discount'] ?? ''));
        $gross = round($qty * $price, 2);
        $clean[] = [
            'productId' => (int)($item['productId'] ?? 0) ?: null,
            'variantId' => trim((string)($item['variantId'] ?? '')),
            'bundleId' => (int)($item['bundleId'] ?? 0) ?: null,
            'bundleItems' => normalize_bundle_items($item['bundleItems'] ?? []),
            'name' => $name,
            'volume' => $volume,
            'qty' => $qty,
            'price' => $price,
            'discount' => $discount,
            'total' => round($gross - discount_amount($discount, $gross), 2),
        ];
    }

    return $clean;
}

function items_total(array $items): float
{
    return round(array_reduce($items, fn($sum, $item) => $sum + (float)$item['total'], 0), 2);
}

function items_label(array $items): string
{
    $names = array_map(function ($item) {
        $label = $item['name'];
        if (!empty($item['volume'])) {
            $label .= ' / ' . $item['volume'];
        }
        if ((float)$item['qty'] > 1) {
            $label .= ' x ' . $item['qty'];
        }
        return $label;
    }, $items);

    return implode(', ', $names);
}

if ($method === 'GET') {
    $rows = $pdo->query('
        SELECT orders.*, users.login AS accepted_by_login
        FROM orders
        LEFT JOIN users ON users.id = orders.accepted_by_user_id
        ORDER BY COALESCE(order_date, orders.created_at) DESC, orders.id DESC
    ')->fetchAll();

    $itemsMap = fetch_order_items_map($pdo, array_map(static fn ($row) => (int)$row['id'], $rows));
    foreach ($rows as &$row) {
        $row['items'] = $itemsMap[(int)$row['id']] ?? [];
    }
    unset($row);

    json_response(array_map('normalize_order', $rows));
}

if ($method === 'POST' || $method === 'PUT') {
    $data = input_json();
    $id = (int)($data['id'] ?? $_GET['id'] ?? 0);
    if ($method === 'PUT' && $id < 1) {
        json_response(['error' => 'Order id required'], 400);
    }

    $items = normalize_items($data);
    if (count($items) === 0) {
        json_response(['error' => 'Додайте хоча б один товар'], 400);
    }

    $subtotal = items_total($items);
    $discountClient = (string)($data['discountClient'] ?? '0%');
    $clientDiscountAmount = discount_amount($discountClient, $subtotal);
    $sum = max(0, round($subtotal - $clientDiscountAmount, 2));
    $rate = (string)($data['discount'] ?? $data['rate'] ?? '10%');
    $include = (string)($data['insurance'] ?? $data['includePercent'] ?? 'Так');
    $percentSum = $include === 'Так' ? round($sum * pct_number($rate) / 100, 2) : 0;
    $manualSalaryRaw = $data['orderSalary'] ?? $data['cod'] ?? null;
    $salary = $manualSalaryRaw !== null && trim((string)$manualSalaryRaw) !== '' ? money_value($manualSalaryRaw) : $percentSum;
    $clientId = (int)($data['clientId'] ?? 0) ?: null;
    $acceptedByUserId = (int)($data['acceptedByUserId'] ?? 0) ?: (int)($auth['id'] ?? 0) ?: null;
    $firstProductId = (int)($items[0]['productId'] ?? 0) ?: null;
    $productLabel = items_label($items);
    $itemsJson = json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $paymentStatus = ($data['paymentStatus'] ?? 'unpaid') === 'paid' ? 'paid' : 'unpaid';
    $salaryStatus = ($data['salaryStatus'] ?? 'unpaid') === 'paid' ? 'paid' : 'unpaid';
    $deliveryMethod = in_array(($data['deliveryMethod'] ?? ''), ['nova_post', 'ukr_post', 'pickup'], true) ? $data['deliveryMethod'] : 'nova_post';
    $novaPostBranch = trim((string)($data['novaPostBranch'] ?? $data['nova_post_branch'] ?? ''));
    $ukrPostBranch = trim((string)($data['ukrPostBranch'] ?? $data['ukr_post_branch'] ?? ''));
    $pickupPoint = trim((string)($data['pickupPoint'] ?? $data['pickup_point'] ?? ''));
    $shippingPhone = trim((string)($data['shippingPhone'] ?? $data['shipping_phone'] ?? ''));
    $shippingDetails = trim((string)($data['shippingDetails'] ?? $data['shipping_details'] ?? ''));

    $pdo->beginTransaction();
    try {
        if ($method === 'POST') {
            $stmt = $pdo->prepare('
                INSERT INTO orders (client_id, accepted_by_user_id, product_id, order_date, items_json, product, client, sum, status, payment_status, delivery_method, nova_post_branch, ukr_post_branch, pickup_point, shipping_phone, shipping_details, discount_client, rate, include_percent, percent_sum, order_salary, salary_status, note)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ');
            $stmt->execute([
                $clientId, $acceptedByUserId, $firstProductId, date_or_null($data['date'] ?? ''), $itemsJson, $productLabel,
                trim((string)($data['client'] ?? '')), $sum, trim((string)($data['status'] ?? 'Прийнято')),
                $paymentStatus, $deliveryMethod, $novaPostBranch, $ukrPostBranch, $pickupPoint, $shippingPhone, $shippingDetails,
                $discountClient, $rate, $include, $percentSum, $salary,
                $salaryStatus, trim((string)($data['note'] ?? '')),
            ]);
            $id = (int)$pdo->lastInsertId();
        } else {
            $stmt = $pdo->prepare('
                UPDATE orders
                SET client_id = ?, accepted_by_user_id = ?, product_id = ?, order_date = ?, items_json = ?, product = ?, client = ?, sum = ?, status = ?, payment_status = ?, delivery_method = ?, nova_post_branch = ?, ukr_post_branch = ?, pickup_point = ?, shipping_phone = ?, shipping_details = ?, discount_client = ?, rate = ?, include_percent = ?, percent_sum = ?, order_salary = ?, salary_status = ?, note = ?
                WHERE id = ?
            ');
            $stmt->execute([
                $clientId, $acceptedByUserId, $firstProductId, date_or_null($data['date'] ?? ''), $itemsJson, $productLabel,
                trim((string)($data['client'] ?? '')), $sum, trim((string)($data['status'] ?? 'Прийнято')),
                $paymentStatus, $deliveryMethod, $novaPostBranch, $ukrPostBranch, $pickupPoint, $shippingPhone, $shippingDetails,
                $discountClient, $rate, $include, $percentSum, $salary,
                $salaryStatus, trim((string)($data['note'] ?? '')), $id,
            ]);
        }

        save_order_items($pdo, $id, $items);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        error_log('Order save failed: ' . $e->getMessage());
        json_response(['error' => 'Не вдалося зберегти замовлення. Спробуйте ще раз.'], 500);
    }

    $stmt = $pdo->prepare('
        SELECT orders.*, users.login AS accepted_by_login
        FROM orders
        LEFT JOIN users ON users.id = orders.accepted_by_user_id
        WHERE orders.id = ?
    ');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    $row['items'] = fetch_order_items_map($pdo, [$id])[$id] ?? [];

    json_response(normalize_order($row), $method === 'POST' ? 201 : 200);
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? input_json()['id'] ?? 0);
    if ($id < 1) {
        json_response(['error' => 'Order id required'], 400);
    }

    $pdo->beginTransaction();
    try {
        $deleteItems = $pdo->prepare('DELETE FROM order_items WHERE order_id = ?');
        $deleteItems->execute([$id]);

        $stmt = $pdo->prepare('DELETE FROM orders WHERE id = ?');
        $stmt->execute([$id]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        error_log('Order delete failed: ' . $e->getMessage());
        json_response(['error' => 'Не вдалося видалити замовлення. Спробуйте ще раз.'], 500);
    }
    json_response(['success' => true]);
}

json_response(['error' => 'Method not allowed'], 405);
