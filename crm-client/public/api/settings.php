<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
$auth = require_auth();

$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];

const SETTINGS_DEFAULTS = [
    'companyName' => 'PettyPet CRM',
    'email' => '',
    'phone' => '',
    'currency' => 'UAH',
    'timezone' => 'Europe/Kyiv',
];

function load_settings(PDO $pdo): array
{
    $settings = SETTINGS_DEFAULTS;
    foreach ($pdo->query('SELECT k, v FROM settings')->fetchAll() as $row) {
        if (array_key_exists($row['k'], $settings)) {
            $settings[$row['k']] = (string)$row['v'];
        }
    }
    return $settings;
}

if ($method === 'GET') {
    json_response(load_settings($pdo));
}

if ($method === 'PUT') {
    if (($auth['login'] ?? '') !== 'admin') {
        json_response(['error' => 'Змінювати налаштування може лише admin'], 403);
    }

    $data = input_json();
    $stmt = $pdo->prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)');
    foreach (array_keys(SETTINGS_DEFAULTS) as $key) {
        if (array_key_exists($key, $data)) {
            $stmt->execute([$key, mb_substr(trim((string)$data[$key]), 0, 255)]);
        }
    }
    json_response(load_settings($pdo));
}

json_response(['error' => 'Method not allowed'], 405);
