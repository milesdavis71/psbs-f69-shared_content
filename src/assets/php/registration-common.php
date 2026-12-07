<?php
// Server-side validation remains mandatory even when the browser validates.
function registration_error($status, $message) {
    http_response_code($status);
    if (strpos($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json') !== false) {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        exit(json_encode(['ok' => false, 'message' => $message], JSON_UNESCAPED_UNICODE));
    }
    header('Content-Type: text/html; charset=utf-8');
    $safeMessage = htmlspecialchars($message, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    exit('<!doctype html><html lang="hu"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sikertelen bek&#252;ld&#233;s</title><body><p role="alert" style="color: #b91c1c">' . $safeMessage . '</p></body></html>');
}

// The local configuration file lives next to the PHP handlers on the server.
// A development server may point elsewhere (REGISTRATION_CONFIG_FILE) so the
// source copy stays out of the build output and never reaches the hosting.
function registration_config_file()
{
    $file = getenv('REGISTRATION_CONFIG_FILE');
    if (!is_string($file) || trim($file) === '') $file = __DIR__ . '/storage-config.local.php';
    return $file;
}

function registration_config() {
    $file = registration_config_file();
    $config = is_file($file) ? require $file : [];
    return is_array($config) ? $config : [];
}

function registration_log($event, $details = []) {
    $line = json_encode(['time' => gmdate('c'), 'event' => $event] + $details, JSON_UNESCAPED_UNICODE) . "\n";
    if (@file_put_contents(registration_data_dir() . '/operations.jsonl', $line, FILE_APPEND | LOCK_EX) === false) {
        error_log('Petofi registration: cannot write operations log (' . $event . ')');
    }
}

function registration_data_dir() {
    $dir = getenv('REGISTRATION_DATA_DIR');
    if (!$dir) {
        $configFile = registration_config_file();
        $config = is_file($configFile) ? require $configFile : [];
        if (!is_array($config) || ($config['web_storage_verified'] ?? false) !== true) {
            registration_error(503, 'Az adattároló védelmének ellenőrzése és engedélyezése még szükséges. Kérjük, jelezze az iskolának.');
        }
        $dir = __DIR__ . '/private';
        if (!is_file($dir . '/.htaccess')) {
            registration_error(503, 'Az adattároló védelmi fájlja hiányzik. Kérjük, jelezze az iskolának.');
        }
    }
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
        registration_error(500, 'Az adattároló nem elérhető. Kérjük, jelezze az iskolának.');
    }
    if (!is_writable($dir)) registration_error(500, 'Az adattároló nem írható. Kérjük, jelezze az iskolának.');
    return $dir;
}

function registration_accept($category, $filename) {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: POST');
        registration_error(405, 'Az űrlapot POST kéréssel kell beküldeni.');
    }
    $fields = ['vez_nev_tan', 'ker_nev_tan', 'mese_cime', 'iskola_neve', $category,
        'vez_nev_ped', 'ker_nev_ped', 'vez_nev_kapcs', 'ker_nev_kapcs', 'email'];
    $values = [];
    foreach ($fields as $field) {
        $value = $_POST[$field] ?? null;
        if (!is_string($value) || trim($value) === '' || strlen($value) > 1000 || preg_match('/[\x00-\x1F\x7F]/', $value)) {
            registration_error(422, 'Hiányzó vagy hibás mező: ' . $field);
        }
        $values[$field] = trim($value);
    }
    if (!filter_var($values['email'], FILTER_VALIDATE_EMAIL) || ($_POST['adatkezeles'] ?? '') !== '1') {
        registration_error(422, 'Érvényes e-mail cím és az adatkezelési tájékoztató elfogadása szükséges.');
    }
    $allowed = $category === 'osztaly' ? ['2 osztály', '3 osztály', '4 osztály'] : ['5-6. korcsoport', '7-8. korcsoport'];
    if (!in_array($values[$category], $allowed, true)) registration_error(422, 'Hibás korcsoport.');
    $file = fopen(registration_data_dir() . '/' . $filename, 'ab');
    if (!$file || !flock($file, LOCK_EX)) registration_error(500, 'A jelentkezés mentése nem sikerült.');
    // Quote separators and neutralize spreadsheet formulas in downloaded CSVs.
    $row = array_map(function ($value) {
        return preg_match('/^[=+@-]/', $value) ? "'" . $value : $value;
    }, array_values($values));
    $saved = fputcsv($file, $row, ';', '"', '') !== false && fflush($file);
    flock($file, LOCK_UN);
    fclose($file);
    if (!$saved) registration_error(500, 'A jelentkezés mentése nem sikerült.');
    // Existing email templates interpolate these values as HTML.
    foreach ($values as $key => $value) $_POST[$key] = htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
    $_POST['email'] = $values['email'];
}
