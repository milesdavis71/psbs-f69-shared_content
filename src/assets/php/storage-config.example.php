<?php
// Copy on the SERVER to storage-config.local.php after checking that
// /assets/php/private/access-check.txt returns HTTP 403 (not 200 or 404).
// Set true only after verifying the server enforces private/.htaccess.
return [
    'web_storage_verified' => false,
    'mail' => [
        'transport' => 'mail', // Keep the working hosting mail service; alternatively 'smtp'.
        'from_address' => 'admin@petofiszeged.hu',
        'from_name' => 'Szegedi Petőfi Sándor Általános Iskola',
        // SMTP: use the provider's authorized sender and credentials.
        'smtp_host' => '',
        'smtp_port' => 587,
        'smtp_security' => 'tls', // 'tls' (STARTTLS, usually 587) or 'ssl' (usually 465)
        'smtp_username' => '',
        'smtp_password' => '', // Only fill in storage-config.local.php on the server.
    ],
];
