<?php
/*
 * UniVibe single PHP backend.
 * Update the database credentials below for your local server.
 */
declare(strict_types=1);
// This file is a JSON API: PHP warnings/deprecations must never be printed into the response
// (they would break JSON.parse in the browser). They are written to the PHP error log instead.
error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');
session_start();
header('Content-Type: application/json; charset=utf-8');

$DB_HOST = 'localhost';
$DB_NAME = 'univibe';
$DB_USER = 'root';
$DB_PASS = '';
$GOOGLE_CLIENT_ID = getenv('UNIVIBE_GOOGLE_CLIENT_ID') ?: '7074735307-hm0a14oe8f3f34q3sfcf05r5f8g6q5gk.apps.googleusercontent.com';

function google_base64url_decode(string $value): string|false
{
    $padding = (4 - strlen($value) % 4) % 4;
    return base64_decode(strtr($value, '-_', '+/') . str_repeat('=', $padding), true);
}

function der_length(int $length): string
{
    if ($length < 128)
        return chr($length);
    $bytes = '';
    while ($length > 0) {
        $bytes .= chr($length & 0xff);
        $length >>= 8;
    }
    $bytes = strrev($bytes);
    return chr(0x80 | strlen($bytes)) . $bytes;
}

function der_sequence(string $value): string
{
    return "\x30" . der_length(strlen($value)) . $value;
}

function der_integer(string $value): string
{
    $value = ltrim($value, "\x00");
    if ($value === '' || (ord($value[0]) & 0x80))
        $value = "\x00" . $value;
    return "\x02" . der_length(strlen($value)) . $value;
}

function google_rsa_jwk_to_pem(array $key): string|false
{
    $modulus = google_base64url_decode((string) ($key['n'] ?? ''));
    $exponent = google_base64url_decode((string) ($key['e'] ?? ''));
    if ($modulus === false || $exponent === false || $modulus === '' || $exponent === '')
        return false;
    $rsaKey = der_sequence(der_integer($modulus) . der_integer($exponent));
    $algorithm = hex2bin('300d06092a864886f70d0101010500');
    $publicKey = der_sequence($algorithm . "\x03" . der_length(strlen($rsaKey) + 1) . "\x00" . $rsaKey);
    return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($publicKey), 64, "\n") . "-----END PUBLIC KEY-----\n";
}

/** Records why Google verification failed (shown only on localhost for debugging) and returns null. */
function google_fail(string $why): ?array
{
    $GLOBALS['google_verify_error'] = $why;
    error_log('UniVibe Google sign-in: ' . $why);
    return null;
}

/** Downloads Google's public signing keys, using cURL first and PHP streams as a fallback. */
function google_fetch_certs(string &$error): ?array
{
    $url = 'https://www.googleapis.com/oauth2/v3/certs';
    $body = null;
    // Use the CA bundle shipped with the project, so Google sign-in works on XAMPP
    // even when php.ini has no curl.cainfo / openssl.cafile configured.
    $ca = is_file(__DIR__ . '/cacert.pem') ? __DIR__ . '/cacert.pem' : null;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2]);
        if ($ca !== null)
            curl_setopt($ch, CURLOPT_CAINFO, $ca);
        curl_setopt($ch, CURLOPT_HEADERFUNCTION, function ($c, $line) {
            if (stripos($line, 'Date:') === 0 && ($t = strtotime(trim(substr($line, 5)))))
                $GLOBALS['google_now'] = $t;
            return strlen($line);
        });
        $res = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if ($res !== false && $code === 200) {
            $body = $res;
        } else {
            $error = 'cURL: ' . (curl_error($ch) ?: 'HTTP ' . $code);
        }
    }
    if ($body === null && filter_var(ini_get('allow_url_fopen'), FILTER_VALIDATE_BOOLEAN)) {
        $context = stream_context_create([
            'http' => ['timeout' => 10, 'ignore_errors' => true, 'header' => "Accept: application/json\r\n"],
            'ssl' => array_filter(['verify_peer' => true, 'verify_peer_name' => true, 'cafile' => $ca]),
        ]);
        $res = @file_get_contents($url, false, $context);
        $hdrs = function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
        $status = $hdrs[0] ?? '';
        if (is_string($res) && preg_match('/^HTTP\/\S+ 200\b/', $status)) {
            $body = $res;
            foreach ($hdrs as $h)
                if (stripos($h, 'Date:') === 0 && ($t = strtotime(trim(substr($h, 5)))))
                    $GLOBALS['google_now'] = $t;
        } else {
            $last = error_get_last();
            $error .= ($error ? ' | ' : '') . 'streams: ' . ($last['message'] ?? ($status ?: 'no response'));
        }
    }
    $data = $body !== null ? json_decode($body, true) : null;
    return is_array($data['keys'] ?? null) ? $data : null;
}

function verify_google_id_token(string $token, string $clientId, string $expectedNonce): ?array
{
    if (strlen($token) > 10000)
        return google_fail('Token is too long.');
    if (!function_exists('openssl_verify'))
        return google_fail('PHP openssl extension is not enabled (enable extension=openssl in php.ini).');
    $parts = explode('.', $token);
    if (count($parts) !== 3)
        return google_fail('Token is malformed.');
    $headerJson = google_base64url_decode($parts[0]);
    $claimsJson = google_base64url_decode($parts[1]);
    $signature = google_base64url_decode($parts[2]);
    if ($headerJson === false || $claimsJson === false || $signature === false)
        return google_fail('Token could not be decoded.');
    $header = json_decode($headerJson, true);
    $claims = json_decode($claimsJson, true);
    if (!is_array($header) || !is_array($claims) || ($header['alg'] ?? '') !== 'RS256' || empty($header['kid']))
        return google_fail('Token header is not RS256.');

    $fetchError = '';
    $keysData = google_fetch_certs($fetchError);
    if ($keysData === null)
        return google_fail("Could not download Google's public keys. " . $fetchError . ' (Check your internet connection, and that extension=curl and extension=openssl are enabled in php.ini.)');
    foreach ($keysData['keys'] as $key) {
        if (($key['kid'] ?? '') === $header['kid'] && ($key['kty'] ?? '') === 'RSA') {
            $publicKey = google_rsa_jwk_to_pem($key);
            if ($publicKey === false || openssl_verify($parts[0] . '.' . $parts[1], $signature, $publicKey, OPENSSL_ALGO_SHA256) !== 1)
                return google_fail('Token signature did not verify.');
            $issuer = $claims['iss'] ?? '';
            if (($claims['aud'] ?? '') !== $clientId)
                return google_fail('Token was issued for a different Google client ID than the one in api.php.');
            if (!in_array($issuer, ['accounts.google.com', 'https://accounts.google.com'], true))
                return google_fail('Unexpected token issuer.');
            // Prefer Google's own clock (HTTP Date header of the verified HTTPS response) so a wrong
            // clock on the local PC cannot break sign-in; fall back to PHP's time().
            $now = (int) ($GLOBALS['google_now'] ?? time());
            if ((int) ($claims['exp'] ?? 0) <= $now - 30 || (int) ($claims['iat'] ?? 0) > $now + 120)
                return google_fail('Token expired or not yet valid (token iat ' . (int) ($claims['iat'] ?? 0) . ', exp ' . (int) ($claims['exp'] ?? 0) . ', reference time ' . $now . '). Please try signing in again.');
            if (!hash_equals($expectedNonce, (string) ($claims['nonce'] ?? '')))
                return google_fail('Nonce mismatch (the login session cookie was lost). Open the site with the same address you started on, e.g. always http://localhost/UniVibe/.');
            if (!in_array($claims['email_verified'] ?? false, [true, 'true'], true) || !filter_var($claims['email'] ?? '', FILTER_VALIDATE_EMAIL) || empty($claims['sub']))
                return google_fail('Google account email is missing or not verified.');
            return $claims;
        }
    }
    return google_fail('No matching Google signing key was found for this token.');
}

function respond(array $data, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}
function input_data(): array
{
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'multipart/form-data') === 0)
        return $_POST;
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '{}', true);
    return is_array($data) ? $data : [];
}
function require_login(): array
{
    if (empty($_SESSION['user']))
        respond(['success' => false, 'message' => 'Please log in to continue.'], 401);
    return $_SESSION['user'];
}
function require_admin(): array
{
    $u = require_login();
    if ($u['role'] !== 'admin')
        respond(['success' => false, 'message' => 'Administrator access required.'], 403);
    return $u;
}
/**
 * Loads an event ONLY if it belongs to the logged-in organizer (checked in SQL).
 * Anything else (other organizer's event, admin event, unknown id) returns 404,
 * so an organizer can never touch an event they do not own.
 */
