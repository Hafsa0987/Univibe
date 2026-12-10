<?php
// Run hourly via Windows Task Scheduler or a server cron job. Sends 24-hour reminders.
date_default_timezone_set('Asia/Karachi');
$pdo = new PDO('mysql:host=localhost;dbname=univibe;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$from = getenv('UNIVIBE_MAIL_FROM') ?: 'noreply@univibe.local';
$now = new DateTimeImmutable('now');
$fromTime = $now->modify('+23 hours 30 minutes');
$toTime = $now->modify('+24 hours 30 minutes');
$q = $pdo->prepare("SELECT e.id event_id,e.title,e.event_date,e.start_time,e.venue,u.id user_id,u.full_name,u.email,u.phone,u.whatsapp_opt_in FROM events e JOIN registrations r ON r.event_id=e.id JOIN users u ON u.id=r.user_id WHERE e.approval_status='approved' AND TIMESTAMP(e.event_date,e.start_time) BETWEEN ? AND ?");
$q->execute([$fromTime->format('Y-m-d H:i:s'), $toTime->format('Y-m-d H:i:s')]);
$rows = $q->fetchAll();
$settings = [];
foreach ($pdo->query("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('wa_phone_id','wa_token','wa_template')") as $v)
    $settings[$v['setting_key']] = $v['setting_value'];
foreach ($rows as $r) {
    $key = '24h reminder';
    $check = $pdo->prepare("SELECT COUNT(*) FROM notification_log WHERE user_id=? AND event_id=? AND channel='email' AND message=?");
    $check->execute([$r['user_id'], $r['event_id'], $key]);
    if (!(int) $check->fetchColumn()) {
        $body = "Hi {$r['full_name']}, reminder: {$r['title']} is tomorrow.\nTime: {$r['start_time']}\nVenue: {$r['venue']}\n\nSee you there!\nUniVibe";
        $sent = mail($r['email'], 'Reminder: ' . $r['title'], $body, 'From: UniVibe <' . $from . '>');
        $log = $pdo->prepare('INSERT INTO notification_log(user_id,event_id,channel,message,status) VALUES(?,?,?,?,?)');
        $log->execute([$r['user_id'], $r['event_id'], 'email', $key, $sent ? 'sent' : 'failed']);
    }
    if ((int) $r['whatsapp_opt_in'] && $r['phone'] && !empty($settings['wa_phone_id']) && !empty($settings['wa_token']) && function_exists('curl_init')) {
        $check = $pdo->prepare("SELECT COUNT(*) FROM notification_log WHERE user_id=? AND event_id=? AND channel='whatsapp' AND message=?");
        $check->execute([$r['user_id'], $r['event_id'], $key]);
        if (!(int) $check->fetchColumn()) {
            $payload = ['messaging_product' => 'whatsapp', 'to' => preg_replace('/[^0-9]/', '', $r['phone']), 'type' => 'template', 'template' => ['name' => $settings['wa_reminder_template'] ?? 'univibe_event_reminder_24h', 'language' => ['code' => 'en'], 'components' => [['type' => 'body', 'parameters' => [['type' => 'text', 'text' => $r['full_name']], ['type' => 'text', 'text' => $r['title']], ['type' => 'text', 'text' => $r['event_date']], ['type' => 'text', 'text' => substr($r['start_time'], 0, 5)]]]]]];
            $ch = curl_init('https://graph.facebook.com/v21.0/' . rawurlencode($settings['wa_phone_id']) . '/messages');
            curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $settings['wa_token'], 'Content-Type: application/json'], CURLOPT_POSTFIELDS => json_encode($payload), CURLOPT_TIMEOUT => 15]);
            curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            $log = $pdo->prepare('INSERT INTO notification_log(user_id,event_id,channel,message,status) VALUES(?,?,?,?,?)');
            $log->execute([$r['user_id'], $r['event_id'], 'whatsapp', $key, ($code >= 200 && $code < 300) ? 'sent' : 'failed']);
        }
    }
}
