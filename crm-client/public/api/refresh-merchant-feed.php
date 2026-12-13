<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_auth();
require_once __DIR__ . '/merchant-feed.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(['error' => 'Method not allowed'], 405);
}

$xml = generate_merchant_feed_xml(db());
$target = dirname(__DIR__) . '/google-merchant-feed.xml';

if (@file_put_contents($target, $xml) === false) {
    json_response(['error' => 'Не вдалося записати google-merchant-feed.xml'], 500);
}

json_response([
    'success' => true,
    'file' => 'google-merchant-feed.xml',
    'url' => '/google-merchant-feed.xml',
    'bytes' => strlen($xml),
    'updatedAt' => date(DATE_ATOM),
]);
