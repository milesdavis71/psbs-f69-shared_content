<?php
require_once __DIR__ . '/registration-common.php';
foreach (['Exception', 'PHPMailer', 'SMTP'] as $class) require_once __DIR__ . '/vendor/phpmailer/' . $class . '.php';

// Every recipient gets a separate message; organizer addresses are not disclosed.
function registration_send_mail($recipients, $subject, $html, $replyTo = null) {
    $settings = registration_config()['mail'] ?? [];
    $ok = true;
    foreach (explode(',', $recipients) as $recipient) {
        $id = bin2hex(random_bytes(12));
        try {
            $mail = new \PHPMailer\PHPMailer\PHPMailer(true);
            $mail->CharSet = 'UTF-8';
            $mail->Timeout = 15;
            $mail->setFrom($settings['from_address'] ?? 'admin@petofiszeged.hu', $settings['from_name'] ?? 'Szegedi Petőfi Sándor Általános Iskola');
            $mail->addAddress(trim($recipient));
            if ($replyTo) $mail->addReplyTo($replyTo);
            $mail->Subject = $subject;
            $mail->isHTML(true);
            $mail->Body = $html;
            $mail->AltBody = html_entity_decode(strip_tags(str_replace(['</p>', '</tr>', '<br>', '<br/>', '<br />'], "\n", $html)), ENT_QUOTES, 'UTF-8');
            if (getenv('REGISTRATION_DEV') === '1') {
                $mail->preSend();
                $dir = registration_data_dir() . '/mail-preview';
                if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) throw new RuntimeException('preview_directory');
                if (file_put_contents($dir . '/' . $id . '.eml', $mail->getSentMIMEMessage(), LOCK_EX) === false) throw new RuntimeException('preview_write');
                registration_log('mail_preview', ['id' => $id]);
                continue;
            }
            $transport = $settings['transport'] ?? 'mail';
            if ($transport === 'smtp') {
                $security = $settings['smtp_security'] ?? 'tls';
                if (!in_array($security, ['tls', 'ssl'], true)) throw new RuntimeException('smtp_security');
                $mail->isSMTP();
                $mail->Host = $settings['smtp_host'] ?? '';
                $mail->Port = (int)($settings['smtp_port'] ?? 587);
                $mail->SMTPSecure = $security;
                $mail->SMTPAuth = true;
                $mail->Username = $settings['smtp_username'] ?? '';
                $mail->Password = $settings['smtp_password'] ?? '';
                if (!$mail->Host || !$mail->Username || !$mail->Password) throw new RuntimeException('smtp_config');
            } elseif ($transport !== 'mail') {
                throw new RuntimeException('mail_transport');
            }
            $mail->send();
            registration_log('mail_accepted', ['id' => $id]);
        } catch (Throwable $error) {
            $ok = false;
            // Redact credentials and addresses, but retain the actionable transport error.
            $diagnostic = $error->getMessage();
            foreach (['smtp_password', 'smtp_username'] as $key) {
                if (!empty($settings[$key])) $diagnostic = str_replace($settings[$key], '[redacted]', $diagnostic);
            }
            $diagnostic = preg_replace('/[^\s<>]+@[^\s<>]+/', '[email]', $diagnostic);
            registration_log('mail_failed', ['id' => $id, 'code' => get_class($error), 'detail' => substr($diagnostic, 0, 500)]);
        }
    }
    return $ok;
}
