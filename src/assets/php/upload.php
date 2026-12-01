<?php
require_once __DIR__ . '/registration-common.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    registration_error(405, 'POST kérés szükséges.');
}
$file = $_FILES['file'] ?? null;
if (!$file || !is_string($file['tmp_name']) || $file['error'] !== UPLOAD_ERR_OK || $file['size'] > 10 * 1024 * 1024) {
    registration_error(422, 'Legfeljebb 10 MB méretű PDF, JPG vagy PNG tölthető fel.');
}
$types = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png'];
$mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
if (!isset($types[$mime])) registration_error(422, 'Nem támogatott fájltípus.');
$dir = registration_data_dir() . '/uploads';
if (!is_dir($dir) && !mkdir($dir, 0700, true)) registration_error(500, 'A feltöltés nem sikerült.');
$name = bin2hex(random_bytes(16)) . '.' . $types[$mime];
if (!move_uploaded_file($file['tmp_name'], $dir . '/' . $name)) registration_error(500, 'A feltöltés nem sikerült.');
header('Content-Type: text/plain; charset=utf-8');
echo 'Sikeres feltöltés. Azonosító: ' . $name;
