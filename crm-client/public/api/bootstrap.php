<?php
declare(strict_types=1);

$localConfig = getenv('CRM_CONFIG') ?: __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');

if (!is_file($localConfig)) {
    http_response_code(500);
    echo json_encode(['error' => 'Missing api/config.php — copy config.example.php and fill it in']);
    exit;
}
require_once $localConfig;
if (!defined('JWT_SECRET') || strlen(JWT_SECRET) < 24 || JWT_SECRET === 'change_this_long_random_secret') {
    http_response_code(500);
    echo json_encode(['error' => 'JWT_SECRET in api/config.php must be a random string of 24+ characters']);
    exit;
}

function allowed_origins(): array
{
    if (defined('ALLOWED_ORIGINS') && is_array(ALLOWED_ORIGINS)) {
        return ALLOWED_ORIGINS;
    }

    $list = [];
    if (defined('SITE_URL') && SITE_URL !== '') {
        $site = rtrim(SITE_URL, '/');
        $list[] = $site;
        $host = parse_url($site, PHP_URL_HOST) ?: '';
        if ($host !== '' && !str_starts_with($host, 'www.')) {
            $list[] = str_replace('://' . $host, '://www.' . $host, $site);
        }
    }

    $selfHost = $_SERVER['HTTP_HOST'] ?? '';
    if ($selfHost !== '') {
        $list[] = 'https://' . $selfHost;
        $list[] = 'http://' . $selfHost;
    }

    return array_values(array_unique($list));
}

$requestOrigin = rtrim((string)($_SERVER['HTTP_ORIGIN'] ?? ''), '/');
$originHost = $requestOrigin !== '' ? (parse_url($requestOrigin, PHP_URL_HOST) ?: '') : '';
$isDevOrigin = in_array($originHost, ['localhost', '127.0.0.1'], true);
if ($requestOrigin !== '' && ($isDevOrigin || in_array($requestOrigin, allowed_origins(), true))) {
    header('Access-Control-Allow-Origin: ' . $requestOrigin);
    header('Vary: Origin');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function json_response(mixed $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function input_json(): array
{
    $raw = file_get_contents('php://input') ?: '';
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

const SCHEMA_VERSION = '2026-10-21d';

date_default_timezone_set('Europe/Kyiv');

function schema_marker_path(): string
{
    $name = '.schema-v' . SCHEMA_VERSION . '-' . substr(sha1(DB_HOST . '|' . DB_NAME), 0, 10);
    $dir = is_writable(__DIR__) ? __DIR__ : sys_get_temp_dir();
    return $dir . DIRECTORY_SEPARATOR . $name;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    if (!extension_loaded('pdo_mysql')) {
        json_response(['error' => 'На сервере не включено PHP-расширение pdo_mysql'], 500);
    }

    try {
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);

        $marker = schema_marker_path();
        if (!is_file($marker)) {
            init_schema($pdo);
            @file_put_contents($marker, date('c'));
        }

        return $pdo;
    } catch (Throwable $e) {
        error_log('DB connection failed: ' . $e->getMessage());
        json_response(['error' => 'Не вдалося підключитися до бази даних. Спробуйте пізніше.'], 500);
    }
}

function client_ip(): string
{
    return (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
}

function turnstile_verify(string $token): bool
{
    if (!defined('TURNSTILE_SECRET_KEY') || TURNSTILE_SECRET_KEY === '') {
        return true;
    }

    if ($token === '') {
        return false;
    }

    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => 'Content-Type: application/x-www-form-urlencoded',
            'content' => http_build_query([
                'secret' => TURNSTILE_SECRET_KEY,
                'response' => $token,
                'remoteip' => client_ip(),
            ]),
            'timeout' => 5,
            'ignore_errors' => true,
        ],
    ]);

    $raw = @file_get_contents('https://challenges.cloudflare.com/turnstile/v0/siteverify', false, $context);
    if ($raw === false) {
        error_log('Turnstile verify request failed');
        return false;
    }

    $result = json_decode($raw, true);
    return is_array($result) && ($result['success'] ?? false) === true;
}

function rate_limit_path(string $bucket): string
{
    return sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'pettypet-rl-' . sha1($bucket . '|' . client_ip()) . '.json';
}

function rate_limit_stamps(string $bucket, int $windowSeconds): array
{
    $raw = @file_get_contents(rate_limit_path($bucket));
    if ($raw === false) {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return [];
    }
    $cutoff = time() - $windowSeconds;
    return array_values(array_filter($decoded, static fn ($t) => is_int($t) && $t > $cutoff));
}

