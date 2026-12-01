<?php
// Server-side validation remains mandatory even when the browser validates.
function registration_error($status, $message) {
    http_response_code($status);
    header('Content-Type: text/plain; charset=utf-8');
    exit($message);
}

function registration_data_dir() {
    $dir = getenv('REGISTRATION_DATA_DIR') ?: dirname(__DIR__, 3) . '/petofi-registration-data';
    if (!is_dir($dir) && !mkdir($dir, 0700, true)) {
        registration_error(500, 'Az adattároló nem elérhető. Kérjük, jelezze az iskolának.');
    }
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