function owned_event_for_update(PDO $pdo, array $u, int $eventId): array
{
    if (($u['role'] ?? '') !== 'organizer') {
        if ($pdo->inTransaction())
            $pdo->rollBack();
        respond(['success' => false, 'message' => 'Organizer account required.'], 403);
    }
    $q = $pdo->prepare('SELECT * FROM events WHERE id=? AND owner_id=? FOR UPDATE');
    $q->execute([$eventId, (int) $u['id']]);
    $e = $q->fetch();
    if (!$e) {
        if ($pdo->inTransaction())
            $pdo->rollBack();
        respond(['success' => false, 'message' => 'Event not found.'], 404);
    }
    return $e;
}
function event_registration_count(PDO $pdo, int $eventId): int
{
    $q = $pdo->prepare('SELECT COUNT(*) FROM registrations WHERE event_id=?');
    $q->execute([$eventId]);
    return (int) $q->fetchColumn();
}
function notify_event_students(PDO $pdo, int $eventId, string $message): int
{
    $q = $pdo->prepare('SELECT user_id FROM registrations WHERE event_id=?');
    $q->execute([$eventId]);
    $ins = $pdo->prepare('INSERT INTO notification_log(user_id,event_id,channel,message,status) VALUES(?,?,?,?,?)');
    $n = 0;
    foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $uid) {
        $ins->execute([(int) $uid, $eventId, 'in_app', $message, 'sent']);
        $n++;
    }
    return $n;
}
function store_event_poster(?array $poster): ?string
{
    if (!is_array($poster) || ($poster['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE)
        return null;
    if (($poster['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK)
        respond(['success' => false, 'message' => 'The poster upload failed. Please choose the file again.'], 422);
    if (($poster['size'] ?? 0) < 1 || $poster['size'] > 5 * 1024 * 1024)
        respond(['success' => false, 'message' => 'The poster must be no larger than 5 MB.'], 422);
    $types = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($poster['tmp_name']);
    if (!isset($types[$mime]) || @getimagesize($poster['tmp_name']) === false)
        respond(['success' => false, 'message' => 'Upload a valid JPEG, PNG or WebP poster.'], 422);
    $dir = dirname(__DIR__) . '/assets/uploads/event-posters';
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir))
        respond(['success' => false, 'message' => 'Poster storage is unavailable. Please try again later.'], 500);
    $name = bin2hex(random_bytes(16)) . '.' . $types[$mime];
    if (!move_uploaded_file($poster['tmp_name'], $dir . '/' . $name))
        respond(['success' => false, 'message' => 'The poster could not be saved. Please try again.'], 500);
    return 'assets/uploads/event-posters/' . $name;
}
function delete_uploaded_poster(?string $path): void
{
    if ($path && strpos($path, 'assets/uploads/event-posters/') === 0) {
        $file = dirname(__DIR__) . '/' . $path;
        if (is_file($file))
            @unlink($file);
    }
}
function seats_left(PDO $pdo, int $eventId, int $capacity): int
{
    $q = $pdo->prepare('SELECT COUNT(*) FROM registrations WHERE event_id=?');
    $q->execute([$eventId]);
    return max(0, $capacity - (int) $q->fetchColumn());
}
try {
    $pdo = new PDO("mysql:host=$DB_HOST;dbname=$DB_NAME;charset=utf8mb4", $DB_USER, $DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
    // Create a default administrator once. Change this password after first login.
    $adminCount = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role='admin'")->fetchColumn();
    if ($adminCount === 0) {
        $hash = password_hash('Admin@12345', PASSWORD_DEFAULT);
        $stmt = $pdo->prepare("INSERT INTO users(full_name,email,password_hash,role) VALUES(?,?,?,'admin')");
        $stmt->execute(['UniVibe Administrator', 'admin@univibe.edu', $hash]);
    }
} catch (Throwable $e) {
    respond(['success' => false, 'message' => 'Database connection failed. Check api.php credentials and import database.sql.'], 500);
}

// Business-model tables and safe column migrations (idempotent).
$pdo->exec("ALTER TABLE users MODIFY role ENUM('student','admin','organizer') NOT NULL DEFAULT 'student'");
$pdo->exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_suspended TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS phone VARCHAR(40) DEFAULT NULL, ADD COLUMN IF NOT EXISTS whatsapp_opt_in TINYINT(1) NOT NULL DEFAULT 0");
$pdo->exec("CREATE TABLE IF NOT EXISTS platform_settings (setting_key VARCHAR(100) PRIMARY KEY, setting_value TEXT NOT NULL)");
$pdo->exec("ALTER TABLE events ADD COLUMN IF NOT EXISTS owner_id INT NULL, ADD COLUMN IF NOT EXISTS approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved', ADD COLUMN IF NOT EXISTS package_id INT NULL, ADD COLUMN IF NOT EXISTS promotion_status ENUM('none','pending','paid') NOT NULL DEFAULT 'none'");
$pdo->exec("ALTER TABLE events ADD COLUMN IF NOT EXISTS university VARCHAR(180) NULL AFTER venue");
$pdo->exec("ALTER TABLE events ADD COLUMN IF NOT EXISTS is_cancelled TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS cancelled_at DATETIME NULL, ADD COLUMN IF NOT EXISTS cancel_reason VARCHAR(255) NULL");
$pdo->exec("CREATE TABLE IF NOT EXISTS organizer_profiles (user_id INT PRIMARY KEY, organization_name VARCHAR(180) NOT NULL, phone VARCHAR(40) DEFAULT NULL, description TEXT DEFAULT NULL, verified TINYINT(1) NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE)");
$pdo->exec("CREATE TABLE IF NOT EXISTS packages (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, price DECIMAL(10,2) NOT NULL DEFAULT 0, description TEXT NOT NULL, benefits TEXT NOT NULL, active TINYINT(1) NOT NULL DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");
$pdo->exec("CREATE TABLE IF NOT EXISTS organizer_orders (id INT AUTO_INCREMENT PRIMARY KEY, organizer_id INT NOT NULL, event_id INT NULL, package_id INT NOT NULL, amount DECIMAL(10,2) NOT NULL, payment_method VARCHAR(60) DEFAULT 'manual', payment_reference VARCHAR(120) DEFAULT NULL, payment_status ENUM('pending','paid','rejected','refunded') NOT NULL DEFAULT 'pending', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(organizer_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE SET NULL, FOREIGN KEY(package_id) REFERENCES packages(id))");
$pdo->exec("CREATE TABLE IF NOT EXISTS event_reviews (id INT AUTO_INCREMENT PRIMARY KEY, event_id INT NOT NULL, user_id INT NOT NULL, rating TINYINT NOT NULL, comment VARCHAR(500) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_event_user (event_id,user_id), FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE)");
$pdo->exec("CREATE TABLE IF NOT EXISTS event_views (id INT AUTO_INCREMENT PRIMARY KEY, event_id INT NOT NULL, viewed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX(event_id), FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE)");
$pdo->exec("CREATE TABLE IF NOT EXISTS notification_log (id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NULL, event_id INT NULL, channel ENUM('email','whatsapp','in_app') NOT NULL, message TEXT NOT NULL, status VARCHAR(40) NOT NULL DEFAULT 'queued', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");
$pdo->exec("CREATE TABLE IF NOT EXISTS password_resets (id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, code_hash VARCHAR(255) NOT NULL, expires_at DATETIME NOT NULL, attempts TINYINT NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX(user_id), FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE)");
$packageCount = (int) $pdo->query('SELECT COUNT(*) FROM packages')->fetchColumn();
if ($packageCount === 0) {
    $pdo->exec("INSERT INTO packages(name,price,description,benefits,active) VALUES ('Starter',0,'Basic event listing','Standard listing; registration tracking',1),('Campus Boost',3000,'Featured campus promotion','Featured placement; homepage highlight; email campaign; analytics',1),('Premium Campaign',8000,'Priority promotional campaign','Priority placement; banner; email campaign; WhatsApp option; analytics report',1)");
}

/**
 * Minimal SMTP sender (SSL + AUTH LOGIN). No libraries needed.
 * Works with Gmail: host smtp.gmail.com, port 465, Gmail App Password.
 * Returns true if the server accepted the message, false otherwise.
 * Failures are written to Apache's error.log (the password is never logged).
 */
function smtp_send_mail(string $host, int $port, string $user, string $pass, string $fromName, string $to, string $subject, string $html, string $text, string $replyTo = ''): bool
{
    $to = trim(str_replace(["\r", "\n"], '', $to));
    $fromName = str_replace(["\r", "\n", '"', '<', '>'], '', $fromName);
    $subject = str_replace(["\r", "\n"], ' ', $subject);
    if (!filter_var($to, FILTER_VALIDATE_EMAIL) || !filter_var($user, FILTER_VALIDATE_EMAIL)) {
        error_log('SMTP: invalid sender or recipient address.');
        return false;
    }

    $context = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
    $fp = @stream_socket_client("ssl://{$host}:{$port}", $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $context);
    if (!$fp) {
        error_log("SMTP: could not connect to {$host}:{$port} - {$errstr} ({$errno})");
        return false;
    }
    stream_set_timeout($fp, 15);

    // Reads one full server reply (handles multi-line replies such as "250-...").
    $read = function () use ($fp): string {
        $out = '';
        while (($line = fgets($fp, 1024)) !== false) {
            $out .= $line;
            if (strlen($line) < 4 || $line[3] !== '-')
                break;
        }
        return $out;
    };

    // Sends one command and checks that the reply starts with the expected code.
    $send = function (string $command, string $expect) use ($fp, $read): bool {
        fwrite($fp, $command . "\r\n");
        $reply = $read();
        if (strpos($reply, $expect) !== 0) {
            error_log('SMTP: unexpected reply - ' . trim($reply));
            return false;
        }
        return true;
    };

    $greeting = $read();
    if (strpos($greeting, '220') !== 0) {
        error_log('SMTP: bad greeting - ' . trim($greeting));
        fclose($fp);
        return false;
    }

    $ok = $send('EHLO localhost', '250')
        && $send('AUTH LOGIN', '334')
        && $send(base64_encode($user), '334')
        && $send(base64_encode($pass), '235')
        && $send("MAIL FROM:<{$user}>", '250')
        && $send("RCPT TO:<{$to}>", '25')
        && $send('DATA', '354');

    if ($ok) {
        $boundary = 'uv_' . bin2hex(random_bytes(8));
        $headers = 'Date: ' . date('r') . "\r\n"
            . 'From: =?UTF-8?B?' . base64_encode($fromName) . "?= <{$user}>\r\n"
            . "To: <{$to}>\r\n"
            . ($replyTo !== '' && filter_var($replyTo, FILTER_VALIDATE_EMAIL) ? "Reply-To: <{$replyTo}>\r\n" : '')
            . 'Subject: =?UTF-8?B?' . base64_encode($subject) . "?=\r\n"
            . 'Message-ID: <' . bin2hex(random_bytes(8)) . "@univibe.local>\r\n"
            . "MIME-Version: 1.0\r\n"
            . "Content-Type: multipart/alternative; boundary=\"{$boundary}\"\r\n";
        $body = "--{$boundary}\r\n"
            . "Content-Type: text/plain; charset=UTF-8\r\n"
            . "Content-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($text))
            . "--{$boundary}\r\n"
            . "Content-Type: text/html; charset=UTF-8\r\n"
            . "Content-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($html))
            . "--{$boundary}--\r\n";

        fwrite($fp, $headers . "\r\n" . $body . ".\r\n");
        $reply = $read();
        $ok = strpos($reply, '250') === 0;
        if (!$ok)
            error_log('SMTP: message rejected - ' . trim($reply));
    }

    @fwrite($fp, "QUIT\r\n");
    fclose($fp);
    return $ok;
}

function send_signup_welcome_email(string $name, string $email, string $accountType = 'student'): string
{
    $safeName = htmlspecialchars($name, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $accountType = $accountType === 'organizer' ? 'organizer' : 'student';
    $accountDescription = $accountType === 'organizer'
        ? 'Your organizer account is ready. Sign in to manage events, reach students, and track registrations.'
        : 'Your student account is ready. Sign in to discover campus events, register for experiences, and stay up to date with your community.';
    $htmlBody = "<div style=\"font-family:Arial,sans-serif;color:#172b3a;line-height:1.6\"><h1 style=\"color:#12304a\">Welcome to UniVibe, {$safeName}!</h1><p>{$accountDescription}</p></div>";
    $textBody = "Welcome to UniVibe, {$name}! {$accountDescription}";

    // Option 1: Gmail SMTP - can email ANY address. Needs UNIVIBE_SMTP_USER and UNIVIBE_SMTP_PASS.
    $smtpUser = trim((string) getenv('UNIVIBE_SMTP_USER'));
    $smtpPass = str_replace(' ', '', trim((string) getenv('UNIVIBE_SMTP_PASS')));
    if ($smtpUser !== '' && $smtpPass !== '') {
        $host = trim((string) (getenv('UNIVIBE_SMTP_HOST') ?: 'smtp.gmail.com'));
        $port = (int) (getenv('UNIVIBE_SMTP_PORT') ?: 465);
        $sent = smtp_send_mail($host, $port, $smtpUser, $smtpPass, 'UniVibe', $email, 'Welcome to UniVibe', $htmlBody, $textBody);
        return $sent ? 'sent' : 'failed';
    }

    // Option 2: Resend API (only delivers to any address after you verify a domain in Resend).
    $apiKey = trim((string) getenv('UNIVIBE_RESEND_API_KEY'));
    if ($apiKey === '' || !filter_var(ini_get('allow_url_fopen'), FILTER_VALIDATE_BOOLEAN))
        return 'not_configured';
    $from = trim((string) (getenv('UNIVIBE_MAIL_FROM') ?: 'UniVibe <onboarding@resend.dev>'));
    if (preg_match('/[\r\n]/', $from))
        return 'failed';
    $payload = json_encode([
        'from' => $from,
        'to' => [$email],
        'subject' => 'Welcome to UniVibe',
        'html' => $htmlBody,
        'text' => $textBody,
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if (!is_string($payload))
        return 'failed';
    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'timeout' => 10,
            'ignore_errors' => true,
            'header' => "Authorization: Bearer {$apiKey}\r\nContent-Type: application/json\r\nAccept: application/json\r\n",
            'content' => $payload,
        ],
        'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
    ]);
    $response = @file_get_contents('https://api.resend.com/emails', false, $context);
    $statusLine = $http_response_header[0] ?? '';
    return is_string($response) && preg_match('/^HTTP\/\S+ 2\d\d\b/', $statusLine) ? 'sent' : 'failed';
}

/**
 * Emails a 6-digit password reset code. Returns 'sent', 'failed' or 'not_configured'.
 */
function send_password_reset_email(string $name, string $email, string $code): string
{
    $h = fn(string $v) => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $subject = 'Your UniVibe password reset code';
    $html = '<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#172b3a;line-height:1.6">'
        . '<h2 style="color:#12304a">Reset your password</h2><p>Hi ' . $h($name) . ',</p>'
        . '<p>Use this code to reset your UniVibe password. It expires in 15 minutes.</p>'
        . '<p style="font-size:34px;font-weight:bold;letter-spacing:8px;background:#f1f5fb;border-radius:12px;padding:16px;text-align:center;color:#1d4ed8">' . $h($code) . '</p>'
        . '<p style="color:#64748b;font-size:13px">If you did not request this, you can ignore this email - your password will not change.</p></div>';
    $text = "Hi {$name},\n\nYour UniVibe password reset code is: {$code}\nIt expires in 15 minutes.\n\nIf you did not request this, ignore this email.";

    $smtpUser = trim((string) getenv('UNIVIBE_SMTP_USER'));
    $smtpPass = str_replace(' ', '', trim((string) getenv('UNIVIBE_SMTP_PASS')));
    if ($smtpUser !== '' && $smtpPass !== '') {
        $host = trim((string) (getenv('UNIVIBE_SMTP_HOST') ?: 'smtp.gmail.com'));
        $port = (int) (getenv('UNIVIBE_SMTP_PORT') ?: 465);
        return smtp_send_mail($host, $port, $smtpUser, $smtpPass, 'UniVibe', $email, $subject, $html, $text) ? 'sent' : 'failed';
    }
    $from = trim((string) (getenv('UNIVIBE_MAIL_FROM') ?: ''));
    if ($from !== '' && filter_var($from, FILTER_VALIDATE_EMAIL)) {
        $headers = "From: UniVibe <{$from}>\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8";
        return @mail($email, $subject, $html, $headers) ? 'sent' : 'failed';
    }
    return 'not_configured';
}

/**
 * Emails a contact-form message to the site owner.
 * Uses Gmail SMTP (UNIVIBE_SMTP_USER / UNIVIBE_SMTP_PASS) - the same settings as the welcome emails.
 * The visitor's address is set as Reply-To, so pressing "Reply" answers the visitor.
 */
function send_contact_email(string $name, string $email, string $message): string
{
    $to = trim((string) (getenv('UNIVIBE_CONTACT_TO') ?: 'hafsasaghir06@gmail.com'));
    $smtpUser = trim((string) getenv('UNIVIBE_SMTP_USER'));
    $smtpPass = str_replace(' ', '', trim((string) getenv('UNIVIBE_SMTP_PASS')));
    $h = fn(string $v) => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $subject = 'UniVibe contact form: message from ' . str_replace(["\r", "\n"], ' ', $name);
    $html = '<div style="font-family:Arial,sans-serif;color:#172b3a;line-height:1.6"><h2 style="color:#12304a">New message from the UniVibe contact form</h2>'
        . '<p><b>Name:</b> ' . $h($name) . '<br><b>Email:</b> ' . $h($email) . '</p>'
        . '<p style="white-space:pre-wrap;padding:12px 14px;background:#f3f6fb;border-radius:8px">' . $h($message) . '</p>'
        . '<p style="color:#64748b;font-size:12px">Press Reply to answer the visitor directly.</p></div>';
    $text = "New message from the UniVibe contact form\n\nName: {$name}\nEmail: {$email}\n\n{$message}\n";

    if ($smtpUser !== '' && $smtpPass !== '') {
        $host = trim((string) (getenv('UNIVIBE_SMTP_HOST') ?: 'smtp.gmail.com'));
        $port = (int) (getenv('UNIVIBE_SMTP_PORT') ?: 465);
        return smtp_send_mail($host, $port, $smtpUser, $smtpPass, 'UniVibe Contact Form', $to, $subject, $html, $text, $email) ? 'sent' : 'failed';
    }
    // Fallback for servers with a working mail() setup (usually not XAMPP).
    $from = trim((string) (getenv('UNIVIBE_MAIL_FROM') ?: 'noreply@univibe.local'));
    if (preg_match('/[\r\n]/', $from . $email))
        return 'failed';
    $headers = "From: UniVibe <{$from}>\r\nReply-To: {$email}\r\nContent-Type: text/plain; charset=UTF-8";
    return @mail($to, $subject, $text, $headers) ? 'sent' : 'not_configured';
}

function send_event_confirmation(PDO $pdo, int $userId, int $eventId): string
{
    $q = $pdo->prepare('SELECT u.full_name,u.email,e.title,e.event_date,e.start_time,e.end_time,e.venue,e.university,e.category FROM users u JOIN registrations r ON r.user_id=u.id JOIN events e ON e.id=r.event_id WHERE u.id=? AND e.id=?');
    $q->execute([$userId, $eventId]);
    $r = $q->fetch();
    if (!$r) return 'not_found';

    $h = fn(string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $date = date('l, d F Y', strtotime($r['event_date']));
    $time = date('g:i A', strtotime($r['start_time'])) . ' - ' . date('g:i A', strtotime($r['end_time']));
    $subject = 'Registration confirmed: ' . $r['title'];
    $html = '<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#172b3a;line-height:1.65">'
        . '<div style="background:#0b2033;padding:24px 28px;border-radius:14px 14px 0 0;color:#fff"><div style="font-size:12px;letter-spacing:2px;color:#9edbd2;font-weight:bold">UNIVIBE CAMPUS EVENTS</div><h1 style="margin:8px 0 0;font-size:25px">You’re on the list!</h1></div>'
        . '<div style="padding:26px 28px;border:1px solid #dce6eb;border-top:0;border-radius:0 0 14px 14px"><p>Hi ' . $h($r['full_name']) . ',</p><p>Your registration is confirmed. We’re excited to see you there!</p>'
        . '<div style="background:#f1f7f7;border:1px solid #dcebea;border-radius:12px;padding:18px 20px;margin:20px 0"><div style="font-size:11px;color:#087f82;font-weight:bold;letter-spacing:1px">YOUR EVENT DETAILS</div><h2 style="color:#12304a;margin:8px 0 14px;font-size:21px">' . $h($r['title']) . '</h2>'
        . '<p style="margin:7px 0"><b>Category:</b> ' . $h($r['category']) . '</p><p style="margin:7px 0"><b>Date:</b> ' . $h($date) . '</p><p style="margin:7px 0"><b>Time:</b> ' . $h($time) . ' (Pakistan time)</p><p style="margin:7px 0"><b>Venue:</b> ' . $h($r['venue'] . (!empty($r['university']) ? ', ' . $r['university'] : '')) . '</p></div>'
        . '<p>Please arrive a little early and keep this email for your reference.</p><p style="margin-top:24px">See you on campus!<br><b>Team UniVibe</b></p></div></div>';
    $text = "Hi {$r['full_name']},\n\nYour registration is confirmed for {$r['title']}.\nCategory: {$r['category']}\nDate: {$date}\nTime: {$time} (Pakistan time)\nVenue: {$r['venue']}" . (!empty($r['university']) ? ', ' . $r['university'] : '') . "\n\nPlease arrive a little early.\n\nTeam UniVibe";

    $smtpUser = trim((string) getenv('UNIVIBE_SMTP_USER'));
    $smtpPass = str_replace(' ', '', trim((string) getenv('UNIVIBE_SMTP_PASS')));
    $status = 'not_configured';
    if ($smtpUser !== '' && $smtpPass !== '') {
        $host = trim((string) (getenv('UNIVIBE_SMTP_HOST') ?: 'smtp.gmail.com'));
        $port = (int) (getenv('UNIVIBE_SMTP_PORT') ?: 465);
        $status = smtp_send_mail($host, $port, $smtpUser, $smtpPass, 'UniVibe', $r['email'], $subject, $html, $text) ? 'sent' : 'failed';
    } else {
        // PHP mail() is a fallback for hosting environments with a configured mail transport.
        $from = trim((string) (getenv('UNIVIBE_MAIL_FROM') ?: ''));
        if ($from !== '' && filter_var($from, FILTER_VALIDATE_EMAIL)) {
            $headers = "From: UniVibe <{$from}>\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8";
            $status = @mail($r['email'], $subject, $html, $headers) ? 'sent' : 'failed';
        }
    }
    $log = $pdo->prepare('INSERT INTO notification_log(user_id,event_id,channel,message,status) VALUES(?,?,?,?,?)');
    $log->execute([$userId, $eventId, 'email', $subject, $status]);
    return $status;
}

function send_whatsapp_confirmation(PDO $pdo, int $userId, int $eventId): string
{
    $q = $pdo->prepare('SELECT u.full_name,u.phone,u.whatsapp_opt_in,e.title,e.event_date,e.start_time FROM users u JOIN registrations r ON r.user_id=u.id JOIN events e ON e.id=r.event_id WHERE u.id=? AND e.id=?');
    $q->execute([$userId, $eventId]);
    $r = $q->fetch();
    if (!$r || !(int) $r['whatsapp_opt_in'] || !$r['phone'])
        return 'not_opted_in';
    if (!function_exists('curl_init'))
        return 'unavailable';
    $settings = [];
    foreach ($pdo->query("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('wa_phone_id','wa_token','wa_template')")->fetchAll() as $row)
        $settings[$row['setting_key']] = $row['setting_value'];
    if (empty($settings['wa_phone_id']) || empty($settings['wa_token']))
        return 'not_configured';
    $phone = preg_replace('/[^0-9]/', '', $r['phone']);
    $template = $settings['wa_template'] ?? 'univibe_event_confirmation';
    $payload = ['messaging_product' => 'whatsapp', 'to' => $phone, 'type' => 'template', 'template' => ['name' => $template, 'language' => ['code' => 'en'], 'components' => [['type' => 'body', 'parameters' => [['type' => 'text', 'text' => $r['full_name']], ['type' => 'text', 'text' => $r['title']], ['type' => 'text', 'text' => $r['event_date']], ['type' => 'text', 'text' => substr($r['start_time'], 0, 5)]]]]]];
    $ch = curl_init('https://graph.facebook.com/v21.0/' . rawurlencode($settings['wa_phone_id']) . '/messages');
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $settings['wa_token'], 'Content-Type: application/json'], CURLOPT_POSTFIELDS => json_encode($payload), CURLOPT_TIMEOUT => 15]);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $status = ($code >= 200 && $code < 300) ? 'sent' : 'failed';
    $log = $pdo->prepare('INSERT INTO notification_log(user_id,event_id,channel,message,status) VALUES(?,?,?,?,?)');
    $log->execute([$userId, $eventId, 'whatsapp', 'Event confirmation template', $status]);
    return $status;
}

$action = $_GET['action'] ?? '';
$data = input_data();

try {
    switch ($action) {
        case 'contact':
            $name = trim((string) ($data['name'] ?? ''));
            $email = trim((string) ($data['email'] ?? ''));
            $message = trim((string) ($data['message'] ?? ''));
            if ($name === '' || $email === '' || $message === '')
                respond(['success' => false, 'message' => 'Please fill in your name, email and message.'], 422);
            if (!filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/', $email))
                respond(['success' => false, 'message' => 'Please enter a valid email address.'], 422);
            if (mb_strlen($name) > 100 || mb_strlen($message) > 3000)
                respond(['success' => false, 'message' => 'Your name or message is too long.'], 422);
            // Basic spam protection: one message per visitor every 30 seconds.
            if (time() - (int) ($_SESSION['last_contact_at'] ?? 0) < 30)
                respond(['success' => false, 'message' => 'Please wait a moment before sending another message.'], 429);
            $_SESSION['last_contact_at'] = time();
            // Keep a copy in the database so a message is never lost if email delivery fails.
            $pdo->exec("CREATE TABLE IF NOT EXISTS contact_messages (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(190) NOT NULL, message TEXT NOT NULL, email_status VARCHAR(20) NOT NULL DEFAULT 'pending', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");
            $status = send_contact_email($name, $email, $message);
            $q = $pdo->prepare('INSERT INTO contact_messages(name,email,message,email_status) VALUES(?,?,?,?)');
            $q->execute([$name, $email, $message, $status]);
            if ($status !== 'sent')
                error_log("UniVibe contact form: email status '{$status}'. Message saved in contact_messages. Check UNIVIBE_SMTP_USER / UNIVIBE_SMTP_PASS.");
            respond(['success' => true, 'email_status' => $status]);
        case 'auth_config':
            $nonce = bin2hex(random_bytes(32));
            $_SESSION['google_auth_nonce'] = $nonce;
            respond(['success' => true, 'client_id' => $GOOGLE_CLIENT_ID, 'nonce' => $nonce]);
        case 'google_auth':
            $credential = $data['credential'] ?? '';
            $expectedNonce = $_SESSION['google_auth_nonce'] ?? '';
            if (!is_string($credential) || $credential === '' || !is_string($expectedNonce) || $expectedNonce === '')
                respond(['success' => false, 'message' => 'Google sign-in expired. Refresh the page and try again.'], 401);
            $claims = verify_google_id_token($credential, $GOOGLE_CLIENT_ID, $expectedNonce);
            if (!$claims)
                $detail = in_array($_SERVER['SERVER_NAME'] ?? '', ['localhost', '127.0.0.1'], true) ? ($GLOBALS['google_verify_error'] ?? '') : '';
                respond(['success' => false, 'message' => 'Google sign-in could not be verified. Please try again.' . ($detail ? ' [' . $detail . ']' : '')], 401);
            unset($_SESSION['google_auth_nonce']);
            $email = strtolower($claims['email']);
            $q = $pdo->prepare('SELECT id,full_name,email,role,is_suspended FROM users WHERE email=?');
            $q->execute([$email]);
            $user = $q->fetch();
            $createdNewAccount = false;
            if (!$user) {
                if (empty($data['allow_signup']))
                    respond(['success' => false, 'message' => 'No UniVibe account uses this Google email. Sign up first.'], 404);
                $name = trim((string) ($claims['name'] ?? ''));
                if ($name === '')
                    $name = strstr($email, '@', true) ?: 'Student';
                $name = function_exists('mb_substr') ? mb_substr($name, 0, 120) : substr($name, 0, 120);
                try {
                    $q = $pdo->prepare("INSERT INTO users(full_name,email,password_hash,role) VALUES(?,?,?,'student')");
                    $q->execute([$name, $email, password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT)]);
                    $user = ['id' => (int) $pdo->lastInsertId(), 'full_name' => $name, 'email' => $email, 'role' => 'student', 'is_suspended' => 0];
                    $createdNewAccount = true;
                } catch (PDOException $e) {
                    $q = $pdo->prepare('SELECT id,full_name,email,role,is_suspended FROM users WHERE email=?');
                    $q->execute([$email]);
                    $user = $q->fetch();
                }
            }
            if (!$user || (int) $user['is_suspended'] === 1)
                respond(['success' => false, 'message' => 'This account is unavailable. Contact UniVibe support if you need help.'], 401);
            session_regenerate_id(true);
            $_SESSION['user'] = ['id' => (int) $user['id'], 'full_name' => $user['full_name'], 'email' => $user['email'], 'role' => $user['role']];
            $emailStatus = $createdNewAccount ? send_signup_welcome_email($user['full_name'], $email) : null;
            respond(['success' => true, 'user' => $_SESSION['user'], 'email_status' => $emailStatus]);
        case 'events':
            $rows = $pdo->query("SELECT e.*, (e.capacity-(SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id)) AS seats_left FROM events e WHERE e.event_date >= CURDATE() AND e.approval_status='approved' AND e.is_cancelled=0 ORDER BY e.event_date,e.start_time")->fetchAll();
            respond(['success' => true, 'events' => $rows]);
        case 'event':
            $id = (int) ($data['id'] ?? 0);
            $q = $pdo->prepare("SELECT e.*, (e.capacity-(SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id)) AS seats_left FROM events e WHERE e.id=? AND e.approval_status='approved' AND e.is_cancelled=0");
            $q->execute([$id]);
            $event = $q->fetch();
            if (!$event)
                respond(['success' => false, 'message' => 'Event not found.'], 404);
            respond(['success' => true, 'event' => $event]);
        case 'register':
            $name = trim($data['full_name'] ?? '');
            $email = strtolower(trim($data['email'] ?? ''));
            $password = $data['password'] ?? '';
            $uni = trim($data['university_id'] ?? '');
            if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8)
                respond(['success' => false, 'message' => 'Enter a name, valid email and password with at least 8 characters.'], 422);
            $q = $pdo->prepare("INSERT INTO users(full_name,university_id,email,password_hash,role,phone,whatsapp_opt_in) VALUES(?,?,?,?, 'student',?,?)");
            try {
                $q->execute([$name, $uni, $email, password_hash($password, PASSWORD_DEFAULT), trim($data['phone'] ?? ''), (int) !!($data['whatsapp_opt_in'] ?? 0)]);
            } catch (PDOException $e) {
                respond(['success' => false, 'message' => 'This email is already registered.'], 409);
            }
            $newId = (int) $pdo->lastInsertId();
            session_regenerate_id(true);
            $_SESSION['user'] = ['id' => $newId, 'full_name' => $name, 'email' => $email, 'role' => 'student'];
            $emailStatus = send_signup_welcome_email($name, $email);
            respond(['success' => true, 'user' => $_SESSION['user'], 'email_status' => $emailStatus]);
        case 'login':
            $email = strtolower(trim($data['email'] ?? ''));
            $password = $data['password'] ?? '';
            $q = $pdo->prepare('SELECT id,full_name,email,password_hash,role,is_suspended FROM users WHERE email=?');
            $q->execute([$email]);
            $u = $q->fetch();
            if (!$u || (int) $u['is_suspended'] === 1 || !password_verify($password, $u['password_hash']))
                respond(['success' => false, 'message' => 'Incorrect email or password.'], 401);
            session_regenerate_id(true);
            $_SESSION['user'] = ['id' => (int) $u['id'], 'full_name' => $u['full_name'], 'email' => $u['email'], 'role' => $u['role']];
            respond(['success' => true, 'user' => $_SESSION['user']]);
        case 'request_password_reset':
            $email = strtolower(trim((string) ($data['email'] ?? '')));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL))
                respond(['success' => false, 'message' => 'Enter a valid email address.'], 422);
            $generic = 'If an account exists for that email, a 6-digit reset code has been sent to it.';
            $q = $pdo->prepare('SELECT id,full_name,is_suspended FROM users WHERE email=?');
            $q->execute([$email]);
            $u = $q->fetch();
            if (!$u || (int) $u['is_suspended'] === 1)
                respond(['success' => true, 'message' => $generic]);
            // Throttle: one code per minute per account.
            $q = $pdo->prepare('SELECT COUNT(*) FROM password_resets WHERE user_id=? AND created_at > (NOW() - INTERVAL 1 MINUTE)');
            $q->execute([$u['id']]);
            if ((int) $q->fetchColumn() > 0)
                respond(['success' => false, 'message' => 'A code was just sent. Please wait a minute before requesting another.'], 429);
            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            $pdo->prepare('DELETE FROM password_resets WHERE user_id=?')->execute([$u['id']]);
            $pdo->prepare('INSERT INTO password_resets(user_id,code_hash,expires_at) VALUES(?,?,DATE_ADD(NOW(), INTERVAL 15 MINUTE))')->execute([$u['id'], password_hash($code, PASSWORD_DEFAULT)]);
            $status = send_password_reset_email($u['full_name'], $email, $code);
            if ($status !== 'sent') {
                $pdo->prepare('DELETE FROM password_resets WHERE user_id=?')->execute([$u['id']]);
                respond(['success' => false, 'message' => $status === 'not_configured'
                    ? 'Email is not configured on this server yet. Set UNIVIBE_SMTP_USER and UNIVIBE_SMTP_PASS (see README) and try again.'
                    : 'We could not send the email. Check the SMTP settings and try again.'], 503);
            }
            respond(['success' => true, 'message' => $generic]);
        case 'reset_password':
            $email = strtolower(trim((string) ($data['email'] ?? '')));
            $code = preg_replace('/\D/', '', (string) ($data['code'] ?? ''));
            $password = (string) ($data['password'] ?? '');
            if (strlen($password) < 8)
                respond(['success' => false, 'message' => 'Password must be at least 8 characters.'], 422);
            $bad = ['success' => false, 'message' => 'That code is invalid or has expired. Request a new one.'];
            $q = $pdo->prepare('SELECT pr.id,pr.user_id,pr.code_hash,pr.attempts,(pr.expires_at < NOW()) AS expired FROM password_resets pr JOIN users u ON u.id=pr.user_id WHERE u.email=? ORDER BY pr.id DESC LIMIT 1');
            $q->execute([$email]);
            $pr = $q->fetch();
            if (!$pr || (int) $pr['expired'] === 1 || (int) $pr['attempts'] >= 5 || strlen($code) !== 6)
                respond($bad, 422);
            if (!password_verify($code, $pr['code_hash'])) {
                $pdo->prepare('UPDATE password_resets SET attempts=attempts+1 WHERE id=?')->execute([$pr['id']]);
                respond($bad, 422);
            }
            $pdo->prepare('UPDATE users SET password_hash=? WHERE id=?')->execute([password_hash($password, PASSWORD_DEFAULT), $pr['user_id']]);
            $pdo->prepare('DELETE FROM password_resets WHERE user_id=?')->execute([$pr['user_id']]);
            respond(['success' => true, 'message' => 'Password updated. You can now log in.']);
        case 'profile':
            $u = require_login();
            $q = $pdo->prepare('SELECT id,full_name,university_id,email,phone,whatsapp_opt_in,role,created_at FROM users WHERE id=?');
            $q->execute([$u['id']]);
            respond(['success' => true, 'user' => $q->fetch()]);
        case 'update_profile':
            $u = require_login();
            $name = trim($data['full_name'] ?? '');
            $uni = trim($data['university_id'] ?? '');
            if ($name === '')
                respond(['success' => false, 'message' => 'Please enter your full name.'], 422);
            $phone = trim($data['phone'] ?? '');
            $q = $pdo->prepare('UPDATE users SET full_name=?, university_id=?, phone=? WHERE id=?');
            $q->execute([$name, $uni, $phone, $u['id']]);
            $_SESSION['user']['full_name'] = $name;
            respond(['success' => true]);
        case 'change_password':
            $u = require_login();
            $current = (string) ($data['current_password'] ?? '');
            $new = (string) ($data['new_password'] ?? '');
            if (strlen($new) < 8)
                respond(['success' => false, 'message' => 'New password must be at least 8 characters.'], 422);
            $q = $pdo->prepare('SELECT password_hash FROM users WHERE id=?');
            $q->execute([$u['id']]);
            $hash = (string) $q->fetchColumn();
            if (!password_verify($current, $hash))
                respond(['success' => false, 'message' => 'Your current password is incorrect.'], 422);
            $pdo->prepare('UPDATE users SET password_hash=? WHERE id=?')->execute([password_hash($new, PASSWORD_DEFAULT), $u['id']]);
            respond(['success' => true, 'message' => 'Password updated successfully.']);
        case 'logout':
            $_SESSION = [];
            session_destroy();
            respond(['success' => true]);
        case 'register_event':
            $u = require_login();
            if ($u['role'] !== 'student')
                respond(['success' => false, 'message' => 'Only student accounts can register for campus events.'], 403);
            $eventId = (int) ($data['event_id'] ?? 0);
            $name = trim((string) ($data['full_name'] ?? ''));
            $universityId = trim((string) ($data['university_id'] ?? ''));
            if ($name === '' || $universityId === '' || strlen($name) > 120 || strlen($universityId) > 60)
                respond(['success' => false, 'message' => 'Enter your name and student ID.'], 422);

            $pdo->beginTransaction();
            $q = $pdo->prepare("SELECT id,capacity,registration_deadline,event_date FROM events WHERE id=? AND approval_status='approved' AND is_cancelled=0 FOR UPDATE");
            $q->execute([$eventId]);
            $e = $q->fetch();
            if (!$e) {
                $pdo->rollBack();
                respond(['success' => false, 'message' => 'Event not found.'], 404);
            }
            if ($e['registration_deadline'] < date('Y-m-d') || $e['event_date'] < date('Y-m-d')) {
                $pdo->rollBack();
                respond(['success' => false, 'message' => 'Registration for this event has closed.'], 422);
            }
            $countQ = $pdo->prepare('SELECT COUNT(*) FROM registrations WHERE event_id=?');
            $countQ->execute([$eventId]);
            if ((int) $countQ->fetchColumn() >= (int) $e['capacity']) {
                $pdo->rollBack();
                respond(['success' => false, 'message' => 'Sorry, this event is full.'], 422);
            }
            $q = $pdo->prepare('UPDATE users SET full_name=?,university_id=? WHERE id=?');
            $q->execute([$name, $universityId, $u['id']]);
            $_SESSION['user']['full_name'] = $name;
            try {
                $q = $pdo->prepare('INSERT INTO registrations(user_id,event_id) VALUES(?,?)');
                $q->execute([$u['id'], $eventId]);
            } catch (PDOException $ex) {
                $pdo->rollBack();
                respond(['success' => false, 'message' => 'You are already registered for this event.'], 409);
            }
            $pdo->commit();
            $pdo->prepare('INSERT INTO notification_log(user_id,event_id,channel,message,status) VALUES(?,?,?,?,?)')->execute([$u['id'], $eventId, 'in_app', 'You are registered for an event.', 'sent']);
            $emailStatus = send_event_confirmation($pdo, (int) $u['id'], $eventId);
            $waStatus = send_whatsapp_confirmation($pdo, (int) $u['id'], $eventId);
            respond(['success' => true, 'email_status' => $emailStatus, 'whatsapp_status' => $waStatus, 'message' => 'You\u2019re registered for this event!']);
        case 'student_dashboard':
            $u = require_login();
            if ($u['role'] !== 'student')
                respond(['success' => false, 'message' => 'Student account required.'], 403);
            $q = $pdo->prepare("SELECT e.id,e.title,e.event_date,e.start_time,e.venue,e.university,e.is_cancelled,r.attendance FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.user_id=? ORDER BY e.event_date");
            $q->execute([$u['id']]);
            $regs = $q->fetchAll();
            $ann = $pdo->query('SELECT title,message,created_at FROM announcements ORDER BY created_at DESC LIMIT 8')->fetchAll();
            $nq = $pdo->prepare("SELECT message,created_at FROM notification_log WHERE user_id=? AND channel='in_app' ORDER BY created_at DESC LIMIT 10");
            $nq->execute([$u['id']]);
            $notifications = $nq->fetchAll();
            $att = count(array_filter($regs, fn($x) => (int) $x['attendance'] === 1));
            $up = count(array_filter($regs, fn($x) => $x['event_date'] >= date('Y-m-d')));
            respond(['success' => true, 'user' => $u, 'registrations' => $regs, 'announcements' => $ann, 'notifications' => $notifications, 'stats' => ['registered' => count($regs), 'attended' => $att, 'upcoming' => $up, 'announcements' => count($ann)]]);
        case 'suggest_event':
            $u = require_login();
            if ($u['role'] !== 'student')
                respond(['success' => false, 'message' => 'Student account required to submit community suggestions.'], 403);
            $required = ['title', 'category', 'event_date', 'venue', 'description'];
            foreach ($required as $f)
                if (trim((string) ($data[$f] ?? '')) === '')
                    respond(['success' => false, 'message' => "Please complete the $f field."], 422);
            $q = $pdo->prepare('INSERT INTO event_suggestions(user_id,title,category,event_date,venue,description) VALUES(?,?,?,?,?,?)');
            $q->execute([$u['id'], trim($data['title']), trim($data['category']), $data['event_date'], trim($data['venue']), trim($data['description'])]);
            respond(['success' => true, 'message' => 'Your event suggestion was sent to the UniVibe team for review.']);
        case 'admin_dashboard':
            require_admin();
            $events = $pdo->query("SELECT e.*, (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id) registrations, (e.capacity-(SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id)) seats_left FROM events e ORDER BY e.event_date DESC")->fetchAll();
            $list = $pdo->query("SELECT r.id,r.attendance,r.registered_at,u.full_name,u.email,e.title FROM registrations r JOIN users u ON u.id=r.user_id JOIN events e ON e.id=r.event_id ORDER BY r.registered_at DESC")->fetchAll();
            $stats = $pdo->query("SELECT (SELECT COUNT(*) FROM events) events,(SELECT COUNT(*) FROM registrations) registrations,(SELECT COUNT(*) FROM registrations WHERE attendance=1) attendance,(SELECT COALESCE(SUM(capacity),0) FROM events)-(SELECT COUNT(*) FROM registrations) seats_left")->fetch();
            $suggestions = $pdo->query("SELECT s.*,u.full_name,u.email FROM event_suggestions s JOIN users u ON u.id=s.user_id WHERE s.status='pending' ORDER BY s.created_at DESC")->fetchAll();
            respond(['success' => true, 'events' => $events, 'registrations_list' => $list, 'stats' => $stats, 'suggestions' => $suggestions]);
        case 'save_event':
            require_admin();
            $id = (int) ($data['id'] ?? 0);
            $fields = ['title', 'category', 'event_date', 'start_time', 'end_time', 'venue', 'university', 'registration_deadline', 'capacity', 'description', 'image_url'];
            foreach (['title', 'category', 'event_date', 'start_time', 'end_time', 'venue', 'university', 'registration_deadline', 'description'] as $f)
                if (trim((string) ($data[$f] ?? '')) === '')
                    respond(['success' => false, 'message' => "Please complete the $f field."], 422);
            $vals = [];
            foreach ($fields as $f)
                $vals[] = $data[$f] ?? '';
            if ((int) $data['capacity'] < 1)
                respond(['success' => false, 'message' => 'Capacity must be at least 1.'], 422);
            if ($id > 0) {
                $vals[] = $id;
                $q = $pdo->prepare('UPDATE events SET title=?,category=?,event_date=?,start_time=?,end_time=?,venue=?,university=?,registration_deadline=?,capacity=?,description=?,image_url=? WHERE id=?');
                $q->execute($vals);
            } else {
                $q = $pdo->prepare('INSERT INTO events(title,category,event_date,start_time,end_time,venue,university,registration_deadline,capacity,description,image_url) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
                $q->execute($vals);
            }
            respond(['success' => true]);
        case 'review_suggestion':
            require_admin();
            $id = (int) ($data['id'] ?? 0);
            $decision = $data['decision'] ?? '';
            $q = $pdo->prepare("SELECT * FROM event_suggestions WHERE id=? AND status='pending'");
            $q->execute([$id]);
            $suggestion = $q->fetch();
            if (!$suggestion)
                respond(['success' => false, 'message' => 'Suggestion not found or already reviewed.'], 404);
            if ($decision === 'approve') {
                $date = $suggestion['event_date'];
                $deadline = $date;
                $q = $pdo->prepare('INSERT INTO events(title,category,event_date,start_time,end_time,venue,registration_deadline,capacity,description,image_url) VALUES(?,?,?,?,?,?,?,?,?,?)');
                $q->execute([$suggestion['title'], $suggestion['category'], $date, '10:00:00', '12:00:00', $suggestion['venue'], $deadline, 100, $suggestion['description'], 'assets/images/event-12.svg']);
                $status = 'approved';
            } else {
                $status = 'rejected';
            }
            $q = $pdo->prepare('UPDATE event_suggestions SET status=? WHERE id=?');
            $q->execute([$status, $id]);
            respond(['success' => true]);
        case 'delete_event':
            require_admin();
            $q = $pdo->prepare('DELETE FROM events WHERE id=?');
            $q->execute([(int) ($data['id'] ?? 0)]);
            respond(['success' => true]);
        case 'attendance':
            require_admin();
            $q = $pdo->prepare('UPDATE registrations SET attendance=? WHERE id=?');
            $q->execute([(int) !!($data['attendance'] ?? 0), (int) ($data['registration_id'] ?? 0)]);
            respond(['success' => true]);
        case 'announcement':
            require_admin();
            $title = trim($data['title'] ?? '');
            $message = trim($data['message'] ?? '');
            if ($title === '' || $message === '')
                respond(['success' => false, 'message' => 'Enter an announcement title and message.'], 422);
            $q = $pdo->prepare('INSERT INTO announcements(title,message) VALUES(?,?)');
            $q->execute([$title, $message]);
            respond(['success' => true]);
        case 'export_csv':
            require_admin();
            header_remove('Content-Type');
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="univibe-participants.csv"');
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Student Name', 'Email', 'Event', 'Registered At', 'Attendance']);
            $rows = $pdo->query("SELECT u.full_name,u.email,e.title,r.registered_at,r.attendance FROM registrations r JOIN users u ON u.id=r.user_id JOIN events e ON e.id=r.event_id ORDER BY e.event_date")->fetchAll();
            foreach ($rows as $r)
                fputcsv($out, [$r['full_name'], $r['email'], $r['title'], $r['registered_at'], $r['attendance'] ? 'Present' : 'Not marked']);
            fclose($out);
            exit;
        case 'event_reviews':
            $id = (int) ($data['id'] ?? 0);
            $q = $pdo->prepare('SELECT r.rating, r.comment, r.created_at, u.full_name FROM event_reviews r JOIN users u ON u.id=r.user_id WHERE r.event_id=? ORDER BY r.created_at DESC LIMIT 50');
            $q->execute([$id]);
            $reviews = $q->fetchAll();
            $q = $pdo->prepare('SELECT COUNT(*) c, COALESCE(AVG(rating),0) a FROM event_reviews WHERE event_id=?');
            $q->execute([$id]);
            $sum = $q->fetch();
            $canReview = false;
            $mine = null;
            if (!empty($_SESSION['user']) && ($_SESSION['user']['role'] ?? '') === 'student') {
                $uid = (int) $_SESSION['user']['id'];
                $q = $pdo->prepare('SELECT 1 FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.event_id=? AND r.user_id=? AND e.event_date <= CURDATE()');
                $q->execute([$id, $uid]);
                $canReview = (bool) $q->fetch();
                $q = $pdo->prepare('SELECT rating, comment FROM event_reviews WHERE event_id=? AND user_id=?');
                $q->execute([$id, $uid]);
                $mine = $q->fetch() ?: null;
            }
            respond(['success' => true, 'reviews' => $reviews, 'count' => (int) $sum['c'], 'average' => round((float) $sum['a'], 1), 'can_review' => $canReview, 'mine' => $mine]);
        case 'add_review':
            $u = require_login();
            $id = (int) ($data['event_id'] ?? 0);
            $rating = (int) ($data['rating'] ?? 0);
            $comment = trim((string) ($data['comment'] ?? ''));
            if ($rating < 1 || $rating > 5)
                respond(['success' => false, 'message' => 'Please choose a rating from 1 to 5.'], 422);
            if (mb_strlen($comment) > 500)
                respond(['success' => false, 'message' => 'Keep your review under 500 characters.'], 422);
            // Only students who registered AND whose event has started may review.
            $q = $pdo->prepare('SELECT 1 FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.event_id=? AND r.user_id=? AND e.event_date <= CURDATE()');
            $q->execute([$id, (int) $u['id']]);
            if (!$q->fetch())
                respond(['success' => false, 'message' => 'Only students who registered for this event can review it after it takes place.'], 403);
            $pdo->prepare('INSERT INTO event_reviews(event_id,user_id,rating,comment) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE rating=VALUES(rating), comment=VALUES(comment)')->execute([$id, (int) $u['id'], $rating, $comment !== '' ? $comment : null]);
            respond(['success' => true, 'message' => 'Thanks for your review!']);
        case 'track_event_view':
            $id = (int) ($data['event_id'] ?? 0);
            $q = $pdo->prepare("SELECT id FROM events WHERE id=? AND approval_status='approved' AND is_cancelled=0");
            $q->execute([$id]);
            if (!$q->fetch())
                respond(['success' => false, 'message' => 'Event not found.'], 404);
            $pdo->prepare('INSERT INTO event_views(event_id) VALUES(?)')->execute([$id]);
            respond(['success' => true]);
        case 'organizer_register':
            $name = trim($data['full_name'] ?? '');
            $email = strtolower(trim($data['email'] ?? ''));
            $password = $data['password'] ?? '';
            $org = trim($data['organization_name'] ?? '');
            if ($name === '' || $org === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8)
                respond(['success' => false, 'message' => 'Complete your name, organization, valid email and password (8+ characters).'], 422);
            try {
                $pdo->beginTransaction();
                $q = $pdo->prepare("INSERT INTO users(full_name,email,password_hash,role) VALUES(?,?,?,'organizer')");
                $q->execute([$name, $email, password_hash($password, PASSWORD_DEFAULT)]);
                $uid = (int) $pdo->lastInsertId();
                $q = $pdo->prepare('INSERT INTO organizer_profiles(user_id,organization_name) VALUES(?,?)');
                $q->execute([$uid, $org]);
                $pdo->commit();
            } catch (PDOException $ex) {
                if ($pdo->inTransaction())
                    $pdo->rollBack();
                respond(['success' => false, 'message' => 'Email already registered or account could not be created.'], 409);
            }
            session_regenerate_id(true);
            $_SESSION['user'] = ['id' => $uid, 'full_name' => $name, 'email' => $email, 'role' => 'organizer'];
            $emailStatus = send_signup_welcome_email($name, $email, 'organizer');
            respond(['success' => true, 'user' => $_SESSION['user'], 'email_status' => $emailStatus, 'message' => 'Organizer account created.']);
        case 'organizer_dashboard':
            $u = require_login();
            if ($u['role'] !== 'organizer')
                respond(['success' => false, 'message' => 'Organizer account required.'], 403);
            $q = $pdo->prepare('SELECT * FROM organizer_profiles WHERE user_id=?');
            $q->execute([$u['id']]);
            $profile = $q->fetch();
            $q = $pdo->prepare("SELECT e.*, (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id) registrations FROM events e WHERE e.owner_id=? ORDER BY e.created_at DESC");
            $q->execute([$u['id']]);
            $owned = $q->fetchAll();
            $q = $pdo->prepare("SELECT r.id,r.attendance,r.registered_at,u.full_name,u.email,e.title event_title,e.id event_id FROM registrations r JOIN users u ON u.id=r.user_id JOIN events e ON e.id=r.event_id WHERE e.owner_id=? ORDER BY r.registered_at DESC");
            $q->execute([$u['id']]);
            $attendees = $q->fetchAll();
            $q = $pdo->prepare('SELECT o.*,p.name package_name FROM organizer_orders o JOIN packages p ON p.id=o.package_id WHERE o.organizer_id=? ORDER BY o.created_at DESC');
            $q->execute([$u['id']]);
            $orders = $q->fetchAll();
            $stats = ['events' => count($owned), 'registrations' => array_sum(array_map(fn($e) => (int) $e['registrations'], $owned)), 'views' => (int) $pdo->query('SELECT COUNT(*) FROM event_views v JOIN events e ON e.id=v.event_id WHERE e.owner_id=' . (int) $u['id'])->fetchColumn(), 'pending' => count(array_filter($owned, fn($e) => $e['approval_status'] === 'pending')), 'paid' => array_sum(array_map(fn($o) => $o['payment_status'] === 'paid' ? (float) $o['amount'] : 0, $orders))];
            $instructions = $pdo->query("SELECT setting_value FROM platform_settings WHERE setting_key='payment_instructions'")->fetchColumn() ?: '';
            respond(['success' => true, 'profile' => $profile, 'events' => $owned, 'orders' => $orders, 'attendees' => $attendees, 'packages' => $pdo->query('SELECT * FROM packages WHERE active=1')->fetchAll(), 'payment_instructions' => $instructions, 'stats' => $stats]);
        case 'organizer_create_event':
            $u = require_login();
            if ($u['role'] !== 'organizer')
                respond(['success' => false, 'message' => 'Organizer account required.'], 403);
            $required = ['title', 'category', 'event_date', 'start_time', 'end_time', 'venue', 'university', 'registration_deadline', 'description'];
            foreach ($required as $f)
                if (trim((string) ($data[$f] ?? '')) === '')
                    respond(['success' => false, 'message' => "Please complete $f."], 422);
            $packageId = (int) ($data['package_id'] ?? 0);
            $q = $pdo->prepare('SELECT * FROM packages WHERE id=? AND active=1');
            $q->execute([$packageId]);
            $pack = $q->fetch();
            if (!$pack)
                respond(['success' => false, 'message' => 'Choose a valid promotion package.'], 422);
            $imageUrl = trim((string) ($data['image_url'] ?? ''));
            $poster = $_FILES['poster'] ?? null;
            $uploadedPosterPath = null;
            if (is_array($poster) && ($poster['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
                if (($poster['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK)
                    respond(['success' => false, 'message' => 'The poster upload failed. Please choose the file again.'], 422);
                if (($poster['size'] ?? 0) < 1 || $poster['size'] > 5 * 1024 * 1024)
                    respond(['success' => false, 'message' => 'The poster must be no larger than 5 MB.'], 422);
                $posterTypes = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
                $posterMime = (new finfo(FILEINFO_MIME_TYPE))->file($poster['tmp_name']);
                if (!isset($posterTypes[$posterMime]) || @getimagesize($poster['tmp_name']) === false)
                    respond(['success' => false, 'message' => 'Upload a valid JPEG, PNG or WebP poster.'], 422);
                $uploadDirectory = dirname(__DIR__) . '/assets/uploads/event-posters';
                if (!is_dir($uploadDirectory) && !mkdir($uploadDirectory, 0755, true) && !is_dir($uploadDirectory))
                    respond(['success' => false, 'message' => 'Poster storage is unavailable. Please try again later.'], 500);
                $posterName = bin2hex(random_bytes(16)) . '.' . $posterTypes[$posterMime];
                $uploadedPosterPath = $uploadDirectory . '/' . $posterName;
                if (!move_uploaded_file($poster['tmp_name'], $uploadedPosterPath))
                    respond(['success' => false, 'message' => 'The poster could not be saved. Please try again.'], 500);
                $imageUrl = 'assets/uploads/event-posters/' . $posterName;
            }
            $pdo->beginTransaction();
            try {
                $q = $pdo->prepare("INSERT INTO events(owner_id,approval_status,package_id,promotion_status,title,category,event_date,start_time,end_time,venue,university,registration_deadline,capacity,description,image_url) VALUES(?, 'pending', ?, 'pending', ?,?,?,?,?,?,?,?,?,?,?)");
                $q->execute([$u['id'], $packageId, trim($data['title']), $data['category'], $data['event_date'], $data['start_time'], $data['end_time'], trim($data['venue']), trim($data['university']), $data['registration_deadline'], max(1, (int) ($data['capacity'] ?? 100)), trim($data['description']), $imageUrl]);
                $eventId = (int) $pdo->lastInsertId();
                $q = $pdo->prepare('INSERT INTO organizer_orders(organizer_id,event_id,package_id,amount,payment_status) VALUES(?,?,?,?,?)');
                $q->execute([$u['id'], $eventId, $pack['id'], $pack['price'], $pack['price'] == 0 ? 'paid' : 'pending']);
                $pdo->commit();
            } catch (Throwable $e) {
                if ($pdo->inTransaction())
                    $pdo->rollBack();
                if ($uploadedPosterPath && is_file($uploadedPosterPath))
                    @unlink($uploadedPosterPath);
                throw $e;
            }
            respond(['success' => true, 'event_id' => $eventId, 'payment_status' => $pack['price'] == 0 ? 'paid' : 'pending', 'message' => $pack['price'] == 0 ? 'Event submitted for admin approval.' : 'Event submitted. Complete payment and await approval.']);
        case 'organizer_update_event':
            $u = require_login();
            $eventId = (int) ($data['id'] ?? 0);
            $pdo->beginTransaction();
            $e = owned_event_for_update($pdo, $u, $eventId);
            if ((int) $e['is_cancelled'] === 1) {
                $pdo->rollBack();
                respond(['success' => false, 'message' => 'A cancelled event can no longer be edited.'], 409);
            }
            if ($e['event_date'] < date('Y-m-d')) {
                $pdo->rollBack();
                respond(['success' => false, 'message' => 'Past events can no longer be edited.'], 409);
            }
            foreach (['title', 'category', 'event_date', 'start_time', 'end_time', 'venue', 'university', 'registration_deadline', 'description'] as $f)
                if (trim((string) ($data[$f] ?? '')) === '') {
                    $pdo->rollBack();
                    respond(['success' => false, 'message' => "Please complete $f."], 422);
                }
            $capacity = (int) ($data['capacity'] ?? 0);
            $registered = event_registration_count($pdo, $eventId);
            if ($capacity < 1 || $capacity < $registered) {
                $pdo->rollBack();
                respond(['success' => false, 'message' => $registered > 0 ? "Capacity can't be lower than the $registered students already registered." : 'Capacity must be at least 1.'], 422);
            }
            $newPoster = store_event_poster($_FILES['poster'] ?? null);
            $imageUrl = $newPoster ?? $e['image_url'];
            // Every edit goes back to the admin for review.
            $q = $pdo->prepare("UPDATE events SET title=?,category=?,event_date=?,start_time=?,end_time=?,venue=?,university=?,registration_deadline=?,capacity=?,description=?,image_url=?,approval_status='pending' WHERE id=? AND owner_id=?");
            $q->execute([trim($data['title']), $data['category'], $data['event_date'], $data['start_time'], $data['end_time'], trim($data['venue']), trim($data['university']), $data['registration_deadline'], $capacity, trim($data['description']), $imageUrl, $eventId, (int) $u['id']]);
            if ($registered > 0)
                notify_event_students($pdo, $eventId, 'The organizer updated "' . $e['title'] . '". Details may change and the event is being re-reviewed.');
            $pdo->commit();
            if ($newPoster)
                delete_uploaded_poster($e['image_url']);
            respond(['success' => true, 'message' => 'Changes saved. Your event is now pending approval until an admin reviews it.']);
        case 'organizer_delete_event':
            $u = require_login();
            $eventId = (int) ($data['id'] ?? 0);
            $pdo->beginTransaction();
            $e = owned_event_for_update($pdo, $u, $eventId);
            $registered = event_registration_count($pdo, $eventId);
            if ($registered > 0) {
                $pdo->rollBack();
                respond(['success' => false, 'message' => "This event has $registered registration" . ($registered === 1 ? '' : 's') . ", so it can't be deleted. Cancel it instead and the registered students will be notified."], 409);
            }
            $pdo->prepare('DELETE FROM events WHERE id=? AND owner_id=?')->execute([$eventId, (int) $u['id']]);
            $pdo->commit();
            delete_uploaded_poster($e['image_url']);
            respond(['success' => true, 'message' => 'Event deleted.']);
        case 'organizer_cancel_event':
            $u = require_login();
            $eventId = (int) ($data['id'] ?? 0);
            $reason = mb_substr(trim((string) ($data['reason'] ?? '')), 0, 255);
            $pdo->beginTransaction();
            $e = owned_event_for_update($pdo, $u, $eventId);
            if ((int) $e['is_cancelled'] === 1) {
                $pdo->rollBack();
                respond(['success' => false, 'message' => 'This event is already cancelled.'], 409);
            }
            $pdo->prepare('UPDATE events SET is_cancelled=1,cancelled_at=NOW(),cancel_reason=? WHERE id=? AND owner_id=?')->execute([$reason !== '' ? $reason : null, $eventId, (int) $u['id']]);
            $msg = 'Event cancelled: "' . $e['title'] . '" on ' . $e['event_date'] . ' has been cancelled by the organizer.' . ($reason !== '' ? ' Reason: ' . $reason : '');
            $notified = notify_event_students($pdo, $eventId, $msg);
            $pdo->commit();
            respond(['success' => true, 'notified' => $notified, 'message' => $notified > 0 ? "Event cancelled. $notified registered student" . ($notified === 1 ? ' was' : 's were') . ' notified.' : 'Event cancelled.']);
        case 'packages':
            respond(['success' => true, 'packages' => $pdo->query('SELECT * FROM packages WHERE active=1 ORDER BY price')->fetchAll()]);
        case 'admin_business':
            require_admin();
            $stats = $pdo->query("SELECT (SELECT COUNT(*) FROM users WHERE role='student') students,(SELECT COUNT(*) FROM users WHERE role='organizer') organizers,(SELECT COUNT(*) FROM events) events,(SELECT COUNT(*) FROM registrations) registrations,(SELECT COUNT(*) FROM organizer_orders WHERE payment_status='paid') paid_orders,(SELECT COALESCE(SUM(amount),0) FROM organizer_orders WHERE payment_status='paid') revenue,(SELECT COUNT(*) FROM events WHERE approval_status='pending') pending_events,(SELECT COUNT(*) FROM organizer_orders WHERE payment_status='pending') pending_payments")->fetch();
            $orders = $pdo->query('SELECT o.*,u.full_name organizer_name,u.email,e.title event_title,p.name package_name FROM organizer_orders o JOIN users u ON u.id=o.organizer_id LEFT JOIN events e ON e.id=o.event_id JOIN packages p ON p.id=o.package_id ORDER BY o.created_at DESC')->fetchAll();
            $orgs = $pdo->query('SELECT u.id,u.full_name,u.email,op.organization_name,op.verified,op.phone FROM users u JOIN organizer_profiles op ON op.user_id=u.id ORDER BY u.created_at DESC')->fetchAll();
            $pending = $pdo->query("SELECT e.*,u.full_name organizer_name,op.organization_name FROM events e JOIN users u ON u.id=e.owner_id JOIN organizer_profiles op ON op.user_id=u.id WHERE e.approval_status='pending' ORDER BY e.created_at")->fetchAll();
            $packs = $pdo->query('SELECT * FROM packages ORDER BY price')->fetchAll();
            respond(['success' => true, 'stats' => $stats, 'orders' => $orders, 'organizers' => $orgs, 'pending_events' => $pending, 'packages' => $packs]);
        case 'admin_review_event':
            require_admin();
            $id = (int) ($data['event_id'] ?? 0);
            $decision = $data['decision'] ?? '';
            if (!in_array($decision, ['approve', 'reject'], true))
                respond(['success' => false, 'message' => 'Invalid review decision.'], 422);
            $status = $decision === 'approve' ? 'approved' : 'rejected';
            if ($decision === 'approve') {
                $q = $pdo->prepare("SELECT o.payment_status FROM organizer_orders o JOIN events e ON e.id=o.event_id WHERE e.id=?");
                $q->execute([$id]);
                $payment = $q->fetchColumn();
                if ($payment !== false && $payment !== 'paid')
                    respond(['success' => false, 'message' => 'Verify the promotion package payment before approving this event.'], 422);
            }
            $pdo->prepare('UPDATE events SET approval_status=? WHERE id=? AND owner_id IS NOT NULL')->execute([$status, $id]);
            respond(['success' => true]);
        case 'organizer_payment_reference':
            $u = require_login();
            if ($u['role'] !== 'organizer')
                respond(['success' => false, 'message' => 'Organizer account required.'], 403);
            $orderId = (int) ($data['order_id'] ?? 0);
            $reference = trim($data['reference'] ?? '');
            if ($reference === '')
                respond(['success' => false, 'message' => 'Enter your payment reference/transaction ID.'], 422);
            $q = $pdo->prepare("UPDATE organizer_orders SET payment_reference=?,payment_status='pending' WHERE id=? AND organizer_id=? AND payment_status='pending'");
            $q->execute([$reference, $orderId, $u['id']]);
            if (!$q->rowCount())
                respond(['success' => false, 'message' => 'Order not found or already processed.'], 404);
            respond(['success' => true, 'message' => 'Payment reference submitted for admin verification.']);
        case 'admin_payment_status':
            require_admin();
            $id = (int) ($data['order_id'] ?? 0);
            $status = $data['status'] ?? '';
            if (!in_array($status, ['paid', 'rejected', 'refunded'], true))
                respond(['success' => false, 'message' => 'Invalid payment status.'], 422);
            $pdo->prepare('UPDATE organizer_orders SET payment_status=? WHERE id=?')->execute([$status, $id]);
            if ($status === 'paid') {
                $pdo->prepare("UPDATE events SET promotion_status='paid' WHERE id=(SELECT event_id FROM organizer_orders WHERE id=?)")->execute([$id]);
            }
            respond(['success' => true]);
        case 'admin_save_package':
            require_admin();
            $id = (int) ($data['id'] ?? 0);
            $name = trim($data['name'] ?? '');
            $price = (float) ($data['price'] ?? -1);
            $desc = trim($data['description'] ?? '');
            $benefits = trim($data['benefits'] ?? '');
            if ($name === '' || $price < 0)
                respond(['success' => false, 'message' => 'Package name and non-negative price are required.'], 422);
            if ($id) {
                $q = $pdo->prepare('UPDATE packages SET name=?,price=?,description=?,benefits=?,active=? WHERE id=?');
                $q->execute([$name, $price, $desc, $benefits, (int) ($data['active'] ?? 1), $id]);
            } else {
                $q = $pdo->prepare('INSERT INTO packages(name,price,description,benefits,active) VALUES(?,?,?,?,?)');
                $q->execute([$name, $price, $desc, $benefits, (int) ($data['active'] ?? 1)]);
            }
            respond(['success' => true]);
        case 'admin_save_payment_instructions':
            require_admin();
            $text = trim($data['instructions'] ?? '');
            $q = $pdo->prepare('INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
            $q->execute(['payment_instructions', $text]);
            respond(['success' => true]);
        case 'admin_verify_organizer':
            require_admin();
            $id = (int) ($data['user_id'] ?? 0);
            $verified = (int) !!($data['verified'] ?? 0);
            $pdo->prepare('UPDATE organizer_profiles SET verified=? WHERE user_id=?')->execute([$verified, $id]);
            respond(['success' => true]);
        case 'admin_save_whatsapp':
            require_admin();
            foreach (['wa_phone_id', 'wa_token', 'wa_template', 'wa_reminder_template'] as $key) {
                $val = trim((string) ($data[$key] ?? ''));
                if ($val !== '') {
                    $q = $pdo->prepare('INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
                    $q->execute([$key, $val]);
                }
            }
            respond(['success' => true, 'message' => 'WhatsApp integration settings saved.']);
        case 'admin_users':
            require_admin();
            $users = $pdo->query('SELECT id,full_name,email,role,is_suspended,created_at FROM users ORDER BY created_at DESC')->fetchAll();
            respond(['success' => true, 'users' => $users]);
        case 'admin_update_user':
            require_admin();
            $id = (int) ($data['id'] ?? 0);
            $action = $data['action'] ?? '';
            if ($id === (int) $_SESSION['user']['id'])
                respond(['success' => false, 'message' => 'You cannot change your own admin account.'], 422);
            $check = $pdo->prepare('SELECT role FROM users WHERE id=?');
            $check->execute([$id]);
            if ($check->fetchColumn() === 'admin')
                respond(['success' => false, 'message' => 'Administrator accounts cannot be suspended from this panel.'], 422);
            if ($action === 'suspend') {
                $pdo->prepare('UPDATE users SET is_suspended=1 WHERE id=?')->execute([$id]);
            } elseif ($action === 'activate') {
                $pdo->prepare('UPDATE users SET is_suspended=0 WHERE id=?')->execute([$id]);
            } else
                respond(['success' => false, 'message' => 'Unsupported account action.'], 422);
            respond(['success' => true, 'message' => 'Account status updated.']);
        default:
            respond(['success' => false, 'message' => 'Unknown API action.'], 404);
    }
} catch (Throwable $e) {
    if ($pdo->inTransaction())
        $pdo->rollBack();
    respond(['success' => false, 'message' => 'Server error. Please check your input and database setup.'], 500);
}
?>