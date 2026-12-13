<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_auth();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(['error' => 'Method not allowed'], 405);
}

if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
    json_response(['error' => 'Image file is required'], 400);
}

$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
    json_response(['error' => 'Image upload failed'], 400);
}

$tmpPath = (string)($file['tmp_name'] ?? '');
if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
    json_response(['error' => 'Uploaded file is invalid'], 400);
}

$finfo = finfo_open(FILEINFO_MIME_TYPE);
$mime = $finfo ? finfo_file($finfo, $tmpPath) : '';
if ($finfo) {
    finfo_close($finfo);
}

$extensions = [
    'image/jpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
];

$extension = $extensions[$mime] ?? null;
if ($extension === null) {
    json_response(['error' => 'Only JPG, PNG and WEBP files are allowed'], 400);
}

$dirPart = date('Y/m');
$uploadDir = dirname(__DIR__) . '/uploads/products/' . $dirPart;
if (!is_dir($uploadDir) && !mkdir($uploadDir, 0775, true) && !is_dir($uploadDir)) {
    json_response(['error' => 'Unable to create upload directory'], 500);
}

$filename = 'product-' . date('Ymd-His') . '-' . bin2hex(random_bytes(4)) . '.' . $extension;
$targetPath = $uploadDir . '/' . $filename;

if (!move_uploaded_file($tmpPath, $targetPath)) {
    json_response(['error' => 'Unable to save uploaded image'], 500);
}

$scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
$publicBase = preg_replace('#/api$#', '', $scriptDir) ?: '';
$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$host = $_SERVER['HTTP_HOST'] ?? 'localhost';
$url = $scheme . '://' . $host . $publicBase . '/uploads/products/' . $dirPart . '/' . $filename;

json_response([
    'ok' => true,
    'url' => $url,
], 201);