function rate_limit_retry_after(string $bucket, int $maxAttempts, int $windowSeconds): int
{
    $stamps = rate_limit_stamps($bucket, $windowSeconds);
    if (count($stamps) < $maxAttempts) {
        return 0;
    }
    return max(1, ($stamps[0] + $windowSeconds) - time());
}

function rate_limit_register(string $bucket, int $windowSeconds): void
{
    $stamps = rate_limit_stamps($bucket, $windowSeconds);
    $stamps[] = time();
    @file_put_contents(rate_limit_path($bucket), json_encode($stamps), LOCK_EX);
}

function rate_limit_clear(string $bucket): void
{
    @unlink(rate_limit_path($bucket));
}

function init_schema(PDO $pdo): void
{
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS users (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            login VARCHAR(80) NOT NULL UNIQUE,
            password_hash VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS clients (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            phone VARCHAR(80) DEFAULT '',
            email VARCHAR(255) DEFAULT '',
            city VARCHAR(120) DEFAULT '',
            instagram VARCHAR(120) DEFAULT '',
            notes TEXT,
            is_favorite TINYINT(1) NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    ensure_column($pdo, 'clients', 'instagram', "VARCHAR(120) DEFAULT '' AFTER city");
    ensure_column($pdo, 'clients', 'notes', 'TEXT AFTER instagram');
    ensure_column($pdo, 'clients', 'is_favorite', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER notes');

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS products (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            slug VARCHAR(180) DEFAULT '',
            category VARCHAR(160) DEFAULT '',
            description TEXT,
            image_url VARCHAR(255) DEFAULT '',
            image_gallery JSON NULL,
            variants_json JSON NULL,
            merchant_title VARCHAR(255) DEFAULT '',
            merchant_description TEXT,
            name_en VARCHAR(255) DEFAULT '',
            category_en VARCHAR(160) DEFAULT '',
            description_en TEXT,
            merchant_title_en VARCHAR(255) DEFAULT '',
            merchant_description_en TEXT,
            price DECIMAL(12,2) NOT NULL DEFAULT 0,
            quantity INT NOT NULL DEFAULT 0,
            is_published TINYINT(1) NOT NULL DEFAULT 1,
            sort_order INT NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    ensure_column($pdo, 'products', 'slug', "VARCHAR(180) DEFAULT '' AFTER name");
    ensure_column($pdo, 'products', 'description', 'TEXT AFTER category');
    ensure_column($pdo, 'products', 'image_url', "VARCHAR(255) DEFAULT '' AFTER description");
    ensure_column($pdo, 'products', 'image_gallery', 'JSON NULL AFTER image_url');
    ensure_column($pdo, 'products', 'variants_json', 'JSON NULL AFTER image_gallery');
    ensure_column($pdo, 'products', 'merchant_title', "VARCHAR(255) DEFAULT '' AFTER variants_json");
    ensure_column($pdo, 'products', 'merchant_description', 'TEXT AFTER merchant_title');
    ensure_column($pdo, 'products', 'name_en', "VARCHAR(255) DEFAULT '' AFTER merchant_description");
    ensure_column($pdo, 'products', 'category_en', "VARCHAR(160) DEFAULT '' AFTER name_en");
    ensure_column($pdo, 'products', 'description_en', 'TEXT AFTER category_en');
    ensure_column($pdo, 'products', 'merchant_title_en', "VARCHAR(255) DEFAULT '' AFTER description_en");
    ensure_column($pdo, 'products', 'merchant_description_en', 'TEXT AFTER merchant_title_en');
    ensure_column($pdo, 'products', 'is_published', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER quantity');
    ensure_column($pdo, 'products', 'sort_order', 'INT NOT NULL DEFAULT 0 AFTER is_published');

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS orders (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            client_id INT UNSIGNED NULL,
            accepted_by_user_id INT UNSIGNED NULL,
            product_id INT UNSIGNED NULL,
            order_date DATE NULL,
            items_json JSON NULL,
            product TEXT NOT NULL,
            client VARCHAR(255) NOT NULL,
            sum DECIMAL(12,2) NOT NULL DEFAULT 0,
            payment_status VARCHAR(40) NOT NULL DEFAULT 'unpaid',
            delivery_method VARCHAR(40) NOT NULL DEFAULT 'nova_post',
            nova_post_branch VARCHAR(255) DEFAULT '',
            ukr_post_branch VARCHAR(255) DEFAULT '',
            pickup_point VARCHAR(255) DEFAULT '',
            shipping_phone VARCHAR(80) DEFAULT '',
            shipping_details TEXT,
            status VARCHAR(80) NOT NULL DEFAULT 'Прийнято',
            discount_client VARCHAR(20) NOT NULL DEFAULT '0%',
            rate VARCHAR(20) NOT NULL DEFAULT '10%',
            include_percent VARCHAR(20) NOT NULL DEFAULT 'Так',
            percent_sum DECIMAL(12,2) NOT NULL DEFAULT 0,
            order_salary DECIMAL(12,2) NOT NULL DEFAULT 0,
            salary_status VARCHAR(40) NOT NULL DEFAULT 'unpaid',
            note TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    ensure_column($pdo, 'orders', 'client_id', 'INT UNSIGNED NULL AFTER id');
    ensure_column($pdo, 'orders', 'accepted_by_user_id', 'INT UNSIGNED NULL AFTER client_id');
    ensure_column($pdo, 'orders', 'product_id', 'INT UNSIGNED NULL AFTER client_id');
    ensure_column($pdo, 'orders', 'items_json', 'JSON NULL AFTER order_date');
    ensure_column($pdo, 'orders', 'payment_status', "VARCHAR(40) NOT NULL DEFAULT 'unpaid' AFTER status");
    ensure_column($pdo, 'orders', 'delivery_method', "VARCHAR(40) NOT NULL DEFAULT 'nova_post' AFTER payment_status");
    ensure_column($pdo, 'orders', 'nova_post_branch', "VARCHAR(255) DEFAULT '' AFTER payment_status");
    ensure_column($pdo, 'orders', 'ukr_post_branch', "VARCHAR(255) DEFAULT '' AFTER nova_post_branch");
    ensure_column($pdo, 'orders', 'pickup_point', "VARCHAR(255) DEFAULT '' AFTER ukr_post_branch");
    ensure_column($pdo, 'orders', 'shipping_phone', "VARCHAR(80) DEFAULT '' AFTER pickup_point");
    ensure_column($pdo, 'orders', 'shipping_details', "TEXT AFTER shipping_phone");
    ensure_column($pdo, 'orders', 'salary_status', "VARCHAR(40) NOT NULL DEFAULT 'unpaid' AFTER order_salary");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS order_items (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            order_id INT UNSIGNED NOT NULL,
            product_id INT UNSIGNED NULL,
            variant_id VARCHAR(120) DEFAULT '',
            product_name VARCHAR(255) NOT NULL,
            volume VARCHAR(120) DEFAULT '',
            qty DECIMAL(12,2) NOT NULL DEFAULT 1,
            unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
            discount VARCHAR(20) NOT NULL DEFAULT '',
            line_total DECIMAL(12,2) NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_order_items_order_id (order_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    ensure_column($pdo, 'order_items', 'discount', "VARCHAR(20) NOT NULL DEFAULT '' AFTER unit_price");
    ensure_column($pdo, 'order_items', 'bundle_id', 'INT UNSIGNED NULL AFTER variant_id');
    ensure_column($pdo, 'order_items', 'bundle_items', 'JSON NULL AFTER bundle_id');

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS website_orders (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            source VARCHAR(40) NOT NULL DEFAULT 'site',
            customer_name VARCHAR(255) NOT NULL,
            contact VARCHAR(160) DEFAULT '',
            product VARCHAR(255) NOT NULL,
            volume VARCHAR(120) DEFAULT '',
            quantity INT NOT NULL DEFAULT 1,
            unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
            total_price DECIMAL(12,2) NOT NULL DEFAULT 0,
            notes TEXT,
            locale VARCHAR(10) DEFAULT '',
            status VARCHAR(40) NOT NULL DEFAULT 'new',
            client_id INT UNSIGNED NULL,
            linked_order_id INT UNSIGNED NULL,
            processed_by_user_id INT UNSIGNED NULL,
            processed_at TIMESTAMP NULL DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    ensure_column($pdo, 'website_orders', 'source', "VARCHAR(40) NOT NULL DEFAULT 'site' AFTER id");
    ensure_column($pdo, 'website_orders', 'customer_name', "VARCHAR(255) NOT NULL AFTER source");
    ensure_column($pdo, 'website_orders', 'contact', "VARCHAR(160) DEFAULT '' AFTER customer_name");
    ensure_column($pdo, 'website_orders', 'product', "VARCHAR(255) NOT NULL AFTER contact");
    ensure_column($pdo, 'website_orders', 'product_id', 'INT UNSIGNED NULL AFTER product');
    ensure_column($pdo, 'website_orders', 'volume', "VARCHAR(120) DEFAULT '' AFTER product");
    ensure_column($pdo, 'website_orders', 'variant_id', "VARCHAR(120) DEFAULT '' AFTER volume");
    ensure_column($pdo, 'website_orders', 'quantity', 'INT NOT NULL DEFAULT 1 AFTER volume');
    ensure_column($pdo, 'website_orders', 'unit_price', 'DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER quantity');
    ensure_column($pdo, 'website_orders', 'total_price', 'DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER unit_price');
    ensure_column($pdo, 'website_orders', 'items_json', 'JSON NULL AFTER total_price');
    ensure_column($pdo, 'website_orders', 'notes', 'TEXT AFTER total_price');
    ensure_column($pdo, 'website_orders', 'locale', "VARCHAR(10) DEFAULT '' AFTER notes");
    ensure_column($pdo, 'website_orders', 'status', "VARCHAR(40) NOT NULL DEFAULT 'new' AFTER locale");
    ensure_column($pdo, 'website_orders', 'client_id', 'INT UNSIGNED NULL AFTER status');
    ensure_column($pdo, 'website_orders', 'linked_order_id', 'INT UNSIGNED NULL AFTER client_id');
    ensure_column($pdo, 'website_orders', 'processed_by_user_id', 'INT UNSIGNED NULL AFTER linked_order_id');
    ensure_column($pdo, 'website_orders', 'processed_at', 'TIMESTAMP NULL DEFAULT NULL AFTER processed_by_user_id');

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS expenses (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            user_id INT UNSIGNED NULL,
            expense_date DATE NULL,
            title VARCHAR(255) NOT NULL,
            category VARCHAR(160) DEFAULT '',
            amount DECIMAL(12,2) NOT NULL DEFAULT 0,
            status VARCHAR(40) NOT NULL DEFAULT 'unpaid',
            payee VARCHAR(255) DEFAULT '',
            note TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    ensure_column($pdo, 'expenses', 'user_id', 'INT UNSIGNED NULL AFTER id');
    ensure_column($pdo, 'expenses', 'status', "VARCHAR(40) NOT NULL DEFAULT 'unpaid' AFTER amount");
    ensure_column($pdo, 'expenses', 'payee', "VARCHAR(255) DEFAULT '' AFTER status");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS reviews (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            author_name VARCHAR(160) NOT NULL,
            author_role VARCHAR(160) DEFAULT '',
            rating TINYINT UNSIGNED NOT NULL DEFAULT 5,
            text TEXT NOT NULL,
            image_url VARCHAR(255) DEFAULT '',
            sort_order INT NOT NULL DEFAULT 0,
            is_published TINYINT(1) NOT NULL DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    ensure_column($pdo, 'reviews', 'author_role', "VARCHAR(160) DEFAULT '' AFTER author_name");
    ensure_column($pdo, 'reviews', 'rating', 'TINYINT UNSIGNED NOT NULL DEFAULT 5 AFTER author_role');
    ensure_column($pdo, 'reviews', 'image_url', "VARCHAR(255) DEFAULT '' AFTER text");
    ensure_column($pdo, 'reviews', 'sort_order', 'INT NOT NULL DEFAULT 0 AFTER image_url');
    ensure_column($pdo, 'reviews', 'is_published', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER sort_order');

    ensure_column($pdo, 'products', 'sale_enabled', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER sort_order');
    ensure_column($pdo, 'products', 'sale_starts_at', 'DATETIME NULL AFTER sale_enabled');
    ensure_column($pdo, 'products', 'sale_ends_at', 'DATETIME NULL AFTER sale_starts_at');

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS settings (
            k VARCHAR(64) PRIMARY KEY,
            v VARCHAR(255) NOT NULL DEFAULT ''
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS bundles (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            name_en VARCHAR(255) DEFAULT '',
            description TEXT,
            description_en TEXT,
            image_url VARCHAR(255) DEFAULT '',
            items_json JSON NULL,
            price DECIMAL(12,2) NOT NULL DEFAULT 0,
            is_published TINYINT(1) NOT NULL DEFAULT 1,
            starts_at DATETIME NULL,
            ends_at DATETIME NULL,
            sort_order INT NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    if ((int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() === 0) {
        $hash = password_hash('1234', PASSWORD_DEFAULT);
        $insert = $pdo->prepare('INSERT INTO users (login, password_hash) VALUES (?, ?)');
        $insert->execute(['admin', $hash]);
    }

    backfill_order_items($pdo);
    backfill_website_order_links($pdo);
}

function ensure_column(PDO $pdo, string $table, string $column, string $definition): void
{
    $stmt = $pdo->prepare("
        SELECT COUNT(*)
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?
    ");
    $stmt->execute([$table, $column]);

    if ((int)$stmt->fetchColumn() === 0) {
        $pdo->exec("ALTER TABLE `$table` ADD COLUMN `$column` $definition");
    }
}

function b64url_encode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function b64url_decode(string $data): string
{
    return base64_decode(strtr($data . str_repeat('=', (4 - strlen($data) % 4) % 4), '-_', '+/')) ?: '';
}

function create_token(array $payload): string
{
    $header = ['alg' => 'HS256', 'typ' => 'JWT'];
    $payload['iat'] = time();
    $payload['exp'] = time() + 604800;

    $head = b64url_encode(json_encode($header, JSON_UNESCAPED_UNICODE));
    $body = b64url_encode(json_encode($payload, JSON_UNESCAPED_UNICODE));
    $signature = b64url_encode(hash_hmac('sha256', "$head.$body", JWT_SECRET, true));

    return "$head.$body.$signature";
}

function require_auth(): array
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/Bearer\s+(.+)/', $header, $matches)) {
        json_response(['error' => 'Token required'], 401);
    }

    $token = $matches[1];
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        json_response(['error' => 'Invalid token'], 401);
    }

    [$head, $body, $signature] = $parts;
    $valid = b64url_encode(hash_hmac('sha256', "$head.$body", JWT_SECRET, true));
    if (!hash_equals($valid, $signature)) {
        json_response(['error' => 'Invalid token'], 401);
    }

    $payload = json_decode(b64url_decode($body), true);
    if (!is_array($payload) || ($payload['exp'] ?? 0) < time()) {
        json_response(['error' => 'Token expired'], 401);
    }

    $stmt = db()->prepare('SELECT password_hash FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([(int)($payload['id'] ?? 0)]);
    $hash = $stmt->fetchColumn();
    if ($hash === false || !hash_equals(password_fingerprint((string)$hash), (string)($payload['pw'] ?? ''))) {
        json_response(['error' => 'Session expired'], 401);
    }

    return $payload;
}

function password_fingerprint(string $passwordHash): string
{
    return substr(hash_hmac('sha256', $passwordHash, JWT_SECRET), 0, 16);
}

function clean_description_html(string $html): string
{
    $html = preg_replace('#<(script|style|iframe|object|embed|template)\b.*?</\1\s*>#is', '', $html) ?? '';
    $html = strip_tags($html, '<h2><h3><h4><p><div><span><br><strong><b><em><i><u><ul><ol><li><blockquote>');
    $html = preg_replace_callback('#<(\w+)\b[^>]*>#', static function (array $m): string {
        $tag = strtolower($m[1]);
        return $tag === 'p' && preg_match('#\bclass\s*=\s*["\']desc-callout["\']#i', $m[0]) ? '<p class="desc-callout">' : "<$tag>";
    }, $html) ?? '';
    return trim($html);
}

function date_or_null(mixed $value): ?string
{
    $value = trim((string)$value);
    $date = DateTime::createFromFormat('!Y-m-d', $value);
    return $date && $date->format('Y-m-d') === $value ? $value : null;
}

function money_value(mixed $value): float
{
    $clean = str_replace(["\xc2\xa0", ' '], '', (string)$value);
    $clean = preg_replace('/[^\d,.\-]/u', '', $clean) ?? '0';
    $clean = str_replace(',', '.', $clean);
    return round((float)$clean, 2);
}

function pct_number(mixed $value, float $fallback = 10): float
{
    $clean = preg_replace('/[^\d,.\-]/u', '', (string)$value) ?? '';
    if ($clean === '') {
        return $fallback;
    }
    return (float)str_replace(',', '.', $clean);
}

function discount_amount(mixed $value, float $total): float
{
    $raw = trim((string)$value);
    if ($raw === '') {
        return 0;
    }

    $amount = str_contains($raw, '%')
        ? round($total * pct_number($raw, 0) / 100, 2)
        : money_value($raw);

    return min($total, max(0, $amount));
}

function normalize_bundle_items(mixed $value): array
{
    if (is_string($value)) {
        $value = json_decode($value, true);
    }
    $clean = [];
    foreach (is_array($value) ? array_slice($value, 0, 50) : [] as $item) {
        $name = is_array($item) ? mb_substr(trim((string)($item['name'] ?? '')), 0, 255) : '';
        if ($name === '') {
            continue;
        }
        $clean[] = [
            'productId' => (int)($item['productId'] ?? 0) ?: null,
            'variantId' => mb_substr(trim((string)($item['variantId'] ?? '')), 0, 120),
            'name' => $name,
            'volume' => mb_substr(trim((string)($item['volume'] ?? '')), 0, 120),
            'qty' => max(1, (int)($item['qty'] ?? 1)),
        ];
    }
    return $clean;
}

function normalize_order_items_array(array $items): array
{
    $clean = [];
    foreach ($items as $item) {
        if (!is_array($item)) {
            continue;
        }

        $name = trim((string)($item['name'] ?? $item['product_name'] ?? $item['product'] ?? ''));
        if ($name === '') {
            continue;
        }

        $qty = max(1, (float)($item['qty'] ?? 1));
        $price = money_value($item['price'] ?? $item['unit_price'] ?? 0);
        $discount = trim((string)($item['discount'] ?? ''));
        $gross = round($qty * $price, 2);

        $clean[] = [
            'productId' => (int)($item['productId'] ?? $item['product_id'] ?? 0) ?: null,
            'variantId' => trim((string)($item['variantId'] ?? $item['variant_id'] ?? '')),
            'bundleId' => (int)($item['bundleId'] ?? $item['bundle_id'] ?? 0) ?: null,
            'bundleItems' => normalize_bundle_items($item['bundleItems'] ?? $item['bundle_items'] ?? []),
            'name' => $name,
            'volume' => trim((string)($item['volume'] ?? '')),
            'qty' => $qty,
            'price' => $price,
            'discount' => $discount,
            'total' => round($gross - discount_amount($discount, $gross), 2),
        ];
    }

    return $clean;
}

function save_order_items(PDO $pdo, int $orderId, array $items): void
{
    $normalized = normalize_order_items_array($items);
    $delete = $pdo->prepare('DELETE FROM order_items WHERE order_id = ?');
    $delete->execute([$orderId]);

    if (!$normalized) {
        return;
    }

    $placeholders = implode(', ', array_fill(0, count($normalized), '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'));
    $insert = $pdo->prepare("
        INSERT INTO order_items (order_id, product_id, variant_id, bundle_id, bundle_items, product_name, volume, qty, unit_price, discount, line_total)
        VALUES $placeholders
    ");

    $params = [];
    foreach ($normalized as $item) {
        array_push(
            $params,
            $orderId,
            $item['productId'],
            $item['variantId'],
            $item['bundleId'],
            $item['bundleItems'] ? json_encode($item['bundleItems'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
            $item['name'],
            $item['volume'],
            $item['qty'],
            $item['price'],
            $item['discount'],
            $item['total'],
        );
    }
    $insert->execute($params);
}

function fetch_order_items_map(PDO $pdo, array $orderIds): array
{
    $orderIds = array_values(array_filter(array_map('intval', $orderIds), static fn ($id) => $id > 0));
    if (!$orderIds) {
        return [];
    }

    $placeholders = implode(', ', array_fill(0, count($orderIds), '?'));
    $stmt = $pdo->prepare("
        SELECT order_id, product_id, variant_id, bundle_id, bundle_items, product_name, volume, qty, unit_price, discount, line_total
        FROM order_items
        WHERE order_id IN ($placeholders)
        ORDER BY order_id ASC, id ASC
    ");
    $stmt->execute($orderIds);

    $map = [];
    foreach ($stmt->fetchAll() as $row) {
        $map[(int)$row['order_id']][] = [
            'productId' => isset($row['product_id']) ? (int)$row['product_id'] : null,
            'variantId' => trim((string)($row['variant_id'] ?? '')),
            'bundleId' => isset($row['bundle_id']) ? (int)$row['bundle_id'] : null,
            'bundleItems' => normalize_bundle_items($row['bundle_items'] ?? []),
            'name' => (string)$row['product_name'],
            'volume' => (string)($row['volume'] ?? ''),
            'qty' => (float)$row['qty'],
            'price' => (float)$row['unit_price'],
            'discount' => (string)($row['discount'] ?? ''),
            'total' => (float)$row['line_total'],
        ];
    }

    return $map;
}

function backfill_order_items(PDO $pdo): void
{
    $rows = $pdo->query('
        SELECT o.id, o.items_json
        FROM orders o
        LEFT JOIN order_items oi ON oi.order_id = o.id
        GROUP BY o.id, o.items_json
        HAVING COUNT(oi.id) = 0 AND o.items_json IS NOT NULL
    ')->fetchAll();

    foreach ($rows as $row) {
        $decoded = json_decode((string)($row['items_json'] ?? '[]'), true);
        if (!is_array($decoded) || !$decoded) {
            continue;
        }
        save_order_items($pdo, (int)$row['id'], $decoded);
    }
}

function backfill_website_order_links(PDO $pdo): void
{
    $orders = $pdo->query("
        SELECT id, product, volume
        FROM website_orders
        WHERE (product_id IS NULL OR product_id = 0 OR variant_id = '')
          AND product <> ''
          AND volume <> ''
    ")->fetchAll();

    if (!$orders) {
        return;
    }

    $products = $pdo->query('SELECT id, name, variants_json FROM products')->fetchAll();
    $index = [];
    foreach ($products as $product) {
        $variants = json_decode((string)($product['variants_json'] ?? '[]'), true);
        if (!is_array($variants)) {
            continue;
        }

        foreach ($variants as $variant) {
            if (!is_array($variant)) {
                continue;
            }

            $label = trim((string)($variant['label'] ?? ''));
            if ($label === '') {
                continue;
            }

            $sku = trim((string)($variant['sku'] ?? ''));
            $price = money_value($variant['price'] ?? 0);
            $variantId = trim((string)($variant['id'] ?? $variant['variantId'] ?? ''));
            if ($variantId === '') {
                $variantId = substr(sha1($sku !== '' ? $sku : ($label . '|' . $price)), 0, 12);
            }

            $key = mb_strtolower(trim((string)$product['name'])) . '|' . mb_strtolower($label);
            $index[$key] = [
                'productId' => (int)$product['id'],
                'variantId' => $variantId,
            ];
        }
    }

    $update = $pdo->prepare('UPDATE website_orders SET product_id = ?, variant_id = ? WHERE id = ?');
    foreach ($orders as $order) {
        $key = mb_strtolower(trim((string)$order['product'])) . '|' . mb_strtolower(trim((string)$order['volume']));
        if (!isset($index[$key])) {
            continue;
        }

        $update->execute([
            $index[$key]['productId'],
            $index[$key]['variantId'],
            (int)$order['id'],
        ]);
    }
}

function datetime_or_null(mixed $value): ?string
{
    $value = str_replace('T', ' ', trim((string)$value));
    foreach (['Y-m-d H:i:s', 'Y-m-d H:i'] as $format) {
        $date = DateTime::createFromFormat('!' . $format, $value);
        if ($date && $date->format($format) === $value) {
            return $date->format('Y-m-d H:i:s');
        }
    }
    return null;
}

function window_is_active(?string $startsAt, ?string $endsAt): bool
{
    $now = date('Y-m-d H:i:s');
    return (empty($startsAt) || $startsAt <= $now) && (empty($endsAt) || $endsAt >= $now);
}

function product_sale_active(array $row): bool
{
    return !empty($row['sale_enabled']) && window_is_active($row['sale_starts_at'] ?? null, $row['sale_ends_at'] ?? null);
}

function iso_datetime(?string $value): ?string
{
    return $value ? (new DateTime($value))->format(DATE_ATOM) : null;
}

function variant_id(array $variant): string
{
    $id = trim((string)($variant['id'] ?? $variant['variantId'] ?? ''));
    if ($id !== '') {
        return $id;
    }
    $sku = trim((string)($variant['sku'] ?? ''));
    return substr(sha1($sku !== '' ? $sku : trim((string)($variant['label'] ?? '')) . '|' . money_value($variant['price'] ?? 0)), 0, 12);
}

function sale_percent(mixed $value): float
{
    $percent = round((float)str_replace(',', '.', (string)$value), 1);
    return $percent > 0 && $percent < 100 ? $percent : 0;
}

function variant_prices(array $variant, bool $saleActive): array
{
    $price = money_value($variant['price'] ?? 0);
    $percent = sale_percent($variant['salePercent'] ?? 0);
    $salePrice = $percent > 0 ? round($price * (100 - $percent) / 100, 2) : money_value($variant['salePrice'] ?? 0);
    $onSale = $saleActive && $salePrice > 0 && $salePrice < $price;
    return [
        'price' => $onSale ? $salePrice : $price,
        'oldPrice' => $onSale ? $price : null,
        'percent' => $onSale ? ($percent ?: round((1 - $salePrice / $price) * 100)) : 0,
    ];
}

function load_bundle(PDO $pdo, int $bundleId, bool $requireActive = true): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM bundles WHERE id = ? LIMIT 1');
    $stmt->execute([$bundleId]);
    $row = $stmt->fetch();
    if (!$row || ($requireActive && (!(int)$row['is_published'] || !window_is_active($row['starts_at'], $row['ends_at'])))) {
        return null;
    }
    return describe_bundle($pdo, $row);
}

function describe_bundle(PDO $pdo, array $row): array
{
    $items = json_decode((string)($row['items_json'] ?? '[]'), true);
    $items = is_array($items) ? $items : [];
    $productIds = array_values(array_unique(array_filter(array_map(static fn ($i) => (int)($i['productId'] ?? 0), $items))));
    $products = [];
    if ($productIds) {
        $stmt = $pdo->prepare('SELECT id, name, name_en, image_url, image_gallery, variants_json, sale_enabled, sale_starts_at, sale_ends_at FROM products WHERE id IN (' . implode(',', array_fill(0, count($productIds), '?')) . ')');
        $stmt->execute($productIds);
        foreach ($stmt->fetchAll() as $product) {
            $products[(int)$product['id']] = $product;
        }
    }

    $contents = [];
    $regularTotal = 0.0;
    foreach ($items as $item) {
        $product = $products[(int)($item['productId'] ?? 0)] ?? null;
        if (!$product) {
            continue;
        }
        $variants = json_decode((string)($product['variants_json'] ?? '[]'), true);
        $saleActive = product_sale_active($product);
        foreach (is_array($variants) ? $variants : [] as $variant) {
            if (!is_array($variant) || variant_id($variant) !== (string)($item['variantId'] ?? '')) {
                continue;
            }
            $qty = max(1, (int)($item['qty'] ?? 1));
            $unit = variant_prices($variant, $saleActive)['price'];
            $gallery = json_decode((string)($product['image_gallery'] ?? '[]'), true);
            $regularTotal += $unit * $qty;
            $contents[] = [
                'productId' => (int)$product['id'],
                'variantId' => variant_id($variant),
                'name' => (string)$product['name'],
                'nameEn' => (string)($product['name_en'] ?? ''),
                'volume' => trim((string)($variant['label'] ?? '')),
                'qty' => $qty,
                'price' => $unit,
                'imageUrl' => (is_array($gallery) && $gallery ? (string)$gallery[0] : '') ?: (string)($product['image_url'] ?? ''),
            ];
            break;
        }
    }

    $price = (float)$row['price'];
    return [
        'id' => (int)$row['id'],
        'name' => (string)$row['name'],
        'nameEn' => (string)($row['name_en'] ?? ''),
        'description' => (string)($row['description'] ?? ''),
        'descriptionEn' => (string)($row['description_en'] ?? ''),
        'imageUrl' => (string)($row['image_url'] ?? ''),
        'items' => $contents,
        'price' => $price,
        'oldPrice' => round($regularTotal, 2),
        'savings' => max(0, round($regularTotal - $price, 2)),
        'isPublished' => (int)$row['is_published'],
        'startsAt' => $row['starts_at'],
        'endsAt' => $row['ends_at'],
        'endsAtIso' => iso_datetime($row['ends_at']),
        'isActive' => (int)$row['is_published'] === 1 && window_is_active($row['starts_at'], $row['ends_at']),
        'sortOrder' => (int)($row['sort_order'] ?? 0),
    ];
}

function normalize_order(array $row): array
{
    $items = normalize_order_items_array($row['items'] ?? []);
    if (!empty($row['items_json'])) {
        $decoded = json_decode((string)$row['items_json'], true);
        if (!$items && is_array($decoded)) {
            $items = normalize_order_items_array($decoded);
        }
    }

    return [
        'id' => (int)$row['id'],
        'clientId' => isset($row['client_id']) ? (int)$row['client_id'] : null,
        'productId' => isset($row['product_id']) ? (int)$row['product_id'] : null,
        'acceptedByUserId' => isset($row['accepted_by_user_id']) ? (int)$row['accepted_by_user_id'] : null,
        'acceptedByLogin' => $row['accepted_by_login'] ?? '',
        'date' => $row['order_date'],
        'items' => $items,
        'product' => $row['product'],
        'client' => $row['client'],
        'sum' => (float)$row['sum'],
        'sumLabel' => number_format((float)$row['sum'], 2, ',', ' ') . ' грн',
        'status' => $row['status'],
        'paymentStatus' => $row['payment_status'] ?? 'unpaid',
        'paymentStatusLabel' => ($row['payment_status'] ?? 'unpaid') === 'paid' ? 'Оплачено' : 'Не оплачено',
        'deliveryMethod' => $row['delivery_method'] ?? 'nova_post',
        'novaPostBranch' => $row['nova_post_branch'] ?? '',
        'ukrPostBranch' => $row['ukr_post_branch'] ?? '',
        'pickupPoint' => $row['pickup_point'] ?? '',
        'shippingPhone' => $row['shipping_phone'] ?? '',
        'shippingDetails' => $row['shipping_details'] ?? '',
        'discountClient' => $row['discount_client'],
        'discount' => $row['rate'],
        'insurance' => $row['include_percent'],
        'insuranceCost' => (float)$row['percent_sum'],
        'cod' => (float)$row['order_salary'],
        'salaryStatus' => $row['salary_status'] ?? 'unpaid',
        'salaryStatusLabel' => ($row['salary_status'] ?? 'unpaid') === 'paid' ? 'Виплачено' : 'Не виплачено',
        'note' => $row['note'] ?? '',
    ];
}
