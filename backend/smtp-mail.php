<?php
/**
 * Minimal SMTP sender for UniVibe (SSL + AUTH LOGIN). No libraries needed.
 * Works with Gmail: host smtp.gmail.com, port 465, Gmail App Password.
 * Returns true if the server accepted the message, false otherwise.
 * Errors are written to Apache's error.log (never the password).
 */
function smtp_send_mail(
    string $host,
    int $port,
    string $user,
    string $pass,
    string $fromName,
    string $to,
    string $subject,
    string $html,
    string $text
): bool {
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

    // Reads one full server reply (handles multi-line replies like "250-...").
    $read = function () use ($fp): string {
        $out = '';
        while (($line = fgets($fp, 1024)) !== false) {
            $out .= $line;
            if (strlen($line) < 4 || $line[3] !== '-') {
                break;
            }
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
        if (!$ok) {
            error_log('SMTP: message rejected - ' . trim($reply));
        }
    }

    @fwrite($fp, "QUIT\r\n");
    fclose($fp);
    return $ok;
}