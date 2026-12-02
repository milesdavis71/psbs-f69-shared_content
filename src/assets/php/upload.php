<?php
require_once __DIR__ . '/registration-common.php';
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
// Ensure storage and validation errors also use the JSON API response format.
$_SERVER['HTTP_ACCEPT'] = 'application/json';

function upload_bytes($value)
{
    $value = trim($value);
    $unit = strtolower(substr($value, -1));
    return (int)((float)$value * (['g' => 1073741824, 'm' => 1048576, 'k' => 1024][$unit] ?? 1));
}
function upload_fail($status, $code, $message)
{
    http_response_code($status);
    exit(json_encode(['ok' => false, 'code' => $code, 'message' => $message . ' (' . $code . ')'], JSON_UNESCAPED_UNICODE));
}
try {
    $postLimit = upload_bytes(ini_get('post_max_size'));
    $fileLimit = upload_bytes(ini_get('upload_max_filesize'));
    $limit = min(
        10 * 1024 * 1024,
        $fileLimit > 0 ? $fileLimit : PHP_INT_MAX,
        $postLimit > 0 ? max(0, $postLimit - 65536) : PHP_INT_MAX
    );
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        if (!filter_var(ini_get('file_uploads'), FILTER_VALIDATE_BOOLEAN)) upload_fail(503, 'UPLOADS_DISABLED', 'A tárhelyen a PHP-fájlfeltöltés ki van kapcsolva.');
        if (!class_exists('finfo')) upload_fail(503, 'FILEINFO_MISSING', 'A tárhelyen a PHP fileinfo kiegészítő nincs bekapcsolva.');
        echo json_encode(['ok' => true, 'max_bytes' => $limit, 'types' => ['pdf', 'jpg', 'jpeg', 'png']]);
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: GET, POST');
        upload_fail(405, 'METHOD', 'POST kérés szükséges.');
    }
    if ($postLimit > 0 && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $postLimit) {
        upload_fail(413, 'POST_LIMIT', 'A kérés nagyobb a tárhely által engedélyezett méretnél. Kisebb fájllal próbálja újra.');
    }
    $file = $_FILES['file'] ?? null;
    if (!is_array($file) || !isset($file['error']) || is_array($file['error'])) upload_fail(422, 'NO_FILE', 'Válasszon ki egy fájlt.');
    $errors = [
        UPLOAD_ERR_INI_SIZE => [413, 'PHP_FILE_LIMIT', 'A fájl meghaladja a tárhely feltöltési korlátját.'],
        UPLOAD_ERR_FORM_SIZE => [413, 'FORM_LIMIT', 'A fájl túl nagy.'],
        UPLOAD_ERR_PARTIAL => [422, 'PARTIAL', 'A fájl csak részben érkezett meg. Próbálja újra.'],
        UPLOAD_ERR_NO_FILE => [422, 'NO_FILE', 'Nem érkezett fájl.'],
        UPLOAD_ERR_NO_TMP_DIR => [503, 'TEMP_DIRECTORY', 'A tárhely ideiglenes feltöltési mappája hiányzik. Jelezze az iskolának.'],
        UPLOAD_ERR_CANT_WRITE => [503, 'TEMP_WRITE', 'A tárhely nem tudta lemezre írni a fájlt. Jelezze az iskolának.'],
        UPLOAD_ERR_EXTENSION => [503, 'PHP_EXTENSION', 'A tárhely egyik PHP-kiegészítője leállította a feltöltést.'],
    ];
    if (isset($errors[$file['error']])) upload_fail(...$errors[$file['error']]);
    if ($file['error'] !== UPLOAD_ERR_OK || !is_string($file['tmp_name'] ?? null) || !is_uploaded_file($file['tmp_name'])) upload_fail(422, 'INVALID_UPLOAD', 'Érvénytelen feltöltés.');
    $size = filesize($file['tmp_name']);
    if (!$size || $size > $limit) upload_fail(413, 'SIZE', 'Üres vagy túl nagy fájl. Válasszon a kijelzett korlátnál kisebb fájlt.');
    if (!class_exists('finfo')) upload_fail(503, 'FILEINFO_MISSING', 'A tárhelyen a fájltípus ellenőrzéséhez szükséges PHP fileinfo kiegészítő nincs bekapcsolva.');
    $competition = $_GET['urlap'] ?? '';
    if (!is_string($competition) || !in_array($competition, ['mese_nyilatkozat', 'proza_nyilatkozat'], true)) upload_fail(422, 'COMPETITION', 'Ismeretlen verseny. Frissítse az oldalt.');
    $types = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png'];
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
    $extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
    if (!isset($types[$mime]) || !in_array($extension, $mime === 'image/jpeg' ? ['jpg', 'jpeg'] : [$types[$mime]], true)) upload_fail(422, 'FILE_TYPE', 'Csak valódi PDF, JPG vagy PNG fájl tölthető fel.');
    $dir = registration_data_dir() . '/uploads';
    if ((!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) || !is_writable($dir)) upload_fail(503, 'UPLOAD_DIRECTORY', 'A nyilatkozatok mappája nem írható. Jelezze az iskolának.');
    $id = bin2hex(random_bytes(16));
    $name = $id . '.' . $types[$mime];
    if (!@move_uploaded_file($file['tmp_name'], $dir . '/' . $name)) upload_fail(500, 'MOVE_FAILED', 'A fájl végleges mentése nem sikerült.');
    @chmod($dir . '/' . $name, 0600);
    $originalName = preg_replace('/[\x00-\x1F\x7F]/u', '', basename(str_replace('\\', '/', $file['name'])));
    $metadata = [
        'id' => $id,
        'file' => $name,
        'original_name' => $originalName,
        'competition' => $competition,
        'size' => $size,
        'mime' => $mime,
        'uploaded_at' => gmdate('c')
    ];
    if (@file_put_contents($dir . '/' . $id . '.json', json_encode($metadata, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_INVALID_UTF8_SUBSTITUTE), LOCK_EX) === false) {
        @unlink($dir . '/' . $name);
        upload_fail(500, 'METADATA_WRITE', 'A fájl adatainak mentése nem sikerült. Kérjük, próbálja újra.');
    }
    clearstatcache(true, $dir . '/' . $name);
    if (!is_file($dir . '/' . $name) || filesize($dir . '/' . $name) !== $size) {
        upload_fail(500, 'VERIFY_FAILED', 'A fájl mentés utáni ellenőrzése nem sikerült. Jelezze az iskolának.');
    }
    // The response is written for the uploader: no server paths, permissions or
    // other developer diagnostics are exposed. The stored file and its sibling
    // .json metadata are the only record of the upload.
    http_response_code(201);
    echo json_encode(['ok' => true, 'id' => $id, 'message' => 'Sikeres feltöltés. A nyilatkozat megérkezett, azonosító: ' . $id], JSON_UNESCAPED_UNICODE);
} catch (Throwable $error) {
    error_log('Petofi upload internal error: ' . get_class($error));
    upload_fail(500, 'UPLOAD_INTERNAL', 'Belső feltöltési hiba. Kérjük, jelezze az iskolának a hibakódot.');
}
